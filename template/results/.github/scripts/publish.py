"""
publish.py - lock each new result, put the locked copy on your site, and email you the link and a one-time code.

Runs in GitHub Actions in your PRIVATE results repository (.github/workflows/publish.yml) whenever a result is
saved there: a daily digest (scribe/<day>/) or a research plan (enguru/<run>/). Everything generated stays private:

  1. lock the page (and, for a plan, its run folder) with a fresh random code:
       key  = PBKDF2-HMAC-SHA256(code, salt, 600000) -> 64 bytes = AES-256 key | HMAC-SHA256 key
       file = "RR2" | salt(16) | iv(16) | HMAC(iv | ciphertext)(32) | AES-256-CBC(content)
  2. put the locked files on your site (r/<random id>.bin, r/<id>.zip.bin) with the deploy key RUNNER_DEPLOY_KEY;
  3. rebuild r/index.json from every result: status only (kind, id, time, done/failed, trial) - nothing a person
     wrote or a model generated (not even the plan's label, which goes only into the email subject);
  4. email the link and the code (the code exists only in that email: never stored or logged);
  5. write published.json (id, link, time; never the code) so a result is published once.

If the site cannot be updated, the page itself is emailed instead, so a result is never lost.
Standard library only (AES via the openssl command, present on GitHub's runners).

Settings (environment): SITE_REPO (owner/name of your site, default <owner>/research-runner), SITE_URL (default
https://<owner>.github.io/<name>), RUNNER_DEPLOY_KEY, NOTIFY_FROM / NOTIFY_TO / SMTP_PASSWORD (Gmail).
"""

from __future__ import annotations

import hashlib
import hmac
import html
import json
import os
import secrets
import smtplib
import ssl
import subprocess
import sys
import tempfile
import time
from email.message import EmailMessage
from pathlib import Path

ITERATIONS = 600_000                 # must match open.js (RR2)
MAGIC = b"RR2"
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   # no 0/O, 1/I/L: easy to type from an email
CODE_LENGTH = 10                     # ~49 bits; with 600k PBKDF2 rounds per guess, not guessable offline
KINDS = {  # folder -> (page to lock, data to lock, how the email names it)
    "enguru": ("summary.html", "run.zip", "Research plan"),
    "scribe": ("email.html", None, "Daily digest"),
}


# ---- where things go -----------------------------------------------------------------------------------

def site() -> tuple[str, str]:
    """(git URL of the site repository, public URL of the site)"""
    owner = os.environ.get("GITHUB_REPOSITORY_OWNER", "")
    repo = os.environ.get("SITE_REPO") or f"{owner}/research-runner"
    o, name = repo.split("/", 1)
    url = os.environ.get("SITE_URL") or f"https://{o.lower()}.github.io/{name}"
    return os.environ.get("SITE_REPO_URL") or f"git@github.com:{repo}.git", url.rstrip("/")


# ---- the lock (mirrors open.js) ------------------------------------------------------------------------

def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def pretty(code: str) -> str:
    return f"{code[:5]}-{code[5:]}"


def _keys(code: str, salt: bytes) -> tuple[bytes, bytes]:
    k = hashlib.pbkdf2_hmac("sha256", code.encode(), salt, ITERATIONS, dklen=64)
    return k[:32], k[32:]


def _aes(data: bytes, key: bytes, iv: bytes, decrypt: bool = False) -> bytes:
    cmd = ["openssl", "enc", "-aes-256-cbc", "-K", key.hex(), "-iv", iv.hex(), "-nosalt"] + (["-d"] if decrypt else [])
    return subprocess.run(cmd, input=data, capture_output=True, check=True).stdout


def seal(content: bytes, code: str) -> bytes:
    salt, iv = secrets.token_bytes(16), secrets.token_bytes(16)
    enc_key, mac_key = _keys(code, salt)
    ciphertext = _aes(content, enc_key, iv)
    return MAGIC + salt + iv + hmac.new(mac_key, iv + ciphertext, hashlib.sha256).digest() + ciphertext


def unseal(blob: bytes, code: str) -> bytes:
    """The reverse (for the tests; the browser does this in open.js)."""
    if blob[:3] != MAGIC:
        raise ValueError("not a locked result")
    salt, iv, tag, ciphertext = blob[3:19], blob[19:35], blob[35:67], blob[67:]
    enc_key, mac_key = _keys(code, salt)
    if not hmac.compare_digest(tag, hmac.new(mac_key, iv + ciphertext, hashlib.sha256).digest()):
        raise ValueError("wrong code")
    return _aes(ciphertext, enc_key, iv, decrypt=True)


# ---- results -----------------------------------------------------------------------------------------

def results(root: Path) -> list[tuple[str, Path, dict]]:
    """Every saved result (kind, folder, meta.json), oldest first."""
    out = []
    for kind in KINDS:
        for folder in sorted((root / kind).glob("*/")) if (root / kind).is_dir() else []:
            try:
                out.append((kind, folder, json.loads((folder / "meta.json").read_text(encoding="utf-8"))))
            except (OSError, ValueError):
                continue
    return out


def ok(kind: str, folder: Path, meta: dict) -> bool:
    return (meta.get("status") or "done") == "done" and (folder / KINDS[kind][0]).is_file()


def published(folder: Path) -> dict | None:
    try:
        return json.loads((folder / "published.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def status_index(items: list[tuple[str, Path, dict]], ids: dict[Path, str]) -> list[dict]:
    """What the site may show: status only. Nothing a person wrote or a model generated."""
    rows = []
    for kind, folder, meta in items:
        row = {"kind": kind, "status": "done" if ok(kind, folder, meta) else "failed",
               "finished": str(meta.get("finished", ""))[:20], "run_id": str(meta.get("run_id", ""))[:20],
               "minutes": meta.get("minutes") if isinstance(meta.get("minutes"), (int, float)) else None,
               "trial": bool(meta.get("quick") or meta.get("smoke"))}
        if ids.get(folder):
            row["id"] = ids[folder]
        if row["status"] == "failed":                # the technical reason (never the question: see cloud.py)
            row["reason"] = " ".join(str(meta.get("error") or "The run did not finish.").split())[:200]
        rows.append(row)
    return sorted(rows, key=lambda r: r["finished"], reverse=True)


# ---- the site ----------------------------------------------------------------------------------------

def known_hosts(path: Path) -> str:
    """GitHub's SSH host keys, read from its API over verified HTTPS: a push can only ever reach GitHub."""
    import urllib.request
    keys = json.loads(urllib.request.urlopen("https://api.github.com/meta", timeout=30).read())["ssh_keys"]
    path.write_text("".join(f"github.com {k}\n" for k in keys), encoding="utf-8")
    return f"-o StrictHostKeyChecking=yes -o UserKnownHostsFile={path}"


def push_site(files: dict[str, bytes], key: str, attempts: int = 3) -> None:
    """Write files (path -> bytes) into the site repository in one commit."""
    git_url, _ = site()
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        env = dict(os.environ)
        if key.strip():
            key_file = tmp / "key"
            key_file.write_text(key.strip() + "\n", encoding="utf-8")
            key_file.chmod(0o600)
            env["GIT_SSH_COMMAND"] = f"ssh -i {key_file} -o IdentitiesOnly=yes {known_hosts(tmp / 'known_hosts')}"
        repo = tmp / "site"

        def git(*a, check=True):
            return subprocess.run(["git", "-C", str(repo), *a], env=env, check=check, capture_output=True, text=True)
        subprocess.run(["git", "clone", "-q", "--depth", "1", git_url, str(repo)], env=env, check=True,
                       capture_output=True, text=True)
        git("config", "user.name", "research-bot")
        git("config", "user.email", "research-bot@users.noreply.github.com")
        for path, blob in files.items():
            (repo / path).parent.mkdir(parents=True, exist_ok=True)
            (repo / path).write_bytes(blob)
        git("add", "-A")
        if git("diff", "--cached", "--quiet", check=False).returncode == 0:
            return
        git("commit", "-q", "-m", "results")
        for i in range(attempts):
            if git("push", "-q", "origin", "HEAD", check=False).returncode == 0:
                return
            if i + 1 < attempts:
                time.sleep(3 * (i + 1))
                if git("pull", "-q", "--rebase", "origin", "HEAD", check=False).returncode != 0:
                    git("rebase", "--abort", check=False)
                    break
        raise RuntimeError("could not push to the site")


# ---- email -------------------------------------------------------------------------------------------

def notification(kind: str, meta: dict, link: str | None, code: str | None, site_url: str,
                 sender: str, to: list[str]) -> EmailMessage:
    """Ready: a link and its code. Failed: the reason. Nothing else (the result itself is behind the code)."""
    what = KINDS[kind][2]
    label = " ".join(str(meta.get("label", "")).split())[:60]
    name = f"{what}{f' · {label}' if label else ''}"
    msg = EmailMessage()
    msg["From"], msg["To"] = f"Research Runner <{sender}>", ", ".join(to)
    if not code:
        msg["Subject"] = f"{name} did not finish"
        msg.set_content(f"{name} did not finish.\n\n{str(meta.get('error', ''))[:1500]}\n\n"
                        f"Details: {site_url}/#log\nStarting it again is safe.")
        return msg
    msg["Subject"] = f"{name} is ready"
    msg.set_content(f"{name} is ready.\n\nOpen it: {link}\nYour code: {pretty(code)}\n\n"
                    "The code opens this one result in any browser. Keep this email to open it again.\n"
                    f"Status of all your runs: {site_url}/")
    e = html.escape
    msg.add_alternative(f"""<!DOCTYPE html><html><body style="margin:0;background:#f6f7f9;font:15px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif;color:#1b1b1f">
<div style="max-width:520px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border:1px solid #e4e5e9;border-radius:14px;padding:22px">
<p style="margin:0;color:#62636b;font-size:13px">Research Runner</p>
<h1 style="font-size:20px;margin:6px 0 16px">{e(name)} is ready</h1>
<p style="margin:0 0 16px"><a href="{e(link)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">Open it</a></p>
<p style="margin:0;color:#62636b;font-size:13px">Your code</p>
<p style="margin:2px 0 14px;font:700 24px/1.2 ui-monospace,Consolas,monospace;letter-spacing:2px">{e(pretty(code))}</p>
<p style="margin:0;color:#62636b;font-size:12.5px">The code opens this one result in any browser. Keep this email to open it again.</p>
</div><p style="color:#62636b;font-size:12px;margin:14px 4px">Status of all your runs: <a href="{e(site_url)}/" style="color:#2563eb">{e(site_url.replace('https://', ''))}</a></p></div></body></html>""",
                        subtype="html")
    return msg


def fallback(kind: str, folder: Path, sender: str, to: list[str]) -> EmailMessage:
    """The site could not be updated: send the page itself, so the result still arrives."""
    msg = EmailMessage()
    msg["From"], msg["To"] = f"Research Runner <{sender}>", ", ".join(to)
    msg["Subject"] = f"{KINDS[kind][2]} (attached)"
    msg.set_content("Your result is attached; open it in a browser. (The link could not be made this time.)")
    msg.add_attachment((folder / KINDS[kind][0]).read_bytes(), maintype="text", subtype="html", filename=f"{folder.name}.html")
    return msg


def send(msg: EmailMessage, sender: str, to: list[str], password: str) -> None:
    errors = []
    for port in (465, 587):
        try:
            ctx = ssl.create_default_context()
            server = smtplib.SMTP_SSL("smtp.gmail.com", port, timeout=60, context=ctx) if port == 465 \
                else smtplib.SMTP("smtp.gmail.com", port, timeout=60)
            with server:
                if port == 587:
                    server.starttls(context=ctx)
                server.login(sender, password)
                server.send_message(msg, from_addr=sender, to_addrs=to)
            return
        except smtplib.SMTPAuthenticationError:
            raise RuntimeError("Gmail refused the app password (SMTP_PASSWORD)") from None
        except (smtplib.SMTPException, OSError) as exc:
            errors.append(f"port {port}: {type(exc).__name__}")
    raise RuntimeError("could not send the email (" + "; ".join(errors) + ")")


# ---- the run -----------------------------------------------------------------------------------------

def main(root: Path) -> int:
    sender = (os.environ.get("NOTIFY_FROM") or os.environ.get("ENGURU_EMAIL_FROM") or "").strip()
    to = [a.strip() for a in (os.environ.get("NOTIFY_TO") or os.environ.get("ENGURU_EMAIL_TO") or "").split(",") if a.strip()]
    password = (os.environ.get("SMTP_PASSWORD") or "").strip()
    _, site_url = site()
    items = results(root)
    new = [(k, f, m) for k, f, m in items if published(f) is None]
    if new and not (sender and to and password):
        print("Missing NOTIFY_FROM / NOTIFY_TO / SMTP_PASSWORD: cannot notify.", file=sys.stderr)
        return 1

    ids = {f: (published(f) or {}).get("id") for _, f, _ in items}
    files, codes = {}, {}
    for kind, folder, meta in new:
        if ok(kind, folder, meta):
            code, rid = new_code(), secrets.token_hex(12)
            files[f"r/{rid}.bin"] = seal((folder / KINDS[kind][0]).read_bytes(), code)
            data = KINDS[kind][1]
            if data and (folder / data).is_file():
                files[f"r/{rid}.zip.bin"] = seal((folder / data).read_bytes(), code)
            ids[folder], codes[folder] = rid, code
    files["r/index.json"] = json.dumps(status_index(items, ids), indent=1).encode()
    files["r/OWNER"] = (os.environ.get("GITHUB_REPOSITORY_OWNER", "") + "\n").encode()   # whose results r/ holds

    try:
        push_site(files, os.environ.get("RUNNER_DEPLOY_KEY", ""))
        on_site = True
    except Exception as exc:  # noqa: BLE001 - fall back to emailing the pages themselves
        on_site = False
        print(f"Could not update the site ({type(exc).__name__}); emailing the results themselves.")

    failures = 0
    for kind, folder, meta in new:
        code = codes.get(folder)
        link = f"{site_url}/open.html#{ids[folder]}" if code else None
        try:
            msg = fallback(kind, folder, sender, to) if code and not on_site else \
                notification(kind, meta, link, code, site_url, sender, to)
            send(msg, sender, to, password)
        except Exception as exc:  # noqa: BLE001 - keep going with the others
            failures += 1
            print(f"{kind}/{folder.name}: email failed ({type(exc).__name__})", file=sys.stderr)
            continue
        (folder / "published.json").write_text(json.dumps(
            {"id": ids[folder] if on_site else None, "link": link if on_site else None,
             "notified": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}, indent=1), encoding="utf-8")
        print(f"{kind}/{folder.name}: {'locked, on the site, notified' if code and on_site else 'notified'}")
    if not new:
        print("Nothing new; status list refreshed." if on_site else "Nothing new.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else ".")))
