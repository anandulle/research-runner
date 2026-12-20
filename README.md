# Research Runner

A one-page web app to start and follow the cloud runs of [Scribe](https://github.com/anandulle/scribe) (daily
research digest) and [EnGuru-lite](https://github.com/anandulle/EnGuru-lite) (research question → first pass).
**Open it: <https://anandulle.github.io/research-runner/>** — on a phone or any browser. Add it to the home
screen ("Add to Home Screen" / "Install app") and it opens like an app.

It only starts GitHub Actions workflows (`workflow_dispatch`) and lists their runs. The work runs on GitHub Actions
and Kaggle's free GPUs, and the results arrive by email.

## Security

- **No secrets in this site.** It is static HTML, CSS and JavaScript: no keys, no topic names, no research content.
- **Your token stays in your browser.** You paste a fine-grained GitHub token once on each device. It is kept in
  that browser's local storage and sent only to `api.github.com`. "Forget token" removes it.
- **The token can do very little.** Create it with access to only the two repositories and only the permission
  *Actions: Read and write*. It cannot read code, secrets or anything else.
- **No third-party code.** A Content-Security-Policy allows only this site's own script, and network requests
  only to `api.github.com`. Text from GitHub is inserted as text, never as HTML.

## Files

```
index.html             the page (and its Content-Security-Policy)
app.js                 GitHub API calls: start a workflow, list recent runs
style.css              light and dark themes, phone-sized layout
manifest.webmanifest   "Add to Home Screen" as an app
icon.svg, icon-*.png   the app icon
```
