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
  3. makes two write-only keys: one that can write to your results repository only (for scribe and EnGuru-lite),
     one that can write to your website only (for the publisher); private halves go straight into GitHub secrets;
  4. saves every secret (asked without echo, sent only to GitHub through `gh`, never written to disk);
  5. clears results copied from someone else's website, turns on Actions, the digest's schedule, and the website.
Every step is safe to run again: what exists already is kept.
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


def fork_code(owner: str) -> tuple[dict[str, str], set[str]]:
    repos, new = {}, set()
    for key, name in CODE.items():
        repo = f"{owner}/{name}"
        if exists(repo):
            say(f"  {repo}: already there")
        else:
            gh("repo", "fork", f"{UPSTREAM}/{name}", "--clone=false", "--default-branch-only")
            say(f"  {repo}: copied")
            new.add(key)
        repos[key] = repo
    return repos, new


def create_results(owner: str) -> str:
    repo = f"{owner}/{RESULTS}"
    if exists(repo):
        say(f"  {repo}: already there (left as it is)")
        return repo
    gh("repo", "create", repo, "--private", "--description", "My Research Runner results (private)")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "r"
        shutil.copytree(TEMPLATE, work)
        for cmd in (["init", "-q", "-b", "main"], ["add", "-A"],
                    ["-c", "user.name=research-bot", "-c", "user.email=research-bot@users.noreply.github.com",
                     "commit", "-q", "-m", "Research Runner results repository"],
                    ["remote", "add", "origin", f"https://github.com/{repo}.git"], ["push", "-q", "origin", "main"]):
            run("git", "-C", str(work), *cmd)
    say(f"  {repo}: created (private)")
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


def clear_copied_results(site: str) -> None:
    """A copied website carries someone else's locked files and status list: start empty."""
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "s"
        run("gh", "repo", "clone", site, str(work), "--", "-q", "--depth", "1")
        if DRY or not (work / "r").exists():
            return
        shutil.rmtree(work / "r")
        (work / "r").mkdir()
        (work / "r" / "index.json").write_text("[]\n", encoding="utf-8")
        for cmd in (["add", "-A"], ["-c", "user.name=research-bot", "-c", "user.email=research-bot@users.noreply.github.com",
                                    "commit", "-q", "-m", "Start with an empty results list"], ["push", "-q"]):
            run("git", "-C", str(work), *cmd, check=cmd[0] != "commit")
    say(f"  {site}: copied results cleared")


def main() -> int:
    global DRY
    ap = argparse.ArgumentParser(description="Set up your own Research Runner.")
    ap.add_argument("--dry-run", action="store_true", help="show every step; change nothing")
    DRY = ap.parse_args().dry_run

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
    repos, copied = fork_code(owner)
    say("2. Your private results repository")
    results = create_results(owner)
    say("3. Write-only keys")
    results_key = deploy_key(results, "Research Runner: scribe + EnGuru-lite save results")
    site_key = deploy_key(repos["site"], "Research Runner: publisher writes locked results")
    say("4. Secrets")
    common = {"KAGGLE_USERNAME": kaggle_user, "KAGGLE_KEY": kaggle_key, "SMTP_PASSWORD": password}
    for name, value in {**common, "EMAIL_FROM": sender, "EMAIL_TO": to, "RUNNER_DEPLOY_KEY": site_key}.items():
        secret(results, name, value)
    for name, value in {**common, "SCRIBE_EMAIL_FROM": sender, "SCRIBE_EMAIL_TO": to, "RESULTS_DEPLOY_KEY": results_key}.items():
        secret(repos["scribe"], name, value)
    for name, value in {**common, "ENGURU_EMAIL_FROM": sender, "ENGURU_EMAIL_TO": to, "RESULTS_DEPLOY_KEY": results_key}.items():
        secret(repos["enguru"], name, value)
    if topics_file != "-":
        secret(repos["scribe"], "SCRIBE_CONFIG", Path(topics_file).expanduser().read_text(encoding="utf-8"))
        gh("variable", "set", "ENABLE_DIGEST", "--repo", repos["scribe"], "--body", "true")
    say("  saved (values sent only to GitHub)")
    say("5. Website, Actions and schedule")
    if "site" in copied:                      # only a website copied just now; never an existing one
        clear_copied_results(repos["site"])
    for repo in (repos["scribe"], repos["enguru"]):
        gh("api", "-X", "PUT", f"repos/{repo}/actions/permissions", "-F", "enabled=true", check=False)
    for wf in ("daily-digest.yml", "build-cache.yml"):
        gh("workflow", "enable", wf, "--repo", repos["scribe"], check=False)
    gh("api", "-X", "POST", f"repos/{repos['site']}/pages", "--input", "-",
       input_text=json.dumps({"source": {"branch": "main", "path": "/"}}), check=False, shown="settings")
    if repos["site"].split("/")[1] != "research-runner":
        gh("variable", "set", "SITE_REPO", "--repo", results, "--body", repos["site"])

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
