// Research Runner (status page). It never sees anything a run made:
//   r/index.json   on this site, written by your results repository's publisher: kind, time, done/failed, trial
//   GitHub Actions run status (with your key): live progress, durations, start buttons
// Every result is locked; "Open" leads to open.html, which asks for the one-time code from the result's email.
// The key lives only in this browser and is sent only to api.github.com (permission: Actions, nothing else).
"use strict";

const $ = (id) => document.getElementById(id);
const KEY = { token: "rr.token", draft: "rr.draft", panel: "rr.panel", intro: "rr.intro" };
const PANELS = ["digest", "planner", "log"];
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const connected = () => Boolean(store.get(KEY.token));

// ---- settings: config.json, the owner from this site's own address --------------------------------------
const CFG = { owner: "", results_repo: "research-results", digest_repo: "scribe",
              digest_workflow: "daily-digest.yml", planner_workflow: "research-planner.yml" };
async function loadConfig() {
  try { Object.assign(CFG, await (await fetch("config.json", { cache: "no-store" })).json()); } catch { /* defaults */ }
  if (!CFG.owner) CFG.owner = (location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i) || [])[1] || "";
  $("repo-a").textContent = CFG.digest_repo;
  $("repo-b").textContent = CFG.results_repo;
}
const flows = () => ({
  digest: { repo: CFG.digest_repo, workflow: CFG.digest_workflow, kind: "scribe" },
  planner: { repo: CFG.results_repo, workflow: CFG.planner_workflow, kind: "enguru" },
});

// ---- GitHub API (Actions only) -----------------------------------------------------------------------------
function explain(status, detail) {
  if ((status === 403 || status === 429) && /rate limit/i.test(detail)) return "GitHub's hourly limit for your key was reached; it resets within the hour.";
  if (status === 401) return "GitHub did not accept your key (it may have expired). Remove it in the Log tab and connect a new one.";
  if (status === 403) return "Your key is missing a permission: it needs Actions: Read and write.";
  if (status === 404) return `Not found. Check that your key includes ${CFG.digest_repo} and ${CFG.results_repo}.`;
  if (status === 422) return `GitHub refused the request: ${detail}`;
  return `GitHub answered ${status}${detail ? `: ${detail}` : ""}`;
}
async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.github.com/repos/${CFG.owner}/${path}`, {
    method, cache: "no-store", referrerPolicy: "no-referrer", body: body ? JSON.stringify(body) : undefined,
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
               Authorization: `Bearer ${store.get(KEY.token)}`, ...(body ? { "Content-Type": "application/json" } : {}) },
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* no body */ }
    throw Object.assign(new Error(explain(res.status, detail)), { status: res.status });
  }
  return res.status === 204 ? null : res.json();
}
const start = (flow, inputs) => api(`${flows()[flow].repo}/actions/workflows/${flows()[flow].workflow}/dispatches`,
  { method: "POST", body: { ref: "main", inputs } });

// ---- helpers ------------------------------------------------------------------------------------------------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "on") Object.entries(v).forEach(([ev, fn]) => n.addEventListener(ev, fn));
    else if (k === "style") n.setAttribute("style", v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return n;
}
let toastTimer;
function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("bad", bad);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 6000);
}
async function busy(button, work) {
  button.disabled = true;
  try { await work(); } catch (e) { toast(e.message, true); } finally { button.disabled = false; }
}
const minutesSince = (iso) => Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
const runMinutes = (r) => ((r.status === "completed" ? new Date(r.updated_at) : new Date()) - new Date(r.run_started_at || r.created_at)) / 60000;
function ago(iso) {
  const m = Math.round(minutesSince(iso));
  if (!iso || Number.isNaN(m)) return "";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 36 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
function outcome(r) {                                        // one rule for the Log and its badge
  if (r.status !== "completed") return "running";
  if (r.conclusion === "success") return "done";
  if (["cancelled", "skipped", "neutral"].includes(r.conclusion)) return r.conclusion;
  return "failed";
}

// ---- tabs and the intro ---------------------------------------------------------------------------------
let panel = "digest";
function showPanel(name) {
  panel = PANELS.includes(name) ? name : "digest";
  store.set(KEY.panel, panel);
  document.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.panel === panel)));
  PANELS.forEach((p) => { $(`panel-${p}`).hidden = p !== panel; });
  const needsKey = !connected() && panel !== "digest";
  $("setup").hidden = !needsKey;
  $("plan-form").hidden = !connected();
  $("log-card").hidden = !connected();
  $("device-card").hidden = !connected();
  $("digest-owner").hidden = !connected();
}
function showIntro(show) {
  $("intro").hidden = !show;
  $("intro-show").hidden = show;
  store.set(KEY.intro, show ? "shown" : "hidden");
}

// ---- data -------------------------------------------------------------------------------------------------
const state = { index: [], runs: { digest: [], planner: [] }, problems: [] };

async function loadIndex() {
  try {
    const res = await fetch("r/index.json", { cache: "no-store" });
    const data = res.ok ? await res.json() : [];
    state.index = Array.isArray(data) ? data.filter((r) => r && typeof r === "object") : [];
  } catch { state.index = []; }
}
async function loadRuns(flow) {
  const f = flows()[flow];
  state.runs[flow] = (await api(`${f.repo}/actions/workflows/${f.workflow}/runs?per_page=30`)).workflow_runs;
}

let loading = false;
async function reload() {
  if (loading) return;
  loading = true;
  state.problems = [];
  const jobs = [loadIndex()];
  if (connected()) jobs.push(loadRuns("digest"), loadRuns("planner"));
  (await Promise.allSettled(jobs)).forEach((r) => { if (r.status === "rejected") state.problems.push(r.reason.message); });
  loading = false;
  try { render(); } finally { schedule(); }       // a bad status list must not stop the refreshing
}
let timer;
function schedule() {
  clearTimeout(timer);
  const live = running("digest").length + running("planner").length > 0;
  timer = setTimeout(() => { if (!document.hidden) reload(); else schedule(); }, live ? 30000 : connected() ? 120000 : 600000);
}
const running = (flow) => state.runs[flow].filter((r) => r.status !== "completed");
const results = (kind) => state.index.filter((r) => r.kind === kind);

// Typical duration from your own history: the median of finished runs (index first, Actions as a fallback).
function typicalMinutes(flow) {
  const kind = flows()[flow].kind;
  const fromIndex = results(kind).filter((r) => r.status === "done" && !r.trial && r.minutes > 0).map((r) => r.minutes);
  const fromRuns = state.runs[flow].filter((r) => outcome(r) === "done").map(runMinutes).filter((m) => m > 3);
  const m = median(fromIndex.length >= 2 ? fromIndex : fromRuns);
  return { minutes: m ? Math.round(m) : null, from: fromIndex.length >= 2 ? fromIndex.length : fromRuns.length };
}

// ---- infographics ------------------------------------------------------------------------------------------
// The five steps of a plan. Their share of a run's time (from EnGuru-lite's own logs), scaled to YOUR typical time.
const PLAN_STEPS = [
  { t: "Literature", s: "papers found and read", share: 0.30 },
  { t: "Data", s: "datasets the field uses", share: 0.10 },
  { t: "Results so far", s: "typical and best scores", share: 0.10 },
  { t: "Gaps", s: "open problems", share: 0.15 },
  { t: "Hypothesis", s: "a testable idea, scored", share: 0.15 },
];
const START_SHARE = 0.20;                                   // getting a GPU and loading the model

function renderPipeline() {
  const run = running("planner").find((r) => r.status === "in_progress") || running("planner")[0];
  const typical = typicalMinutes("planner");
  const total = typical.minutes || 25;
  let at = -1, pct = 0;
  if (run && run.status === "in_progress") {
    const frac = Math.min(0.97, runMinutes(run) / total);
    pct = Math.round(frac * 100);
    let edge = START_SHARE;
    at = frac < START_SHARE ? -1 : PLAN_STEPS.findIndex((s) => { edge += s.share; return frac < edge; });
    if (frac >= START_SHARE && at === -1) at = PLAN_STEPS.length - 1;     // past the estimate: still the last step
  }
  $("pipeline").replaceChildren(...PLAN_STEPS.map((s, i) => {
    const cls = !run ? "" : i < at ? "done" : i === at ? "on" : "";
    const mins = Math.max(1, Math.round(s.share * total));
    return el("div", { class: `pstep ${cls}` },
      el("div", { class: "pnum", textContent: cls === "done" ? "✓" : String(i + 1) }),
      el("b", { textContent: s.t }), el("span", { textContent: s.s }),
      el("small", { textContent: `~${mins} min` }));
  }));
  $("pipeline").style.setProperty("--pct", `${pct}%`);
  $("pipeline").classList.toggle("live", Boolean(run));
  const plans = results("enguru").filter((r) => r.status === "done").length;
  $("pipeline-note").textContent = run
    ? (run.status === "in_progress"
      ? (at < 0 ? "Getting a free GPU and loading the AI model…" : `Now: ${PLAN_STEPS[at].t.toLowerCase()} · ${Math.round(runMinutes(run))} of about ${total} min`)
      : "Waiting for the previous run to finish…")
    : typical.minutes ? `A plan takes about ${typical.minutes} min (your last ${typical.from} runs). ${plans} plan${plans === 1 ? "" : "s"} made so far.`
      : "A plan takes about 20–30 minutes.";
}

// A ring that counts down to the next 09:00 IST on a weekday (IST = UTC+5:30).
function nextDigestAt() {
  const now = Date.now();
  const ist = new Date(now + 330 * 60000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 9, 0) - 330 * 60000);
  if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
  while ([0, 6].includes(new Date(d.getTime() + 330 * 60000).getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
function renderCountdown() {
  const next = nextDigestAt();
  const mins = (next - Date.now()) / 60000;
  const frac = Math.max(0, Math.min(1, 1 - mins / (24 * 60)));
  const total = Math.max(0, Math.round(mins)), h = Math.floor(total / 60), m = total % 60;
  const day = next.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  $("countdown").replaceChildren(
    el("div", { class: "ring", style: `--p:${Math.round(frac * 100)}` },
      el("div", { class: "ring-in" }, el("b", { textContent: h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h ? `${h} h ${m} m` : `${m} min` }),
        el("span", { textContent: "to the next digest" }))),
    el("p", { class: "small muted center", textContent: `${day}, 9:00 AM IST` }));
}

// The last 15 weekdays: one square each (done, test run, failed, nothing new).
function renderStrip() {
  const days = [];
  const d = new Date(Date.now() + 330 * 60000);
  while (days.length < 15) {
    if (![0, 6].includes(d.getUTCDay())) days.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  const byDay = {};
  for (const r of results("scribe")) {
    const k = String(r.finished).slice(0, 10);
    if (!byDay[k] || r.status === "done") byDay[k] = r;
  }
  const typical = typicalMinutes("digest");
  $("digest-strip").replaceChildren(
    el("div", { class: "strip" }, ...days.map((k) => {
      const r = byDay[k];
      const cls = !r ? "none" : r.status !== "done" ? "bad" : r.trial ? "trial" : "ok";
      const label = !r ? "no digest" : r.status !== "done" ? "failed" : r.trial ? "test run" : "digest ready";
      return el("span", { class: `sq ${cls}`, title: `${new Date(`${k}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${label}` });
    })),
    el("p", { class: "small muted", textContent: `Last 15 weekdays${typical.minutes ? ` · a digest takes about ${typical.minutes} min` : ""}` }));
}

// ---- lists -------------------------------------------------------------------------------------------------
function resultItem(r, name) {
  return el("li", {}, el("div", { class: "item" },
    el("span", { class: "grow" }, el("b", { textContent: name }),
      el("span", { class: "small muted", textContent: `  ${when(r.finished)}` }),
      r.trial ? el("span", { class: "tag", style: "margin-left:8px", textContent: "trial" }) : null),
    el("a", { class: "btn primary", href: `open.html#${r.id}`, textContent: "Open" })));
}
const showAll = { digest: false, plan: false };
function fillList(key, list, msg, items, name, empty) {
  const shown = showAll[key] ? items : items.slice(0, 6);
  $(list).replaceChildren(...shown.map((r) => resultItem(r, name)),
    ...(items.length > shown.length ? [el("li", {}, el("button", { class: "link", type: "button", textContent: `Show all ${items.length}`,
      on: { click: () => { showAll[key] = true; renderLists(); } } }))] : []));
  $(msg).textContent = items.length ? "" : empty;
}
function renderLists() {
  fillList("digest", "digest-list", "digest-msg", results("scribe").filter((r) => r.status === "done" && r.id),
    "Reader's Digest", "Your digests will appear here after the next 9:00 AM run.");
  fillList("plan", "plan-list", "plan-msg", results("enguru").filter((r) => r.status === "done" && r.id),
    "Research plan", "Your plans will appear here.");
}

function renderWorking(flow, box) {
  const typical = typicalMinutes(flow).minutes || (flow === "digest" ? 35 : 25);
  box.replaceChildren(...running(flow).map((r) => {
    const waiting = r.status !== "in_progress";
    const m = runMinutes(r);
    return el("section", { class: "card working" },
      el("div", { class: "card-head" },
        el("h3", { textContent: waiting ? "Waiting for the previous run to finish…" : flow === "digest" ? "Preparing the digest…" : "Working on your research plan…" }),
        el("span", { class: "tag warn", textContent: `${Math.round(m)} min` })),
      el("div", { class: "bar" }, el("i", { style: `width:${waiting ? 2 : Math.min(97, Math.round((m / typical) * 100))}%` })),
      el("p", { class: "small muted", textContent: m > typical * 1.8 ? "Taking longer than usual; you can close this page, an email will come."
        : `Usually about ${typical} minutes. You can close this page; an email will come with the link and code.` }));
  }));
}

let logSignature = "";
function renderLog() {
  if (!connected()) return;
  const entries = [];
  for (const [flow, runs] of Object.entries(state.runs)) for (const r of runs) entries.push({ flow, r });
  entries.sort((a, b) => new Date(b.r.created_at) - new Date(a.r.created_at));
  const top = entries.slice(0, 40);
  const failed = state.index.filter((x) => x.status === "failed");
  const signature = JSON.stringify([top.map(({ r }) => [r.id, r.status, r.conclusion]), failed.length, state.problems]);
  $("log-msg").textContent = state.problems.length ? state.problems.join(" · ") : top.length ? "" : "No runs yet.";
  $("log-msg").style.color = state.problems.length ? "var(--bad)" : "";
  if (signature === logSignature) return;                  // rebuilt only on change
  logSignature = signature;
  $("log").replaceChildren(...top.map(({ flow, r }) => {
    const o = outcome(r);
    const tag = { running: ["warn", "running"], done: ["good", "done"], failed: ["bad", "failed"] }[o] || ["", o];
    const what = flow === "digest" ? `Daily digest${r.event === "schedule" ? " (scheduled)" : ""}` : "Research plan";
    const saved = failed.find((x) => String(x.run_id) === String(r.id));
    const why = o === "failed" ? (saved && saved.reason) || "It stopped before finishing; the technical log on GitHub shows the step."
      : o === "cancelled" ? "Cancelled (for example replaced by a newer request); start it again if you still need it." : null;
    return el("div", { class: "entry" },
      el("div", { class: "row" },
        el("span", {}, el("b", { textContent: what }), el("span", { class: "small muted", textContent: `  ${ago(r.created_at)} · ${Math.round(runMinutes(r))} min` })),
        el("span", { class: "buttons" }, el("span", { class: `tag ${tag[0]}`, textContent: tag[1] }),
          el("a", { class: "small", href: r.html_url, target: "_blank", rel: "noopener", textContent: "technical log" }))),
      why ? el("p", { class: o === "failed" ? "why" : "small muted", style: "margin-top:6px", textContent: why }) : null);
  }));
}

function render() {
  renderCountdown();
  renderStrip();
  renderPipeline();
  renderLists();
  renderWorking("digest", $("digest-working"));
  renderWorking("planner", $("planner-working"));
  renderLog();
  const live = running("planner").length;
  $("count-planner").hidden = !live;
  $("count-planner").textContent = live ? `${live} running` : "";
  const recent = Object.values(state.runs).flat().filter((r) => outcome(r) === "failed" && minutesSince(r.created_at) < 7 * 1440).length;
  $("count-log").hidden = !recent;
  $("count-log").textContent = String(recent);
}

// ---- starting runs ------------------------------------------------------------------------------------
const DIGEST = {
  full: { inputs: { smoke_test: "false", resend_last: "false" }, ask: "Get today's digest now? It runs on a free cloud GPU; an email brings the link and code.", done: "Started. An email will bring the link and code." },
  resend: { inputs: { smoke_test: "true", resend_last: "true" }, ask: null, done: "Emailing the last digest again (about 2 minutes)." },
  smoke: { inputs: { smoke_test: "true", resend_last: "false" }, ask: "Run a quick test with 1 paper?", done: "Quick test started." },
};
function startDigest(ev) {
  const kind = DIGEST[ev.currentTarget.dataset.scribe];
  if (kind.ask && !confirm(kind.ask)) return;
  busy(ev.currentTarget, async () => { await start("digest", kind.inputs); toast(kind.done); setTimeout(reload, 5000); });
}

const DRAFT = ["q", "ctx", "base", "years", "seeds", "label"];
const saveDraft = () => store.set(KEY.draft, JSON.stringify(Object.fromEntries(DRAFT.map((f) => [f, $(f).value]))));
function loadDraft() {
  try {
    const d = JSON.parse(store.get(KEY.draft) || "{}");
    DRAFT.forEach((f) => { if (typeof d[f] === "string" && d[f]) $(f).value = d[f]; });
  } catch { /* no draft */ }
}
function clearDraft() {
  store.del(KEY.draft);
  ["q", "ctx", "base", "seeds", "label"].forEach((f) => { $(f).value = ""; });
  $("years").value = "10";
  $("quick").checked = false;
}
function startPlan(ev) {
  ev.preventDefault();
  const question = $("q").value.trim();
  if (question.length < 10 || question.length > 2000) { toast("Please write your question in one or a few sentences (10–2000 characters).", true); return; }
  if (running("planner").some((r) => r.status !== "in_progress")) {   // GitHub keeps only one waiting run
    toast("One plan is already waiting to start. Start this one when the waiting plan has begun.", true);
    return;
  }
  if (running("planner").length && !confirm("A plan is being made right now. Yours will start when it finishes. Continue?")) return;
  const button = ev.submitter || $("plan-form").querySelector("button[type=submit]");
  busy(button, async () => {
    await start("planner", { question, context: $("ctx").value.trim(), baseline: $("base").value.trim(),
      years: String(Math.min(50, Math.max(1, parseInt($("years").value, 10) || 10))),
      seed_papers: $("seeds").value.trim(), label: $("label").value.trim().slice(0, 60), quick: String($("quick").checked) });
    clearDraft();
    toast("Started. When it is ready, an email brings the link and a one-time code.");
    setTimeout(reload, 5000);
  });
}

const EXAMPLES = [
  { t: "AI on pathology slides", s: "Can slides find the patients who need chemotherapy?",
    q: "In stage II colon cancer after surgery, can an AI risk score from routine H&E pathology slides identify patients at high risk of recurrence more accurately than the clinical high-risk features used to decide on chemotherapy?" },
  { t: "Lifestyle and survival", s: "Does exercise help, and for whom?",
    q: "In people treated for early breast cancer, does regular physical activity after diagnosis improve overall survival compared with low activity, and does the benefit differ by tumour subtype (ER-positive vs triple-negative)?" },
  { t: "Eye scans and the heart", s: "Can a photo of the eye predict heart disease?",
    q: "In adults with type 2 diabetes, can deep learning on retinal photographs predict cardiovascular events better than standard clinical risk scores?" },
  { t: "Earlier sepsis warning", s: "Can a routine blood test flag sepsis sooner?",
    q: "In adults arriving at the emergency department with suspected infection, does adding routine blood-count markers to early warning scores detect sepsis earlier than the warning scores alone?" },
];
function renderExamples() {
  $("examples").replaceChildren(...EXAMPLES.map((x) => el("button", { class: "example", type: "button",
    on: { click: () => { $("q").value = x.q; saveDraft(); $("examples-box").open = false; $("q").focus(); } } },
  el("b", { textContent: x.t }), el("span", { textContent: x.s }))));
}

// ---- connecting -----------------------------------------------------------------------------------------
async function connect(ev) {
  ev.preventDefault();
  const token = $("token").value.trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) { $("setup-msg").textContent = "That does not look like a GitHub token. It starts with github_pat_."; return; }
  if (!CFG.owner) { $("setup-msg").textContent = "Set \"owner\" in config.json (this site is not on <owner>.github.io)."; return; }
  store.set(KEY.token, token);
  $("setup-msg").textContent = "Checking…";
  try {
    for (const f of Object.values(flows())) await api(`${f.repo}/actions/workflows/${f.workflow}`);
    $("token").value = "";
    $("setup-msg").textContent = "";
    showPanel(panel);
    toast("Connected.");
    reload();
  } catch (e) {
    store.del(KEY.token);
    $("setup-msg").textContent = e.message;
  }
}
function forget() {
  if (!confirm("Remove your GitHub key (and any unsent question) from this browser?")) return;
  store.del(KEY.token);
  clearDraft();
  clearTimeout(timer);
  state.runs = { digest: [], planner: [] };
  logSignature = "";
  $("log").replaceChildren();
  showPanel(panel);
  reload();
}

document.addEventListener("DOMContentLoaded", async () => {
  RR.wireTheme();
  await loadConfig();
  $("intro-hide").addEventListener("click", () => showIntro(false));
  $("intro-again").addEventListener("click", () => showIntro(true));
  $("token-form").addEventListener("submit", connect);
  $("plan-form").addEventListener("submit", startPlan);
  DRAFT.forEach((f) => $(f).addEventListener("input", saveDraft));
  loadDraft();
  renderExamples();
  document.querySelectorAll("[data-scribe]").forEach((b) => b.addEventListener("click", startDigest));
  document.querySelectorAll("[data-panel]").forEach((b) => b.addEventListener("click", () => {
    showPanel(b.dataset.panel);
    history.replaceState(null, "", `#${b.dataset.panel}`);
  }));
  document.querySelectorAll("[data-reload]").forEach((b) => b.addEventListener("click", reload));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reload(); });
  $("forget").addEventListener("click", forget);
  showIntro(store.get(KEY.intro) !== "hidden");
  showPanel(location.hash.slice(1) || store.get(KEY.panel) || "digest");
  render();
  reload();
  setInterval(renderCountdown, 60000);
});
