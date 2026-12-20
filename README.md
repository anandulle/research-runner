# Research Runner

**Your research assistant, working in the cloud.** Open it on any phone or laptop:
**<https://anandulle.github.io/research-runner/>**

It does two things for you:

- **Daily Digest (public).** Every weekday at 9:00 AM (India time) it finds the newest papers on chosen topics, ranks
  them by relevance and impact and summarizes the best ones. Each digest is a page anyone can open here, in any
  browser, with no login; it is also emailed.
- **Research Planner (private).** Whenever you have a research question, type it in and tap a button. About 20
  minutes later an **email brings a link and a one-time code**. The link opens your research plan as a page in any
  browser: what is known, which datasets exist, what results look like so far, where the gaps are, and a testable
  idea, scored. Every number links to the sentence it comes from. **Save as HTML** keeps a copy.

The heavy work runs on free cloud computers, so no computer has to stay on. There is no subscription and no paid AI
service. Research plans are locked so that only the code in your email opens them.

<p align="center"><img src="assets/how-it-works.svg" alt="How it works: 1 you ask, 2 a free cloud GPU runs an open AI model that reads PubMed, 3 the result is saved privately, 4 you read it here and get an email" width="100%"></p>

---

## Contents

1. [What you see](#what-you-see)
2. [First-time setup (2 minutes)](#first-time-setup-2-minutes)
3. [Everyday use](#everyday-use)
4. [Writing a good research question](#writing-a-good-research-question)
5. [Example questions](#example-questions)
6. [Privacy and security](#privacy-and-security)
7. [If something goes wrong](#if-something-goes-wrong)
8. [How it is built](#how-it-is-built)

## What you see

| Tab | What it is for |
|---|---|
| **Daily Digest** | Public, no login. The latest Reader's Digest on top, earlier ones below; each opens as a page. When you are connected you can also run one now or re-send the last email |
| **Research Planner** | Write a question and tap **Make my research plan**. While it runs you see its progress; when it is done a card shows the question, the five steps with their numbers and the hypothesis, and **Read the full plan** opens it. (Or just use the link and code in the email, on any device) |
| **Log** | Every run, newest first, including the ones that did not work and why. Also where you remove your key from a device |

Use the button at the top right to switch between light, dark and your device's setting.

## First-time setup (2 minutes)

Reading digests and opening a plan from its email need nothing. Starting a plan and reading the Log need a key
from your GitHub account (a "token"); you do this once on each phone or computer.

1. Open [GitHub → new fine-grained token](https://github.com/settings/personal-access-tokens/new) and sign in.
2. **Name:** `Research Runner`. **Expiration:** e.g. 90 days (GitHub emails you before it expires).
3. **Repository access:** *Only select repositories* → `scribe` and `research-results`.
4. **Repository permissions:** *Actions* → **Read and write**, *Contents* → **Read-only**. Leave everything else.
5. **Generate token**, copy it (it starts with `github_pat_`) and paste it into the page. Tap **Connect**.

**On a phone, make it an app:** Android (Chrome) ⋮ → *Add to Home screen* · iPhone (Safari) Share → *Add to Home Screen*.

## Everyday use

**The digest needs nothing from you.** It arrives every weekday morning by email and appears in the Daily Digest tab.
On a day with nothing new, there is no digest.

**A research plan:**
1. Open **Research Planner** and write your question in the box.
2. Optional: open *Add detail* and add your data, your own results so far (the plan must beat them), how many years
   of PubMed to search, and papers you already know.
3. Tick **Quick trial** for a first try (fewer papers, about 10 minutes), or leave it off for the full plan (about
   20 minutes).
4. Tap **Make my research plan**. You can close the page.
5. An email arrives with **Open the plan** and a 10-letter code. Tap the button, type the code, and the plan opens in
   your browser; **Save as HTML** keeps a copy. (In the Research Planner tab you can also open it without the code.)
6. **Data (.zip)** in the plan's view gives you the whole run, to continue on a laptop with EnGuru-lite's agent team,
   which adds datasets with licences, competing hypotheses and a critic's review.

One plan runs at a time; a second one waits for the first. While one is waiting, the page asks you to hold the
next one (GitHub keeps only one waiting run).

## Writing a good research question

A strong question names five things:

| Part | Example |
|---|---|
| **Who / setting** | stage II colon cancer after surgery |
| **What** (marker, method, model) | an AI risk score from routine H&E slides |
| **Outcome and metric** | recurrence, C-index |
| **Compared with** today's best | the clinical high-risk features |
| **For whom / why** | to decide who needs chemotherapy |

Pattern: *In &lt;who&gt;, does &lt;what&gt; &lt;predict / improve / explain&gt; &lt;outcome&gt; compared with
&lt;today's best&gt;, and &lt;for whom / why&gt;?*

Narrow questions give sharper plans than broad ones. Start broad once to map a field, then ask narrower follow-ups
(each plan card has an **Ask a follow-up** button).

## Example questions

Tap *Need an idea? Try an example* in the Research Planner to use these:

| Topic | Question |
|---|---|
| AI on pathology slides | In stage II colon cancer after surgery, can an AI risk score from routine H&E pathology slides identify patients at high risk of recurrence more accurately than the clinical high-risk features used to decide on chemotherapy? |
| Lifestyle and survival | In people treated for early breast cancer, does regular physical activity after diagnosis improve overall survival compared with low activity, and does the benefit differ by tumour subtype (ER-positive vs triple-negative)? |
| Eye scans and the heart | In adults with type 2 diabetes, can deep learning on retinal photographs predict cardiovascular events better than standard clinical risk scores? |
| Earlier sepsis warning | In adults arriving at the emergency department with suspected infection, does adding routine blood-count markers to early warning scores detect sepsis earlier than the warning scores alone? |

## Privacy and security

- **Digests are public; plans are locked.** Digests list published papers, so they are ordinary pages. A research
  plan is put on the site only **encrypted** (AES-256, key derived from the code with 310,000 rounds of PBKDF2; an
  HMAC detects any change). The code exists only in your email. `open.html` unlocks it in your browser; nothing is
  sent anywhere.
- **Your questions stay private.** The Research Planner runs in the private repository `research-results`, so the
  question, its log and the readable plan are never public.
- **Your key stays on your device.** It is stored in that browser only and sent only to `api.github.com`. Remove it in
  **Activity → This device**.
- **The key can do very little.** It reaches only `scribe` and `research-results`, can start and read runs, and can
  read results. It cannot change code or read passwords.
- **No outside code.** A Content-Security-Policy allows only this site's own scripts and requests only to GitHub. A
  saved page is shown with its own styling in an isolated part of the page; any script, frame, form or event handler
  in it is removed first.

## If something goes wrong

| You see | What to do |
|---|---|
| "GitHub did not accept your key" | It expired or was copied wrongly: Activity → *Remove my key*, then connect a new one |
| "Your key is missing a permission" | Edit the token on GitHub: *Actions: Read and write*, *Contents: Read-only* |
| "Not found" | Edit the token: add both repositories, `scribe` and `research-results` |
| "That code does not open this result" | Check the code against the email (no 0, 1, I, L or O) |
| "Still being published" | The site updates within a minute of the email; try again shortly |
| A run shows **failed** in the Log | The reason is shown under it; *technical log* opens the full log on GitHub. Running it again is safe |
| "Taking longer than usual" | It is probably waiting for an earlier run on the same cloud computer; it starts by itself |
| No digest one morning | Nothing new was published on your topics, or see Activity |

## How it is built

```
Research Runner (this site, GitHub Pages)
   │  starts runs and reads results with your key
   ├── scribe              Daily Digest: GitHub Actions, Mon–Fri 09:00 IST → Kaggle GPU → email → saved
   └── research-results    private: the Research Planner run (EnGuru-lite) and every saved result
             scribe/<day>/    email.html, ranked lists, .zip, meta.json
             enguru/<run>/    summary.html, summary.md, run.zip, meta.json (with the card's numbers)
             publisher        on each new result: digest -> digests/<day>.html here (public);
                              plan -> r/<id>.bin here (encrypted) + email with the link and code
```

The AI model is Qwen3-30B-A3B, served with vLLM on Kaggle's free T4 ×2 GPUs. The model and its software are kept
ready on Kaggle, so a run does not download them again.

| File | Role |
|---|---|
| `index.html` | the page and its security policy |
| `app.js` | tabs, starting runs, progress, plan cards, the Log |
| `open.html`, `open.js` | the link in the email: unlock a plan with its code and show it |
| `render.js` | draws a saved page in its own layout (shared); the light / dark switch |
| `theme.js` | applies your light / dark choice before the page draws |
| `digests/`, `r/` | published digests (public) and locked plans, written by the publisher |
| `style.css` | light and dark themes, phone layout; colours follow EnGuru-lite's pages |
| `manifest.webmanifest`, `icon*` | "Add to Home Screen" as an app |
| `assets/how-it-works.svg` | the figure above |
