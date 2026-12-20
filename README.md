# Research Runner

A one-page web app with two tabs:

- **Daily Digest** — [Scribe](https://github.com/anandulle/scribe)'s Reader's Digest. It runs by itself Mon–Fri at
  09:00 IST; here you read every saved digest, or run one now.
- **Research Planner** — [EnGuru-lite](https://github.com/anandulle/EnGuru-lite). Write your research question, tap
  Run, and read the plan (literature → data → results so far → gaps → hypothesis) when it is ready, in EnGuru-lite's
  own page layout.

**Open it: <https://anandulle.github.io/research-runner/>** — on a phone or any browser. Add it to the home
screen ("Add to Home Screen" / "Install app") and it opens like an app.

It only starts GitHub Actions workflows and reads results. The work runs on GitHub Actions and Kaggle's free GPUs.
Results are saved in your **private** repository `research-results`; a short email says when one is ready.

## Security

- **No secrets in this site.** It is static HTML, CSS and JavaScript: no keys, no topic names, no research content.
- **Your token stays in your browser.** You paste a fine-grained GitHub token once on each device. It is kept in
  that browser's local storage and sent only to `api.github.com`. "Forget token" removes it.
- **The token can do very little.** Create it with access to only `scribe` and `research-results`, with
  *Actions: Read and write* and *Contents: Read-only*. It cannot change code or read secrets.
- **Your questions stay private.** The Research Planner runs in the private `research-results` repository, so the
  question, its log and the plan are never public.
- **Saved pages are shown safely.** A saved digest or plan is drawn in an isolated shadow DOM with its own styles
  (so it looks exactly as designed); scripts, frames, forms and event handlers are removed first.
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
