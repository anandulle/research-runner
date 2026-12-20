"""
setup.py - set up your own Research Runner: a daily digest and a research planner, free, every result private.

    python setup/setup.py            ask a few questions, then do everything
    python setup/setup.py --dry-run  show every step, change nothing
    (each answer can also come from an environment variable: RR_KAGGLE_USERNAME, RR_KAGGLE_KEY, RR_EMAIL_FROM,
     RR_SMTP_PASSWORD, RR_EMAIL_TO, RR_TOPICS_FILE)

Needs: Python 3.11+, git, ssh-keygen, and the GitHub CLI (`gh`), logged in (`gh auth login`).
You will be asked for: your Kaggle username and API token (kaggle.com -> Settings -> API -> Generate New Token),
a Gmail address with an app password (myaccount.google.com/apppasswords), where emails go, and optionally your
digest's topics (a Scribe config.yaml).

What it does, in your GitHub account:
  1. copies (forks) the open-source code: scribe, EnGuru-lite, research-runner (your website);
  2. creates your PRIVATE results repository from template/results (everything your runs make lives only there);
  3. makes two deploy keys, each able to read and write ONE repository: your results repository (used by scribe)
     and your website (used by the publisher); the private halves go straight into GitHub secrets (only workflows
     in your own repositories can use them);
  4. saves every secret (asked without echo, sent only to GitHub through `gh`, never written to disk);
  5. clears results copied from someone else's website, turns on Actions, the digest's schedule, and the website.
Every step is safe to run again: what exists already is kept, and anything left half-done is completed.

    --with-first-pass   also give the public EnGuru-lite copy the secrets for its own topic-name workflow
                        (not needed for the Research Planner, which runs in your private results repository)
"""

from __future__ import annotations

import argparse
import getpass
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

UPSTREAM = "anandulle"                             # where the open-source code comes from
CODE = {"scribe": "scribe", "enguru": "EnGuru-lite", "site": "research-runner"}
RESULTS = "research-results"
TEMPLATE = Path(__file__).resolve().parent.parent / "template" / "results"
DRY = False


# ---- small helpers ---------------------------------------------------------------------------------------

def say(text: str) -> None:
    print(text, flush=True)


def run(*cmd: str, input_text: str | None = None, check: bool = True, quiet: bool = False, shown: str = "secret") -> str:
    """Run a command; in --dry-run, only show it (secret values are never shown: they arrive on stdin)."""
    if DRY and not quiet:
        say("  [dry-run] " + " ".join(cmd) + (f"  <{shown} on stdin>" if input_text else ""))
        return ""
    res = subprocess.run(list(cmd), input=input_text, capture_output=True, text=True)
    if check and res.returncode != 0:
        raise SystemExit(f"Failed: {' '.join(cmd[:4])} ...\n{res.stderr.strip()[-800:]}")
    return res.stdout.strip()


def gh(*args: str, **kw) -> str:
    return run("gh", *args, **kw)


def exists(repo: str) -> bool:
    return subprocess.run(["gh", "repo", "view", repo, "--json", "name"], capture_output=True).returncode == 0


def ask(prompt: str, env: str, default: str = "", secret: bool = False, pattern: str = r".+") -> str:
    """Asked on the terminal (secrets without echo), or taken from the environment variable RR_<env>."""
    import os
    if os.environ.get(f"RR_{env}"):
        value = os.environ[f"RR_{env}"].strip()
        if not re.fullmatch(pattern, value):
            raise SystemExit(f"RR_{env} does not look right.")
        return value
    while True:
        shown = f" [{default}]" if default and not secret else ""
        value = (getpass.getpass(f"{prompt}: ") if secret else input(f"{prompt}{shown}: ")).strip() or default
        if re.fullmatch(pattern, value):
            return value
        say("  That does not look right; please try again.")


def secret(repo: str, name: str, value: str) -> None:
    gh("secret", "set", name, "--repo", repo, input_text=value)


# ---- the steps -----------------------------------------------------------------------------------------

def check_tools() -> str:
    for tool in ("git", "gh", "ssh-keygen"):
        if not shutil.which(tool):
            raise SystemExit(f"Please install {tool} first (see the README).")
    if subprocess.run(["gh", "auth", "status"], capture_output=True).returncode != 0:
        raise SystemExit("Log in to GitHub first:  gh auth login")
    return run("gh", "api", "user", "--jq", ".login", quiet=True)


def fork_code(owner: str) -> dict[str, str]:
    repos = {}
    for key, name in CODE.items():
        repo = f"{owner}/{name}"
        if exists(repo):
            say(f"  {repo}: already there")
        else:
            gh("repo", "fork", f"{UPSTREAM}/{name}", "--clone=false", "--default-branch-only")
            say(f"  {repo}: copied")
        repos[key] = repo
    return repos


def has_file(repo: str, path: str) -> bool:
    return subprocess.run(["gh", "api", f"repos/{repo}/contents/{path}"], capture_output=True).returncode == 0


def create_results(owner: str) -> str:
    repo = f"{owner}/{RESULTS}"
    if exists(repo) and has_file(repo, ".github/workflows/publish.yml"):
        say(f"  {repo}: already there (left as it is)")
        return repo
    if not exists(repo):
        gh("repo", "create", repo, "--private", "--description", "My Research Runner results (private)")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "r"
        shutil.copytree(TEMPLATE, work)
        for cmd in (["init", "-q", "-b", "main"], ["add", "-A"],
                    ["-c", "user.name=research-bot", "-c", "user.email=research-bot@users.noreply.github.com",
                     "commit", "-q", "-m", "Research Runner results repository"],
                    ["remote", "add", "origin", f"https://github.com/{repo}.git"],
                    ["pull", "-q", "--rebase", "origin", "main"], ["push", "-q", "origin", "main"]):
            run("git", "-C", str(work), *cmd, check=cmd[0] != "pull")    # pull: an empty new repository has nothing
    say(f"  {repo}: ready (private, with its workflows)")
    return repo


def deploy_key(target: str, title: str) -> str:
    """A new write-enabled deploy key on target (replacing an earlier one with the same title); returns its private
    half, which is kept in memory only and goes straight into a secret."""
    if not DRY:
        listed = run("gh", "api", f"repos/{target}/keys", "--jq", f'.[] | select(.title == "{title}") | .id', check=False)
        for key_id in listed.split():
            gh("api", "-X", "DELETE", f"repos/{target}/keys/{key_id}", check=False)
    with tempfile.TemporaryDirectory() as tmp:
        key = Path(tmp) / "key"
        run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", title, "-f", str(key), quiet=True)
        gh("repo", "deploy-key", "add", f"{key}.pub", "--repo", target, "--allow-write", "--title", title)
        return key.read_text(encoding="utf-8") if key.exists() else ""


def clear_copied_results(site: str, owner: str) -> None:
    """A copied website carries someone else's locked files and status list: start empty, once. r/OWNER records whose
    results r/ holds, so a rerun clears a copy that was missed and never touches your own results."""
    marker = run("gh", "api", f"repos/{site}/contents/r/OWNER", "-H", "Accept: application/vnd.github.raw",
                 check=False, quiet=True)
    if marker.strip() == owner:
        say(f"  {site}: holds your own results (left as they are)")
        return
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "s"
        run("gh", "repo", "clone", site, str(work), "--", "-q", "--depth", "1")
        if DRY:
            return
        shutil.rmtree(work / "r", ignore_errors=True)
        (work / "r").mkdir()
        (work / "r" / "index.json").write_text("[]\n", encoding="utf-8")
        (work / "r" / "OWNER").write_text(owner + "\n", encoding="utf-8")
        for cmd in (["add", "-A"], ["-c", "user.name=research-bot", "-c", "user.email=research-bot@users.noreply.github.com",
                                    "commit", "-q", "-m", "Start with an empty results list"], ["push", "-q"]):
            run("git", "-C", str(work), *cmd, check=cmd[0] != "commit")
    say(f"  {site}: copied results cleared")


def main() -> int:
    global DRY
    ap = argparse.ArgumentParser(description="Set up your own Research Runner.")
    ap.add_argument("--dry-run", action="store_true", help="show every step; change nothing")
    ap.add_argument("--with-first-pass", action="store_true",
                    help="also set up EnGuru-lite's own public topic-name workflow (not needed for the planner)")
    args = ap.parse_args()
    DRY = args.dry_run

    say("Research Runner setup" + ("  (dry run: nothing is changed)" if DRY else ""))
    owner = check_tools()
    say(f"GitHub account: {owner}\n")
    kaggle_user = ask("Kaggle username (as in kaggle.com/<username>)", "KAGGLE_USERNAME", pattern=r"[A-Za-z0-9_-]+")
    kaggle_key = ask("Kaggle API token (KGAT_...; not shown)", "KAGGLE_KEY", secret=True, pattern=r"KGAT_[A-Za-z0-9]+|[a-f0-9]{32}")
    sender = ask("Gmail address that sends the emails", "EMAIL_FROM", pattern=r"[^@\s]+@[^@\s]+\.[a-z]{2,}")
    password = ask("Its Gmail app password (16 letters; not shown)", "SMTP_PASSWORD", secret=True, pattern=r"[a-z ]{16,19}").replace(" ", "")
    to = ask("Where the emails go", "EMAIL_TO", default=sender, pattern=r"[^@\s]+@[^@\s]+\.[a-z]{2,}(,\s*[^@\s]+@[^@\s]+\.[a-z]{2,})*")
    topics_file = ask("Your digest's topics: path to a Scribe config.yaml (Enter to skip; add it later)", "TOPICS_FILE", default="-")

    say("\n1. The open-source code")
    repos = fork_code(owner)
    say("2. Your private results repository")
    results = create_results(owner)
    say("3. Deploy keys (each reads and writes one repository)")
    results_key = deploy_key(results, "Research Runner: scribe + EnGuru-lite save results")
    site_key = deploy_key(repos["site"], "Research Runner: publisher writes locked results")
    say("4. Secrets")
    common = {"KAGGLE_USERNAME": kaggle_user, "KAGGLE_KEY": kaggle_key, "SMTP_PASSWORD": password}
    for name, value in {**common, "EMAIL_FROM": sender, "EMAIL_TO": to, "RUNNER_DEPLOY_KEY": site_key}.items():
        secret(results, name, value)
    for name, value in {**common, "SCRIBE_EMAIL_FROM": sender, "SCRIBE_EMAIL_TO": to, "RESULTS_DEPLOY_KEY": results_key}.items():
        secret(repos["scribe"], name, value)
    if args.with_first_pass:                   # opt-in: the planner itself needs nothing in this public copy
        for name, value in {**common, "ENGURU_EMAIL_FROM": sender, "ENGURU_EMAIL_TO": to,
                            "RESULTS_DEPLOY_KEY": results_key}.items():
            secret(repos["enguru"], name, value)
    if topics_file != "-":
        secret(repos["scribe"], "SCRIBE_CONFIG", Path(topics_file).expanduser().read_text(encoding="utf-8"))
        gh("variable", "set", "ENABLE_DIGEST", "--repo", repos["scribe"], "--body", "true")
    say("  saved (values sent only to GitHub)")
    say("5. Website, Actions and schedule")
    clear_copied_results(repos["site"], owner)
    gh("api", "-X", "PUT", f"repos/{repos['scribe']}/actions/permissions", "-F", "enabled=true", check=False)
    for wf in ("daily-digest.yml", "build-cache.yml"):
        gh("workflow", "enable", wf, "--repo", repos["scribe"], check=False)
    gh("api", "-X", "POST", f"repos/{repos['site']}/pages", "--input", "-",
       input_text=json.dumps({"source": {"branch": "main", "path": "/"}}), check=False, shown="settings")

    url = f"https://{owner.lower()}.github.io/{CODE['site']}/"
    say(f"""
Done. Your website: {url}  (live within a minute or two)

Next:
  - Open it, go to Research Planner, and connect: a fine-grained GitHub token for {CODE['scribe']} and {RESULTS},
    permission Actions: Read and write. The page explains each click.
  - Optional, faster runs: GitHub -> {repos['scribe']} -> Actions -> build-cache -> Run workflow (no GPU time).
  - {'Your digest starts every weekday at 9:00 AM IST.' if topics_file != '-' else 'For the daily digest: run this again with your topics file, or set SCRIBE_CONFIG and ENABLE_DIGEST=true in ' + repos['scribe'] + '.'}
""")
    return 0


if __name__ == "__main__":
    sys.exit(main())
