# Research Runner

**A research assistant that works in the cloud, for free, and keeps everything it makes private.**

- **Daily Digest.** Every weekday at 9:00 AM (India time, adjustable) it finds the newest papers on your topics, ranks
  them by relevance and impact, and summarizes the best ones ([Scribe](https://github.com/anandulle/scribe)).
- **Research Planner.** Type a research question; about 30 minutes later you get a research plan: what is known,
  which datasets exist, what results look like so far, where the gaps are, and a testable hypothesis, scored. Every
  number links to the sentence it comes from ([EnGuru-lite](https://github.com/anandulle/EnGuru-lite)).

It runs on GitHub Actions and Kaggle's free GPUs (an open model, Qwen3-30B), so no computer has to stay on, and there is
no subscription and no paid AI service.

<p align="center"><img src="assets/how-it-works.svg" alt="How it works: 1 you ask, 2 a free cloud GPU runs an open AI model that reads PubMed, 3 the result is locked with a one-time code, 4 you open it with the link and code from your email" width="100%"></p>

## Private by design

The code is open; **what it makes for you is never public, for anyone who sets it up**:

| What | Where it lives | Who can read it |
|---|---|---|
| Your questions, digests, plans, the papers they list, your search history | your **private** `research-results` repository | you |
| Each result on your website | only as a **locked** file (AES-256; the key comes from a one-time code) | whoever has the code from that result's email |
| Your website | a public status page: *a run is going / done / failed* and when, and an **Open** button | anyone, but it shows nothing you made (not even a plan's label) |
| Public run logs (Scribe) | no topic, paper or file name is printed | anyone, but there is nothing in them |
| The Research Planner's run | in your private repository; the question is read from the run's own event file and never logged | you |

The key you give your website (a GitHub token) can only start runs and see their status; it cannot read anything they
made. A result opens only with its code, which exists only in the email that announced it.

## Set up your own (15 minutes)

You need: a GitHub account, a [Kaggle](https://www.kaggle.com) account (free; verify your phone for GPU access), a Gmail
address with an [app password](https://myaccount.google.com/apppasswords), and on your computer Python 3.11+, git and the
[GitHub CLI](https://cli.github.com) (`gh auth login` once).

```bash
git clone https://github.com/anandulle/research-runner.git
cd research-runner
python setup/setup.py --dry-run     # see every step first; nothing is changed
python setup/setup.py               # then do it
```

It asks for your Kaggle username and API token (Kaggle → Settings → API → *Generate New Token*), the Gmail address and its
app password (typed without showing), where emails go, and optionally your digest topics (a Scribe `config.yaml`; see
[Scribe's README](https://github.com/anandulle/scribe)). Then, in your GitHub account, it:

1. copies the open-source code: `scribe`, `EnGuru-lite`, `research-runner` (your website);
2. creates your **private** `research-results` repository (from [template/results](template/results));
3. makes two deploy keys, each able to read and write one repository, and stores them as secrets;
4. stores every secret through `gh` (sent only to GitHub, never written to disk);
5. clears any results copied with the website, and turns on Actions, the digest's schedule and the website.

Running it again is safe. Finally open your website (`https://<you>.github.io/research-runner/`), go to **Research
Planner**, and connect it: the page explains each click (a fine-grained token for `scribe` and `research-results`,
permission *Actions: Read and write*, nothing else).

## Everyday use

**The digest** needs nothing from you: each weekday an email brings a link and a code. **A research plan:**

1. Research Planner → write your question (the grey text shows the pattern; *Try an example* fills one in).
2. Optional: *Add detail* (your data, your own results so far, years of PubMed, papers you know) and a short name
   (used only in your email's subject).
3. **Make my research plan.** The five steps light up as it works; you can close the page.
4. The email brings **Open it** and a 10-letter code. The plan opens in any browser; **Save as HTML** keeps a copy and
   **Data (.zip)** gives the whole run, to continue on a laptop with EnGuru-lite's agent team (datasets with licences,
   competing hypotheses, a critic's review).

**Writing a good question** names who, what, the outcome, today's best and why: *In &lt;who&gt;, does &lt;what&gt;
&lt;predict / improve / explain&gt; &lt;outcome&gt; compared with &lt;today's best&gt;, and &lt;for whom / why&gt;?* Narrow
questions give sharper plans.

| Example | Question |
|---|---|
| AI on pathology slides | In stage II colon cancer after surgery, can an AI risk score from routine H&E pathology slides identify patients at high risk of recurrence more accurately than the clinical high-risk features used to decide on chemotherapy? |
| Lifestyle and survival | In people treated for early breast cancer, does regular physical activity after diagnosis improve overall survival compared with low activity, and does the benefit differ by tumour subtype? |
| Eye scans and the heart | In adults with type 2 diabetes, can deep learning on retinal photographs predict cardiovascular events better than standard clinical risk scores? |

## If something goes wrong

| You see | Do |
|---|---|
| "That code does not open this result" | Check it against the email (no 0, 1, I, L or O) |
| "Still being published" | The site updates within a minute of the email; try again |
| A run shows **failed** in the Log | The reason is under it; *technical log* opens GitHub's log. Starting again is safe |
| "GitHub did not accept your key" | It expired: Log → *Remove my key*, then connect a new one |
| No digest one morning | Nothing new on your topics, or see the Log |
| Kaggle login fails in a run | Make a new Kaggle token and run `setup.py` again (or update `KAGGLE_KEY` in each repository) |

## How it fits together

```
your website (this repository, GitHub Pages)          public: status only + locked files
   │  starts runs and reads their status (your key: Actions only)
   ├── scribe              Mon–Fri 09:00 IST: Kaggle GPU → digest saved to research-results
   ├── EnGuru-lite          the planner's engine (public code)
   └── research-results    PRIVATE: research-planner (question → plan), every result, the digest's history,
                           and the publisher: lock each new result, put it on the website, email you link + code
```

| File | Role |
|---|---|
| `index.html`, `app.js` | the status page: three tabs, live infographics from your own run history, starting runs |
| `open.html`, `open.js` | opening a result: the code unlocks it in the browser (PBKDF2-SHA256, 600,000 rounds → AES-256 + HMAC) |
| `render.js`, `theme.js`, `style.css` | drawing a result in its own layout, isolated; light/dark |
| `config.json` | your repository names (the owner is read from the address) |
| `setup/setup.py` | the one-command setup |
| `template/results/` | your private results repository: the planner, the publisher and its tests |
| `r/` | written by your publisher: locked results and the status list |

**Security notes.** The pages load only their own scripts (Content-Security-Policy), call only GitHub's API, and insert
anything from GitHub as text. A result is drawn with its scripts, frames, forms and event handlers removed. The locked
format is `RR2 | salt | iv | HMAC-SHA256 | AES-256-CBC`, keys from PBKDF2-HMAC-SHA256 (600k rounds) of a random
10-character code (~49 bits); the HMAC is checked before anything is decrypted.

## License

MIT (code). See [LICENSE](LICENSE).
