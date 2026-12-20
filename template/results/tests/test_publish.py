"""publish.py: everything generated is locked; the site gets a status list with no content; one email per result."""

import importlib.util
import json
import subprocess
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("publish", Path(__file__).resolve().parent.parent / ".github" / "scripts" / "publish.py")
publish = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publish)

SECRET = "Does SECRET-IDEA predict survival?"


def test_lock_round_trip_and_wrong_code():
    page = f"<html><body>{SECRET} ✓</body></html>".encode()
    code = publish.new_code()
    assert len(code) == 10 and set(code) <= set(publish.ALPHABET)
    blob = publish.seal(page, code)
    assert blob[:3] == b"RR2" and page not in blob
    assert publish.unseal(blob, code) == page
    with pytest.raises(ValueError, match="wrong code"):
        publish.unseal(blob, "AAAAAAAAAA")


def _results(tmp_path):
    for kind, name, meta, files in (
        ("enguru", "plan-1-kaggle", {"status": "done", "question": SECRET, "label": "colon H&E #1", "run_id": "77",
                                     "highlights": {"hypothesis": "SECRET-HYPOTHESIS"}, "finished": "2026-12-20T12:00:00Z"},
         {"summary.html": f"<html>{SECRET}</html>", "run.zip": "ZIPDATA"}),
        ("enguru", "plan-2-kaggle", {"status": "failed", "error": "No model could run", "finished": "2026-12-20T13:00:00Z"}, {}),
        ("scribe", "daily-digest-2026-12-21", {"status": "done", "subject": "SECRET-SUBJECT", "finished": "2026-12-21T04:00:00Z"},
         {"email.html": "<html>SECRET-PAPERS</html>"}),
        ("scribe", "daily-digest-2026-12-18", {"status": "done", "finished": "2026-12-18T04:00:00Z"}, {"email.html": "<html>old</html>"}),
    ):
        d = tmp_path / kind / name
        d.mkdir(parents=True)
        (d / "meta.json").write_text(json.dumps(meta))
        for f, text in files.items():
            (d / f).write_text(text)
    (tmp_path / "scribe" / "daily-digest-2026-12-18" / "published.json").write_text(json.dumps({"id": "abc"}))


def _bare_site(tmp_path):
    bare = tmp_path / "site.git"
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(bare)], check=True)
    seed = tmp_path / "seed"
    subprocess.run(["git", "clone", "-q", str(bare), str(seed)], check=True, capture_output=True)
    (seed / "index.html").write_text("site")
    for a in (["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "i"], ["push", "-q", "origin", "HEAD:main"]):
        subprocess.run(["git", "-C", str(seed), *a], check=True, capture_output=True)
    return bare


def _show(bare, path):
    return subprocess.run(["git", "--git-dir", str(bare), "show", f"main:{path}"], capture_output=True, check=True).stdout


def _env(monkeypatch, site_url):
    for k, v in (("NOTIFY_FROM", "me@gmail.com"), ("NOTIFY_TO", "me@gmail.com"), ("SMTP_PASSWORD", "x"),
                 ("RUNNER_DEPLOY_KEY", ""), ("SITE_REPO_URL", str(site_url)), ("SITE_REPO", "someone/research-runner")):
        monkeypatch.setenv(k, v)


def test_everything_is_locked_and_the_site_sees_status_only(tmp_path, monkeypatch):
    _results(tmp_path)
    bare = _bare_site(tmp_path)
    _env(monkeypatch, bare)
    sent = []
    monkeypatch.setattr(publish, "send", lambda msg, *a: sent.append(msg))
    assert publish.main(tmp_path) == 0
    assert {m["Subject"] for m in sent} == {"Daily digest is ready", "Research plan · colon H&E #1 is ready",
                                            "Research plan did not finish"}
    for m in sent:                                                   # the email is a notification only
        body = m.get_body(("plain",)).get_content()
        assert "SECRET" not in body and "SECRET" not in m["Subject"]
    plan = next(m for m in sent if "colon" in m["Subject"]).get_body(("plain",)).get_content()
    link = next(x.split()[-1] for x in plan.splitlines() if x.startswith("Open it:"))
    code = next(x.split()[-1] for x in plan.splitlines() if x.startswith("Your code:")).replace("-", "")
    assert link.startswith("https://someone.github.io/research-runner/open.html#")
    rid = link.rsplit("#", 1)[1]
    assert publish.unseal(_show(bare, f"r/{rid}.bin"), code) == f"<html>{SECRET}</html>".encode()
    assert publish.unseal(_show(bare, f"r/{rid}.zip.bin"), code) == b"ZIPDATA"      # the run folder too
    index = _show(bare, "r/index.json").decode()
    assert "SECRET" not in index                                     # no question, hypothesis, subject or papers
    rows = json.loads(index)
    assert [r["kind"] for r in rows] == ["scribe", "enguru", "enguru", "scribe"]
    assert {r["status"] for r in rows if r["kind"] == "enguru"} == {"done", "failed"}
    assert all("label" not in r for r in rows) and "colon" not in index      # a typed label is not public either
    assert next(r for r in rows if r["run_id"] == "77")["status"] == "done"
    assert next(r for r in rows if r["status"] == "failed")["reason"] == "No model could run"
    pub = (tmp_path / "enguru" / "plan-1-kaggle" / "published.json").read_text()
    assert rid in pub and code not in pub                            # the code lives only in the email
    sent.clear()
    assert publish.main(tmp_path) == 0 and not sent                  # nothing twice


def test_if_the_site_cannot_be_updated_the_page_itself_is_emailed(tmp_path, monkeypatch):
    _results(tmp_path)
    _env(monkeypatch, tmp_path / "missing.git")
    sent = []
    monkeypatch.setattr(publish, "send", lambda msg, *a: sent.append(msg))
    assert publish.main(tmp_path) == 0
    plan = next(m for m in sent if m["Subject"] == "Research plan (attached)")
    assert [a.get_filename() for a in plan.iter_attachments()] == ["plan-1-kaggle.html"]
    assert json.loads((tmp_path / "enguru" / "plan-1-kaggle" / "published.json").read_text())["link"] is None
