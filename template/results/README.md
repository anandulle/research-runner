# Your research results (private)

This repository holds everything your Research Runner makes. It must stay **private**.

```
scribe/<day>/            each daily digest (email.html, ranked lists, meta.json)
enguru/<run>/            each research plan (summary.html, summary.md, run.zip, meta.json)
state/scribe/data/       the digest's seen-papers history
.github/workflows/
  research-planner.yml   a research plan: your question in (never logged), EnGuru-lite on Kaggle, the plan saved here
  publish.yml            each new result: locked with a one-time code, put on your site, link + code emailed to you
```

Nothing here is ever shown on your site: it gets only a locked copy and a status list (kind, time, done/failed).

Secrets (set by `setup/setup.py`): `KAGGLE_USERNAME`, `KAGGLE_KEY`, `EMAIL_FROM`, `EMAIL_TO`, `SMTP_PASSWORD`,
`RUNNER_DEPLOY_KEY`. Optional variables: `SITE_REPO`, `SITE_URL`, `ENGURU_REPO`.
