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

## Easy run

**No technical background needed.** About 20 minutes, once. After that it runs by itself, and you only read emails
and tap buttons on your own web page. It costs nothing.

### Step 1 · Make three free accounts

| Account | What it is for | How |
|---|---|---|
| **GitHub** | stores your copy of this tool and your private results, and runs it on a schedule | Sign up at [github.com/signup](https://github.com/signup) |
| **Kaggle** | lends a free computer with a powerful graphics card, where the AI reads the papers | Sign up at [kaggle.com](https://www.kaggle.com), then in *Settings* verify your phone number |
| **Gmail** (one you already have is fine) | sends you an email when a result is ready | Turn on *2-Step Verification*, then make an **app password** at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) and keep the 16 letters it shows |

On Kaggle, also make your **key**: click your picture → *Settings* → *API* → **Generate New Token**, and keep the text it
shows (it starts with `KGAT_`).

### Step 2 · Install three free programs

Download each one and click *Next* until it is done (keep the suggested options):

1. **Python** – [python.org/downloads](https://www.python.org/downloads/). On Windows, tick *Add Python to PATH* on the first screen.
2. **Git** – [git-scm.com/downloads](https://git-scm.com/downloads)
3. **GitHub CLI** – [cli.github.com](https://cli.github.com)

### Step 3 · Paste three lines

Open the **terminal**: on Windows press the *Start* key, type `PowerShell`, press Enter. On a Mac press
*Cmd + Space*, type `Terminal`, press Enter. Then paste these lines one at a time and press Enter after each:

```
gh auth login
git clone https://github.com/anandulle/research-runner.git
cd research-runner
```

The first line opens your browser: choose *GitHub.com*, then *Login with a web browser*, and click **Authorize**.

Now start the setup (Windows: the first line; Mac: the second):

```
py setup/setup.py
python3 setup/setup.py
```

### Step 4 · Answer five questions

The setup asks, one at a time:

1. your **Kaggle username** (the name in your Kaggle page's address, kaggle.com/*name*);
2. your **Kaggle key** (`KGAT_...`, from step 1; nothing shows while you paste it, that is normal);
3. your **Gmail address**;
4. its **app password** (the 16 letters; again nothing shows);
5. **where emails should go** (press Enter to use the same Gmail).

It may also ask for your digest topics; press Enter to skip, you can add them later. Then it does everything else by
itself and prints the address of **your own Research Runner page**. It is safe to run again if anything goes wrong.

### Step 5 · Use it

1. Open your page (`https://<your-github-name>.github.io/research-runner/`). Add it to your phone's home screen if you like.
2. Go to **Research Planner** and follow the on-screen steps once to connect it (it shows each click).
3. Type a research question (or tap *Try an example*), tick **Quick trial**, and press **Make my research plan**.
4. About half an hour later, an email arrives with **Open it** and a code. Tap the button, type the code, and your plan opens.

Each weekday morning the **daily digest** arrives the same way, once you have given it your topics.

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

## Setting up, step by step

You need: a GitHub account, a [Kaggle](https://www.kaggle.com) account (free; verify your phone for GPU access), a Gmail
address with an [app password](https://myaccount.google.com/apppasswords), and on your computer Python 3.11+, git and the
[GitHub CLI](https://cli.github.com) (`gh auth login` once).

The [easy run](#easy-run) above is all you type. It asks for your Kaggle username and API token (Kaggle → Settings → API → *Generate New Token*), the Gmail address and its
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
