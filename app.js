// Research Runner
//   Daily Digest     Scribe's Reader's Digest: runs by itself Mon-Fri 09:00 IST; saved digests to read.
//   Research Planner EnGuru-lite: write a question, run it privately, read the plan (its own page, unchanged).
//   Activity         every run, including failures and why.
// The GitHub token lives only in this browser (localStorage) and is sent only to api.github.com.
// Everything from GitHub enters the page as text; a saved result page is drawn in an isolated shadow DOM
// with scripts, frames, forms and event handlers removed (and the page's CSP blocks scripts anyway).
"use strict";

const OWNER = "anandulle";
const RESULTS = "research-results";
const FLOWS = {
  digest: { repo: "scribe", workflow: "daily-digest.yml", minutes: 35 },
  planner: { repo: "research-results", workflow: "research-planner.yml", minutes: 22 },
};
const KEY = { token: "rr.token", draft: "rr.draft", panel: "rr.panel", intro: "rr.intro", theme: "rr.theme" };
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

// ---- GitHub API ------------------------------------------------------------------------------------------
function headers(accept = "application/vnd.github+json") {
  return { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${store.get(KEY.token)}` };
}

function explain(status, detail) {
  if (status === 401) return "GitHub did not accept your key (it may have expired). Remove it in Activity and connect a new one.";
  if (status === 403) return "Your key is missing a permission: it needs Actions: Read and write, and Contents: Read-only.";
  if (status === 404) return "Not found. Check that your key includes the scribe and research-results repositories.";
  if (status === 422) return `GitHub refused the request: ${detail}`;
  return `GitHub answered ${status}${detail ? `: ${detail}` : ""}`;
}

async function call(path, { accept, method = "GET", body } = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    method, cache: "no-store", referrerPolicy: "no-referrer",
    headers: { ...headers(accept), ...(body ? { "Content-Type": "application/json" } : {}) },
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

// ---- small helpers ---------------------------------------------------------------------------------------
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
const longDate = (d) => d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
function dayFromName(name) {
  const m = name.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`) : null;
}

// Next 09:00 IST on a weekday (IST = UTC+5:30, no daylight saving).
function nextDigest() {
  const ist = new Date(Date.now() + 330 * 60000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  if (ist.getUTCHours() >= 9) d.setUTCDate(d.getUTCDate() + 1);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  const today = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const days = Math.round((d - today) / 86400000);
  const label = days === 0 ? "today" : days === 1 ? "tomorrow" : d.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" });
  return `Next digest: ${label}, 9:00 AM IST`;
}

// ---- theme: system → light → dark ----------------------------------------------------------------------
const ICONS = {
  system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
};
const themeChoice = () => store.get(KEY.theme) || "system";
const darkNow = () => (themeChoice() === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : themeChoice() === "dark");
function applyTheme() {
  const t = themeChoice();
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const btn = $("theme");
  btn.innerHTML = ICONS[t];                                   // our own constant SVG, not data from outside
  btn.title = `Theme: ${t === "system" ? "same as this device" : t} (tap to change)`;
  if (!$("viewer").hidden && viewing) drawSaved($("viewer-body"), viewing);
}

// ---- tabs and the intro ---------------------------------------------------------------------------------
let panel = "digest";
function showPanel(name) {
  panel = ["digest", "planner", "log"].includes(name) ? name : "digest";
  store.set(KEY.panel, panel);
  document.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.panel === panel)));
  for (const p of ["digest", "planner", "log"]) $(`panel-${p}`).hidden = p !== panel;
}
function showIntro(show) {
  $("intro").hidden = !show;
  $("intro-show").hidden = show;
  store.set(KEY.intro, show ? "shown" : "hidden");
}

// ---- data: runs and saved results ------------------------------------------------------------------------
const state = { runs: { digest: [], planner: [] }, saved: { scribe: [], enguru: [] }, problems: [] };

async function loadRuns(flow) {
  const f = FLOWS[flow];
  const data = await api(`/repos/${OWNER}/${f.repo}/actions/workflows/${f.workflow}/runs?per_page=20`);
  return data.workflow_runs;
}

async function loadSaved(kind) {
  let dirs;
  try { dirs = (await api(`/repos/${OWNER}/${RESULTS}/contents/${kind}`)).filter((d) => d.type === "dir"); }
  catch (e) { if (e.status === 404) return []; throw e; }
  dirs.sort((a, b) => b.name.replace(/\D/g, "").localeCompare(a.name.replace(/\D/g, "")) || b.name.localeCompare(a.name));
  const top = dirs.slice(0, 30);
  const metas = await Promise.all(top.map((d) =>
    raw(`/repos/${OWNER}/${RESULTS}/contents/${kind}/${d.name}/meta.json`).then(JSON.parse).catch(() => ({}))));
  return top.map((d, i) => ({ kind, name: d.name, meta: metas[i], ok: (metas[i].status || "done") === "done" }));
}

let loading = false;
async function reload() {
  if (loading) return;
  loading = true;
  state.problems = [];
  const jobs = [
    loadRuns("digest").then((r) => { state.runs.digest = r; }),
    loadRuns("planner").then((r) => { state.runs.planner = r; }),
    loadSaved("scribe").then((s) => { state.saved.scribe = s; }),
    loadSaved("enguru").then((s) => { state.saved.enguru = s; }),
  ];
  (await Promise.allSettled(jobs)).forEach((r) => { if (r.status === "rejected") state.problems.push(r.reason.message); });
  loading = false;
  render();
  schedule();
}

let timer;
function schedule() {
  clearTimeout(timer);
  const live = running("digest").length + running("planner").length > 0;
  timer = setTimeout(() => { if (!document.hidden && $("viewer").hidden) reload(); else schedule(); }, live ? 30000 : 120000);
}

const running = (flow) => state.runs[flow].filter((r) => r.status !== "completed");

// ---- render -------------------------------------------------------------------------------------------
function render() {
  $("next-digest").textContent = nextDigest();
  renderWorking("digest", $("digest-working"));
  renderWorking("planner", $("planner-working"));
  renderDigests();
  renderPlans();
  renderLog();
  const live = running("planner").length;
  $("count-planner").hidden = !live;
  $("count-planner").textContent = live ? `${live} running` : "";
  const recentFailures = failures().filter((f) => minutesSince(f.when) < 7 * 24 * 60).length;
  $("count-log").hidden = !recentFailures;
  $("count-log").textContent = String(recentFailures);
}

const STAGES = {
  digest: [[0, "Starting"], [3, "Getting a free GPU"], [10, "Loading the AI model"], [16, "Reading new papers"], [28, "Sending the digest"]],
  planner: [[0, "Starting"], [2, "Getting a free GPU"], [6, "Loading the AI model"], [11, "Reading the literature"], [19, "Writing the plan"]],
};

function renderWorking(flow, box) {
  box.replaceChildren(...running(flow).map((r) => {
    const m = minutesSince(r.run_started_at || r.created_at);
    const stages = STAGES[flow];
    const at = stages.filter(([t]) => m >= t).length - 1;
    const pct = Math.min(95, Math.round((m / (FLOWS[flow].minutes + 2)) * 100));
    const late = m > FLOWS[flow].minutes * 1.8;
    return el("section", { class: "card working" },
      el("div", { class: "card-head" },
        el("h3", { textContent: flow === "digest" ? "Preparing your digest…" : "Working on your research plan…" }),
        el("span", { class: "tag warn", textContent: `${Math.round(m)} min` })),
      el("div", { class: "bar" }, el("i", { style: `width:${pct}%` })),
      el("div", { class: "stages" }, ...stages.map(([, label], i) =>
        el("span", { class: i < at ? "done" : i === at ? "on" : "", textContent: `${i < at ? "✓ " : i === at ? "● " : ""}${label}` }))),
      el("p", { class: "small muted", style: "margin-top:8px",
        textContent: late ? "Taking longer than usual: it may be waiting for an earlier run to finish. You can close this page; an email will tell you when it is ready."
          : `Usually about ${FLOWS[flow].minutes} minutes. You can close this page; an email will tell you when it is ready.` }));
  }));
}

function renderDigests() {
  const done = state.saved.scribe.filter((s) => s.ok);
  const [latest, ...rest] = done;
  $("digest-latest").replaceChildren(latest ? el("section", { class: "card digest-latest" },
    el("div", { class: "card-head" },
      el("span", { class: "tag", textContent: latest.meta.smoke ? "Latest · test run" : "Latest digest" }),
      el("span", { class: "small muted", textContent: latest.meta.finished ? ago(latest.meta.finished) : "" })),
    el("h3", { textContent: latest.meta.subject || "Reader's Digest" }),
    el("p", { class: "small muted", style: "margin-top:4px", textContent: dateLabel(latest) }),
    el("div", { class: "buttons", style: "margin-top:14px" },
      el("button", { class: "primary", textContent: "Read the digest", on: { click: () => openSaved(latest) } }))) : "");
  $("digest-list").replaceChildren(...rest.map((s) => el("li", {},
    el("button", { class: "item", type: "button", on: { click: () => openSaved(s) } },
      el("span", { class: "grow" }, el("b", { textContent: s.meta.subject || "Reader's Digest" }),
        el("span", { class: "small muted", textContent: `  ${dateLabel(s)}` })),
      s.meta.smoke ? el("span", { class: "tag", textContent: "test" }) : null))));
  $("digest-msg").textContent = done.length ? (rest.length ? "" : "Older digests will appear here.")
    : state.problems.length ? "" : "Your first digest will appear here after the next 9:00 AM run, or tap “Get today's digest now”.";
}

function dateLabel(s) {
  const d = dayFromName(s.name) || (s.meta.finished && new Date(s.meta.finished));
  return d ? longDate(d) : "";
}

function renderPlans() {
  const done = state.saved.enguru.filter((s) => s.ok);
  $("plan-list").replaceChildren(...done.map(planCard));
  $("plan-msg").textContent = done.length || running("planner").length ? ""
    : "Your plans will appear here. Ask your first question above.";
}

function planCard(s) {
  const m = s.meta;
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
    el("div", { class: "meta" }, el("span", { textContent: m.finished ? ago(m.finished) : dateLabel(s) }),
      m.quick ? el("span", { class: "tag", textContent: "quick trial" }) : null,
      m.minutes ? el("span", { textContent: `· ${Math.round(m.minutes)} min on Kaggle` }) : null),
    el("h3", { textContent: m.question || m.topic || s.name }),
    el("div", { class: "steps5" }, ...strip.map(([t, v]) => el("div", { class: "step" }, el("b", { textContent: t }), el("span", { textContent: v })))),
    h.hypothesis ? el("div", { class: "hyp" },
      el("div", { class: "label" }, el("span", { class: "dot", textContent: "5" }), el("span", { textContent: "Hypothesis" })),
      el("p", { textContent: h.hypothesis })) : null,
    el("div", { class: "buttons" },
      el("button", { class: "primary", textContent: "Read the full plan", on: { click: () => openSaved(s) } }),
      el("button", { textContent: "Ask a follow-up", on: { click: () => followUp(m) } })));
}

function followUp(m) {
  $("q").value = "";
  $("q").placeholder = `A narrower question building on: “${(m.question || "").slice(0, 160)}”`;
  $("q").focus();
  $("q").scrollIntoView({ behavior: "smooth", block: "center" });
}

// Failures: runs that did not succeed, and saved plans marked failed (with their reason).
function failures() {
  const out = [];
  for (const [flow, runs] of Object.entries(state.runs)) {
    for (const r of runs) {
      if (r.status === "completed" && !["success", "skipped"].includes(r.conclusion)) {
        out.push({ flow, when: r.created_at, run: r });
      }
    }
  }
  return out;
}

function renderLog() {
  const savedFailed = state.saved.enguru.filter((s) => !s.ok);
  const entries = [];
  for (const [flow, runs] of Object.entries(state.runs)) for (const r of runs) entries.push({ flow, when: r.created_at, run: r });
  entries.sort((a, b) => new Date(b.when) - new Date(a.when));
  const nodes = entries.slice(0, 40).map(({ flow, run: r }) => {
    const ok = r.conclusion === "success";
    const live = r.status !== "completed";
    const cancelled = r.conclusion === "cancelled";
    const tag = live ? ["warn", "running"] : ok ? ["good", "done"] : cancelled ? ["", "cancelled"] : ["bad", "failed"];
    const mins = Math.round(((r.status === "completed" ? new Date(r.updated_at) : new Date()) - new Date(r.run_started_at || r.created_at)) / 60000);
    const what = flow === "digest" ? `Daily digest${r.event === "schedule" ? " (scheduled)" : ""}` : "Research plan";
    const reason = !ok && !live && !cancelled && flow === "planner" ? matchFailure(r, savedFailed) : null;
    return el("div", { class: "entry" },
      el("div", { class: "row" },
        el("span", {}, el("b", { textContent: what }), el("span", { class: "small muted", textContent: `  ${ago(r.created_at)} · ${mins} min` })),
        el("span", { class: "buttons" }, el("span", { class: `tag ${tag[0]}`, textContent: tag[1] }),
          el("a", { class: "small", href: r.html_url, target: "_blank", rel: "noopener", textContent: "technical log" }))),
      !ok && !live && !cancelled ? el("p", { class: "why", textContent: reason ? reason.meta.error || "The run did not finish."
        : "It stopped before finishing. The technical log on GitHub shows the step that failed." }) : null,
      reason ? el("details", {}, el("summary", { textContent: "Model server log" }), logBlock(reason)) : null);
  });
  $("log").replaceChildren(...nodes);
  $("log-msg").textContent = state.problems.length ? state.problems.join(" · ") : nodes.length ? "" : "No runs yet.";
  $("log-msg").style.color = state.problems.length ? "var(--bad)" : "";
}

// A failed plan's saved entry that belongs to this run (saved during it).
function matchFailure(run, savedFailed) {
  const t0 = new Date(run.created_at).getTime();
  const t1 = new Date(run.updated_at).getTime() + 5 * 60000;
  return savedFailed.find((s) => { const t = new Date(s.meta.finished || 0).getTime(); return t >= t0 && t <= t1; }) || null;
}

function logBlock(s) {
  const pre = el("pre", { textContent: "Loading…" });
  raw(`/repos/${OWNER}/${RESULTS}/contents/enguru/${s.name}/vllm.log.txt`)
    .then((t) => { pre.textContent = t.slice(-5000) || "(empty)"; })
    .catch(() => { pre.textContent = "(no log saved)"; });
  return pre;
}

// ---- reading a saved result ---------------------------------------------------------------------------
let viewing = null;
const MAIN_FILE = { enguru: "summary.html", scribe: "email.html" };

// Draw our own pipelines' saved HTML exactly as designed, isolated: its styles apply only inside the shadow root
// (":root"/"html" become ":host"; its dark-mode block follows this page's theme switch); nothing executable is kept.
function drawSaved(host, html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,iframe,frame,object,embed,meta,link,base,form,noscript").forEach((n) => n.remove());
  for (const node of doc.querySelectorAll("*")) {
    for (const a of [...node.attributes]) {
      if (/^on/i.test(a.name) || (/^\s*(javascript|vbscript):/i.test(a.value))) node.removeAttribute(a.name);
    }
    if (node.tagName === "A" && !(node.getAttribute("href") || "").startsWith("#")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  }
  const scheme = darkNow() ? "@media all" : "@media not all";
  const styles = [...doc.querySelectorAll("style")].map((s) => {
    s.remove();
    return el("style", { textContent: s.textContent
      .replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/g, scheme)
      .replace(/:root\b/g, ":host")
      .replace(/(^|[{},\s])html(?=[\s{,.:#[])/g, "$1:host") });
  });
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  root.replaceChildren(...styles, document.importNode(doc.body, true));
  if (!host.dataset.wired) {
    host.dataset.wired = "1";
    root.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      const t = root.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
      if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
}

async function openSaved(s) {
  const base = `/repos/${OWNER}/${RESULTS}/contents/${s.kind}/${s.name}`;
  $("viewer-title").textContent = s.kind === "scribe" ? (s.meta.subject || "Reader's Digest") : (s.meta.question || s.name);
  $("viewer-sub").textContent = "";
  $("viewer-download").hidden = true;
  $("viewer").hidden = false;
  document.body.classList.add("noscroll");
  viewing = "<p style='font:15px system-ui,sans-serif;padding:28px;color:#888'>Opening…</p>";
  drawSaved($("viewer-body"), viewing);
  $("viewer-body").scrollTop = 0;
  try {
    viewing = await raw(`${base}/${MAIN_FILE[s.kind]}`);
    drawSaved($("viewer-body"), viewing);
    const zip = (await api(base)).find((f) => f.name.endsWith(".zip"));
    if (zip) {
      const btn = $("viewer-download");
      btn.hidden = false;
      btn.textContent = s.kind === "enguru" ? "Download data" : "Download";
      btn.title = s.kind === "enguru" ? "The run folder (.zip), to continue on a laptop with the agent team" : "The digest folder (.zip)";
      btn.onclick = () => busy(btn, async () => {
        const url = URL.createObjectURL(await raw(`${base}/${zip.name}`, "blob"));
        el("a", { href: url, download: zip.name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    }
  } catch (e) { toast(e.message, true); closeViewer(); }
}

function closeViewer() {
  $("viewer").hidden = true;
  document.body.classList.remove("noscroll");
  viewing = null;
  const root = $("viewer-body").shadowRoot;
  if (root) root.replaceChildren();
}

// ---- starting runs ------------------------------------------------------------------------------------
const DIGEST = {
  full: { inputs: { smoke_test: "false", resend_last: "false" }, ask: "Get today's digest now?\n\nIt takes about 35 minutes on a free cloud GPU. It appears here and in your email.", done: "Started. Your digest will appear here in about 35 minutes." },
  resend: { inputs: { smoke_test: "true", resend_last: "true" }, ask: null, done: "Sending the last digest to your email again (takes about 2 minutes)." },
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

function startPlan(ev) {
  ev.preventDefault();
  const question = $("q").value.trim();
  if (question.length < 10 || question.length > 2000) { toast("Please write your question in one or a few sentences (10–2000 characters).", true); return; }
  if (running("planner").length && !confirm("A plan is already being made. Yours will start when it finishes. Continue?")) return;
  const quick = $("quick").checked;
  const button = ev.submitter || $("plan-form").querySelector("button[type=submit]");
  busy(button, async () => {
    await start("planner", { question, context: $("ctx").value.trim(), baseline: $("base").value.trim(),
      years: String(Math.min(50, Math.max(1, parseInt($("years").value, 10) || 10))),
      seed_papers: $("seeds").value.trim(), quick: String(quick) });
    toast(`Started. Your plan will appear below in about ${quick ? 12 : 22} minutes; an email will tell you.`);
    setTimeout(reload, 5000);
  });
}

const EXAMPLES = [
  { t: "AI on pathology slides", q: "In stage II colon cancer after surgery, can an AI risk score from routine H&E pathology slides identify patients at high risk of recurrence more accurately than the clinical high-risk features used to decide on chemotherapy?",
    base: "", s: "Can slides find the patients who need chemotherapy?" },
  { t: "Lifestyle and survival", q: "In people treated for early breast cancer, does regular physical activity after diagnosis improve overall survival compared with low activity, and does the benefit differ by tumour subtype (ER-positive vs triple-negative)?",
    base: "", s: "Does exercise help, and for whom?" },
  { t: "Eye scans and the heart", q: "In adults with type 2 diabetes, can deep learning on retinal photographs predict cardiovascular events better than standard clinical risk scores?",
    base: "", s: "Can a photo of the eye predict heart disease?" },
  { t: "Earlier sepsis warning", q: "In adults arriving at the emergency department with suspected infection, does adding routine blood-count markers to early warning scores detect sepsis earlier than the warning scores alone?",
    base: "", s: "Can a routine blood test flag sepsis sooner?" },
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
    show();
    toast("Connected. Welcome!");
  } catch (e) {
    store.del(KEY.token);
    $("setup-msg").textContent = e.message;
  }
}

function show() {
  const connected = Boolean(store.get(KEY.token));
  $("setup").hidden = connected;
  $("app").hidden = !connected;
  if (!connected) { showIntro(true); $("intro-hide").hidden = true; return; }
  $("intro-hide").hidden = false;
  showIntro(store.get(KEY.intro) !== "hidden");
  showPanel((location.hash.slice(1)) || store.get(KEY.panel) || "digest");
  render();
  reload();
}

document.addEventListener("DOMContentLoaded", () => {
  applyTheme();
  $("theme").addEventListener("click", () => {
    const order = ["system", "light", "dark"];
    store.set(KEY.theme, order[(order.indexOf(themeChoice()) + 1) % 3]);
    applyTheme();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  $("intro-hide").addEventListener("click", () => showIntro(false));
  $("intro-again").addEventListener("click", () => showIntro(true));
  $("token-form").addEventListener("submit", connect);
  $("plan-form").addEventListener("submit", startPlan);
  DRAFT.forEach((f) => $(f).addEventListener("input", saveDraft));
  loadDraft();
  renderExamples();
  document.querySelectorAll("[data-scribe]").forEach((b) => b.addEventListener("click", startDigest));
  document.querySelectorAll("[data-panel]").forEach((b) => b.addEventListener("click", () => { showPanel(b.dataset.panel); history.replaceState(null, "", `#${b.dataset.panel}`); }));
  document.querySelectorAll("[data-reload]").forEach((b) => b.addEventListener("click", reload));
  $("viewer-close").addEventListener("click", closeViewer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("viewer").hidden) closeViewer(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && store.get(KEY.token)) reload(); });
  $("forget").addEventListener("click", () => {
    if (confirm("Remove your GitHub key from this browser? You can connect again any time.")) { store.del(KEY.token); show(); }
  });
  show();
});
