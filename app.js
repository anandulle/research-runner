// Research Runner: three tabs.
//   Daily Digest     public: digests/index.json on this site; each digest opens as a page in any browser.
//   Research Planner yours: write a question, run it privately, read the plan (EnGuru-lite's page, unchanged).
//   Log              yours: every run, including failures and why.
// The GitHub key (token) lives only in this browser and is sent only to api.github.com. GitHub data enters the
// page as text; a saved plan is drawn by render.js in an isolated shadow DOM with nothing executable kept.
"use strict";

const OWNER = "anandulle";
const RESULTS = "research-results";
const FLOWS = {
  digest: { repo: "scribe", workflow: "daily-digest.yml", minutes: 35 },
  planner: { repo: "research-results", workflow: "research-planner.yml", minutes: 25 },
};
const KEY = { token: "rr.token", draft: "rr.draft", panel: "rr.panel", intro: "rr.intro" };
const PANELS = ["digest", "planner", "log"];
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const connected = () => Boolean(store.get(KEY.token));

// ---- GitHub API ------------------------------------------------------------------------------------------
function explain(status, detail) {
  if ((status === 403 || status === 429) && /rate limit/i.test(detail)) return "GitHub's hourly limit for your key was reached. It resets within the hour.";
  if (status === 401) return "GitHub did not accept your key (it may have expired). Remove it in the Log tab and connect a new one.";
  if (status === 403) return "Your key is missing a permission: it needs Actions: Read and write, and Contents: Read-only.";
  if (status === 404) return "Not found. Check that your key includes the scribe and research-results repositories.";
  if (status === 422) return `GitHub refused the request: ${detail}`;
  return `GitHub answered ${status}${detail ? `: ${detail}` : ""}`;
}

async function call(path, { accept = "application/vnd.github+json", method = "GET", body } = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    method, cache: "no-store", referrerPolicy: "no-referrer",
    headers: { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${store.get(KEY.token)}`,
               ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* no body */ }
    throw Object.assign(new Error(explain(res.status, detail)), { status: res.status });
  }
  return res;
}
const api = async (path, opts) => { const r = await call(path, opts); return r.status === 204 ? null : r.json(); };
const raw = async (path, as = "text") => {
  const r = await call(path, { accept: "application/vnd.github.raw" });
  return as === "blob" ? r.blob() : r.text();
};
const start = (flow, inputs) => api(`/repos/${OWNER}/${FLOWS[flow].repo}/actions/workflows/${FLOWS[flow].workflow}/dispatches`,
  { method: "POST", body: { ref: "main", inputs } });

// ---- helpers ------------------------------------------------------------------------------------------------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "on") Object.entries(v).forEach(([ev, fn]) => n.addEventListener(ev, fn));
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
function ago(iso) {
  const m = Math.round(minutesSince(iso));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 36 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
function dayOf(name) {
  const m = name.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`) : null;
}
const longDate = (d) => (d ? d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : "");

// Next 09:00 IST on a weekday (IST = UTC+5:30, no daylight saving).
function nextDigest() {
  const ist = new Date(Date.now() + 330 * 60000);
  const today = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  const d = new Date(today);
  if (ist.getUTCHours() >= 9) d.setUTCDate(d.getUTCDate() + 1);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  const days = Math.round((d - today) / 86400000);
  const label = days === 0 ? "today" : days === 1 ? "tomorrow" : d.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" });
  return `Next digest: ${label}, 9:00 AM IST`;
}

// One rule for what a finished run means, used by the Log and its badge alike.
function outcome(r) {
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
  const needsKey = panel !== "digest" && !connected();
  $("setup").hidden = !needsKey;
  $("plan-form").hidden = needsKey;
  $("log-card").hidden = needsKey;
  $("device-card").hidden = !connected();
}
function showIntro(show) {
  $("intro").hidden = !show;
  $("intro-show").hidden = show;
  store.set(KEY.intro, show ? "shown" : "hidden");
}

// ---- data ---------------------------------------------------------------------------------------------
const state = { digests: [], runs: { digest: [], planner: [] }, plans: [], problems: [] };
const metaCache = new Map();          // folder -> meta.json (never changes once saved)
const logCache = new Map();           // folder -> model server log text

async function loadDigests() {          // public: no key needed
  try {
    const res = await fetch("digests/index.json", { cache: "no-store" });
    state.digests = res.ok ? await res.json() : [];
  } catch { state.digests = []; }
}

async function loadRuns(flow) {
  const f = FLOWS[flow];
  state.runs[flow] = (await api(`/repos/${OWNER}/${f.repo}/actions/workflows/${f.workflow}/runs?per_page=20`)).workflow_runs;
}

async function loadPlans() {
  let dirs = [];
  try { dirs = (await api(`/repos/${OWNER}/${RESULTS}/contents/enguru`)).filter((d) => d.type === "dir"); }
  catch (e) { if (e.status !== 404) throw e; }
  dirs = dirs.sort((a, b) => b.name.localeCompare(a.name)).slice(0, 40);
  await Promise.all(dirs.filter((d) => !metaCache.has(d.name)).map((d) =>
    raw(`/repos/${OWNER}/${RESULTS}/contents/enguru/${d.name}/meta.json`)
      .then((t) => metaCache.set(d.name, JSON.parse(t)))
      .catch(() => { /* unreadable for now: left out until it can be read */ })));
  state.plans = dirs.filter((d) => metaCache.has(d.name)).map((d) => ({ name: d.name, meta: metaCache.get(d.name) }))
    .sort((a, b) => String(b.meta.finished || "").localeCompare(String(a.meta.finished || "")));
}

let loading = false;
async function reload() {
  if (loading) return;
  loading = true;
  state.problems = [];
  const jobs = [loadDigests()];
  if (connected()) jobs.push(loadRuns("digest"), loadRuns("planner"), loadPlans());
  (await Promise.allSettled(jobs)).forEach((r) => { if (r.status === "rejected") state.problems.push(r.reason.message); });
  loading = false;
  render();
  schedule();
}

let timer;
function schedule() {
  clearTimeout(timer);
  const live = connected() && (running("digest").length + running("planner").length > 0);
  timer = setTimeout(() => { if (!document.hidden && $("viewer").hidden) reload(); else schedule(); },
    live ? 30000 : connected() ? 120000 : 600000);
}
const running = (flow) => state.runs[flow].filter((r) => r.status !== "completed");

// ---- render ---------------------------------------------------------------------------------------------
function render() {
  $("next-digest").textContent = nextDigest();
  $("digest-owner").hidden = !connected();
  renderWorking("digest", $("digest-working"));
  renderWorking("planner", $("planner-working"));
  renderDigests();
  renderPlans();
  renderLog();
  const live = running("planner").length;
  $("count-planner").hidden = !live;
  $("count-planner").textContent = live ? `${live} running` : "";
  const recent = Object.values(state.runs).flat().filter((r) => outcome(r) === "failed" && minutesSince(r.created_at) < 7 * 24 * 60).length;
  $("count-log").hidden = !recent;
  $("count-log").textContent = String(recent);
}

const STAGES = {
  digest: [[0, "Starting"], [3, "Getting a free GPU"], [10, "Loading the AI model"], [16, "Reading new papers"], [28, "Writing the digest"]],
  planner: [[0, "Starting"], [2, "Getting a free GPU"], [6, "Loading the AI model"], [11, "Reading the literature"], [20, "Writing the plan"]],
};

function renderWorking(flow, box) {
  box.replaceChildren(...running(flow).map((r) => {
    const waiting = ["queued", "pending", "waiting", "requested"].includes(r.status);
    const m = minutesSince(r.run_started_at || r.created_at);
    const stages = STAGES[flow];
    const at = waiting ? -1 : stages.filter(([t]) => m >= t).length - 1;
    const pct = waiting ? 2 : Math.min(95, Math.round((m / (FLOWS[flow].minutes + 2)) * 100));
    const late = m > FLOWS[flow].minutes * 1.8;
    return el("section", { class: "card working" },
      el("div", { class: "card-head" },
        el("h3", { textContent: waiting ? "Waiting for the previous one to finish…"
          : flow === "digest" ? "Preparing the digest…" : "Working on your research plan…" }),
        el("span", { class: "tag warn", textContent: `${Math.round(m)} min` })),
      el("div", { class: "bar" }, el("i", { style: `width:${pct}%` })),
      el("div", { class: "stages" }, ...stages.map(([, label], i) =>
        el("span", { class: i < at ? "done" : i === at ? "on" : "", textContent: `${i < at ? "✓ " : i === at ? "● " : ""}${label}` }))),
      el("p", { class: "small muted", style: "margin-top:8px",
        textContent: late ? "Taking longer than usual, probably waiting for an earlier run to free the cloud computer. You can close this page; an email will tell you when it is ready."
          : `Usually about ${FLOWS[flow].minutes} minutes. You can close this page; an email will tell you when it is ready.` }));
  }));
}

function digestTitle(d) { return d.subject || `Reader's Digest · ${longDate(dayOf(d.name))}`; }

function renderDigests() {
  const all = state.digests;
  const latest = all.find((d) => !d.smoke) || all[0];
  const rest = all.filter((d) => d !== latest);
  $("digest-latest").replaceChildren(latest ? el("section", { class: "card digest-latest" },
    el("div", { class: "card-head" },
      el("span", { class: "tag", textContent: latest.smoke ? "Latest · test run" : "Latest digest" }),
      el("span", { class: "small muted", textContent: latest.finished ? ago(latest.finished) : "" })),
    el("h3", { textContent: digestTitle(latest) }),
    el("p", { class: "small muted", style: "margin-top:4px", textContent: longDate(dayOf(latest.name)) }),
    el("div", { class: "buttons", style: "margin-top:14px" },
      el("a", { class: "btn primary", href: latest.url, target: "_blank", rel: "noopener", textContent: "Read the digest" }))) : "");
  $("digest-list").replaceChildren(...rest.map((d) => el("li", {},
    el("a", { class: "item", href: d.url, target: "_blank", rel: "noopener" },
      el("span", { class: "grow" }, el("b", { textContent: digestTitle(d) }),
        el("span", { class: "small muted", textContent: `  ${longDate(dayOf(d.name))}` })),
      d.smoke ? el("span", { class: "tag", textContent: "test" }) : null))));
  $("digest-msg").textContent = all.length ? (rest.length ? "" : "Earlier digests will appear here.")
    : "The first digest appears here after the next 9:00 AM run.";
}

function renderPlans() {
  if (!connected()) { $("plan-list").replaceChildren(); $("plan-msg").textContent = ""; return; }
  const done = state.plans.filter((p) => (p.meta.status || "done") === "done");
  $("plan-list").replaceChildren(...done.map(planCard));
  $("plan-msg").textContent = done.length || running("planner").length ? "" : "Your plans will appear here. Ask your first question above.";
}

function planCard(p) {
  const m = p.meta;
  const h = m.highlights || {};
  const metric = h.top_metric && h.top_metric.metric ? `${h.top_metric.metric} median ${h.top_metric.median}` : "—";
  const strip = [
    ["1 Literature", h.papers_read ? `${h.papers_read} papers read${h.themes ? ` · ${h.themes} themes` : ""}` : "—"],
    ["2 Data", h.datasets ? `${h.datasets} datasets${h.public_datasets ? ` · ${h.public_datasets} public` : ""}` : "—"],
    ["3 Results so far", metric],
    ["4 Gaps", h.gaps ? `${h.gaps} open problems` : "—"],
    ["5 Hypothesis", h.score ? `score ${h.score}/20` : "—"],
  ];
  return el("article", { class: "plan" },
    el("div", { class: "meta" }, el("span", { textContent: m.finished ? ago(m.finished) : longDate(dayOf(p.name)) }),
      m.quick ? el("span", { class: "tag", textContent: "quick trial" }) : null,
      m.minutes ? el("span", { textContent: `· ${Math.round(m.minutes)} min on Kaggle` }) : null),
    el("h3", { textContent: m.question || m.topic || p.name }),
    el("div", { class: "steps5" }, ...strip.map(([t, v]) => el("div", { class: "step" }, el("b", { textContent: t }), el("span", { textContent: v })))),
    h.hypothesis ? el("div", { class: "hyp" },
      el("div", { class: "label" }, el("span", { class: "dot", textContent: "5" }), el("span", { textContent: "Hypothesis" })),
      el("p", { textContent: h.hypothesis })) : null,
    el("div", { class: "buttons" },
      el("button", { class: "primary", textContent: "Read the full plan", on: { click: () => openPlan(p) } }),
      el("button", { textContent: "Ask a follow-up", on: { click: () => followUp(m) } })));
}

function followUp(m) {
  $("q").value = "";
  $("q").placeholder = `A narrower question building on: “${(m.question || "").slice(0, 160)}”`;
  $("q").focus();
  $("q").scrollIntoView({ behavior: "smooth", block: "center" });
}

// The Log is rebuilt only when something changed, so an opened log panel stays open.
let logSignature = "";
function renderLog() {
  if (!connected()) return;
  const entries = [];
  for (const [flow, runs] of Object.entries(state.runs)) for (const r of runs) entries.push({ flow, r });
  entries.sort((a, b) => new Date(b.r.created_at) - new Date(a.r.created_at));
  const top = entries.slice(0, 40);
  const failedPlans = state.plans.filter((p) => p.meta.status === "failed");
  const signature = JSON.stringify([top.map(({ r }) => [r.id, r.status, r.conclusion]), failedPlans.map((p) => p.name), state.problems]);
  $("log-msg").textContent = state.problems.length ? state.problems.join(" · ") : top.length ? "" : "No runs yet.";
  $("log-msg").style.color = state.problems.length ? "var(--bad)" : "";
  if (signature === logSignature) return;
  logSignature = signature;
  $("log").replaceChildren(...top.map(({ flow, r }) => {
    const o = outcome(r);
    const tag = { running: ["warn", "running"], done: ["good", "done"], failed: ["bad", "failed"] }[o] || ["", o];
    const end = r.status === "completed" ? new Date(r.updated_at) : new Date();
    const mins = Math.round((end - new Date(r.run_started_at || r.created_at)) / 60000);
    const what = flow === "digest" ? `Daily digest${r.event === "schedule" ? " (scheduled)" : ""}` : "Research plan";
    const plan = o === "failed" && flow === "planner" ? matchFailure(r, failedPlans) : null;
    const why = o === "failed" ? (plan ? plan.meta.error || "The run did not finish." : "It stopped before finishing; the technical log on GitHub shows the step that failed.")
      : o === "cancelled" ? "Cancelled (for example replaced by a newer request); start it again if you still need it." : null;
    return el("div", { class: "entry" },
      el("div", { class: "row" },
        el("span", {}, el("b", { textContent: what }), el("span", { class: "small muted", textContent: `  ${ago(r.created_at)} · ${mins} min` })),
        el("span", { class: "buttons" }, el("span", { class: `tag ${tag[0]}`, textContent: tag[1] }),
          el("a", { class: "small", href: r.html_url, target: "_blank", rel: "noopener", textContent: "technical log" }))),
      why ? el("p", { class: o === "failed" ? "why" : "small muted", style: "margin-top:6px", textContent: why }) : null,
      plan ? serverLog(plan) : null);
  }));
}

// A failed plan's saved entry: by the Actions run id it recorded; older entries by time.
function matchFailure(run, failedPlans) {
  const byId = failedPlans.find((p) => String(p.meta.run_id || "") === String(run.id));
  if (byId) return byId;
  const t0 = new Date(run.run_started_at || run.created_at).getTime();
  const t1 = new Date(run.updated_at).getTime();
  return failedPlans.find((p) => !p.meta.run_id && (() => { const t = new Date(p.meta.finished || 0).getTime(); return t >= t0 && t <= t1; })()) || null;
}

function serverLog(p) {
  const pre = el("pre", { textContent: "Loading…" });
  const box = el("details", {}, el("summary", { textContent: "Model server log" }), pre);
  box.addEventListener("toggle", () => {          // fetched only when opened, and only once
    if (!box.open) return;
    if (logCache.has(p.name)) { pre.textContent = logCache.get(p.name); return; }
    raw(`/repos/${OWNER}/${RESULTS}/contents/enguru/${p.name}/vllm.log.txt`)
      .then((t) => t.slice(-5000) || "(empty)", () => "(no log saved)")
      .then((t) => { logCache.set(p.name, t); pre.textContent = t; });
  });
  return box;
}

// ---- reading a plan -----------------------------------------------------------------------------------
let viewing = "";
async function openPlan(p) {
  const base = `/repos/${OWNER}/${RESULTS}/contents/enguru/${p.name}`;
  $("viewer-title").textContent = p.meta.question || p.name;
  $("viewer-download").hidden = true;
  $("viewer").hidden = false;
  document.body.classList.add("noscroll");
  viewing = "<p style='font:15px system-ui,sans-serif;padding:28px;color:#888'>Opening…</p>";
  RR.draw($("viewer-body"), viewing);
  $("viewer-body").scrollTop = 0;
  try {
    viewing = await raw(`${base}/summary.html`);
    RR.draw($("viewer-body"), viewing);
    const zip = (await api(base)).find((f) => f.name.endsWith(".zip"));
    if (zip) {
      const btn = $("viewer-download");
      btn.hidden = false;
      btn.title = "The run folder (.zip), to continue on a laptop with the agent team";
      btn.onclick = () => busy(btn, async () => download(await raw(`${base}/${zip.name}`, "blob"), zip.name));
    }
    $("viewer-save").onclick = () => download(new Blob([viewing], { type: "text/html" }), `${p.name}.html`);
  } catch (e) { toast(e.message, true); closeViewer(); }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function closeViewer() {
  $("viewer").hidden = true;
  document.body.classList.remove("noscroll");
  viewing = "";
  RR.clear($("viewer-body"));
}

// ---- starting runs ------------------------------------------------------------------------------------
const DIGEST = {
  full: { inputs: { smoke_test: "false", resend_last: "false" }, ask: "Get today's digest now?\n\nIt takes about 35 minutes on a free cloud GPU.", done: "Started. The digest will appear here in about 35 minutes." },
  resend: { inputs: { smoke_test: "true", resend_last: "true" }, ask: null, done: "Sending the last digest to your email again (about 2 minutes)." },
  smoke: { inputs: { smoke_test: "true", resend_last: "false" }, ask: "Run a quick test with 1 paper?\n\nIt checks everything works (about 15 minutes).", done: "Quick test started." },
};

function startDigest(ev) {
  const kind = DIGEST[ev.currentTarget.dataset.scribe];
  if (kind.ask && !confirm(kind.ask)) return;
  busy(ev.currentTarget, async () => { await start("digest", kind.inputs); toast(kind.done); setTimeout(reload, 5000); });
}

const DRAFT = ["q", "ctx", "base", "years", "seeds"];
const saveDraft = () => store.set(KEY.draft, JSON.stringify(Object.fromEntries(DRAFT.map((f) => [f, $(f).value]))));
function loadDraft() {
  try {
    const d = JSON.parse(store.get(KEY.draft) || "{}");
    DRAFT.forEach((f) => { if (typeof d[f] === "string" && d[f]) $(f).value = d[f]; });
  } catch { /* no draft */ }
}
function clearDraft() {
  store.del(KEY.draft);
  ["q", "ctx", "base", "seeds"].forEach((f) => { $(f).value = ""; });
  $("years").value = "10";
  $("quick").checked = false;
}

function startPlan(ev) {
  ev.preventDefault();
  const question = $("q").value.trim();
  if (question.length < 10 || question.length > 2000) { toast("Please write your question in one or a few sentences (10–2000 characters).", true); return; }
  // GitHub keeps only one waiting run: a third request would silently replace the waiting one.
  if (running("planner").some((r) => r.status !== "in_progress")) {
    toast("One plan is already waiting to start. Please start this one when the waiting plan has begun.", true);
    return;
  }
  if (running("planner").length && !confirm("A plan is being made right now. Yours will start when it finishes. Continue?")) return;
  const quick = $("quick").checked;
  const button = ev.submitter || $("plan-form").querySelector("button[type=submit]");
  busy(button, async () => {
    await start("planner", { question, context: $("ctx").value.trim(), baseline: $("base").value.trim(),
      years: String(Math.min(50, Math.max(1, parseInt($("years").value, 10) || 10))),
      seed_papers: $("seeds").value.trim(), quick: String(quick) });
    clearDraft();
    toast(`Started. You'll get an email with a link and a code in about ${quick ? 12 : 25} minutes; the plan also appears below.`);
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
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) {
    $("setup-msg").textContent = "That does not look like a GitHub token. It starts with github_pat_.";
    return;
  }
  store.set(KEY.token, token);
  $("setup-msg").textContent = "Checking…";
  try {
    for (const f of Object.values(FLOWS)) await api(`/repos/${OWNER}/${f.repo}/actions/workflows/${f.workflow}`);
    await api(`/repos/${OWNER}/${RESULTS}/contents/`);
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
  if (!confirm("Remove your GitHub key (and any unsent question) from this browser? You can connect again any time.")) return;
  store.del(KEY.token);
  clearDraft();
  clearTimeout(timer);
  state.runs = { digest: [], planner: [] };
  state.plans = [];
  metaCache.clear();
  logCache.clear();
  logSignature = "";
  $("log").replaceChildren();
  showPanel(panel);
  reload();
}

document.addEventListener("DOMContentLoaded", () => {
  RR.wireTheme();
  RR.onTheme((dark) => { if (viewing && !$("viewer").hidden) RR.draw($("viewer-body"), viewing, dark); });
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
  $("viewer-close").addEventListener("click", closeViewer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("viewer").hidden) closeViewer(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reload(); });
  $("forget").addEventListener("click", forget);
  showIntro(store.get(KEY.intro) !== "hidden");
  const hash = location.hash.slice(1);
  showPanel(hash === "results" ? "planner" : hash || store.get(KEY.panel) || "digest");
  render();
  reload();
});
