// Research Runner: two tabs.
//   Daily Digest     - Scribe: start a run; read saved digests (research-results/scribe/)
//   Research Planner - EnGuru-lite: write a question, start a private run; read saved plans (research-results/enguru/)
// The token lives only in this browser's localStorage and is sent only to api.github.com.
// Text from GitHub goes into this page as text; a saved result page is rendered in an isolated shadow DOM
// with its scripts, frames, forms and event handlers removed (and this page's CSP blocks scripts anyway).
"use strict";

const OWNER = "anandulle";
const SCRIBE = { repo: "scribe", workflow: "daily-digest.yml" };
const PLANNER = { repo: "research-results", workflow: "research-planner.yml" };
const RESULTS = "research-results";
const KEY_TOKEN = "rr.token";
const KEY_DRAFT = "rr.draft";
const KEY_PANEL = "rr.panel";
const $ = (id) => document.getElementById(id);

// ---- GitHub API -----------------------------------------------------------------------------------------
function headers(accept = "application/vnd.github+json") {
  return { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${localStorage.getItem(KEY_TOKEN)}` };
}

async function api(path, options = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: { ...headers(), ...(options.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* no body */ }
    throw Object.assign(new Error(explain(res.status, detail)), { status: res.status });
  }
  return res.status === 204 ? null : res.json();
}

async function raw(path, as = "text") {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: headers("application/vnd.github.raw"), cache: "no-store", referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw Object.assign(new Error(explain(res.status, "")), { status: res.status });
  return as === "blob" ? res.blob() : res.text();
}

function explain(status, detail) {
  if (status === 401) return "GitHub did not accept the token (expired or revoked). Forget it and connect a new one.";
  if (status === 403) return "The token lacks a permission: Actions: Read and write, and Contents: Read-only.";
  if (status === 404) return "Not found: check that the token includes scribe and research-results.";
  if (status === 422) return `GitHub refused the request: ${detail}`;
  return `GitHub answered ${status}${detail ? `: ${detail}` : ""}`;
}

function dispatch(target, inputs) {
  return api(`/repos/${OWNER}/${target.repo}/actions/workflows/${target.workflow}/dispatches`,
    { method: "POST", body: JSON.stringify({ ref: "main", inputs }) });
}

// ---- small UI helpers -----------------------------------------------------------------------------------
let toastTimer;
function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("bad", bad);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 6000);
}

async function withBusy(button, work) {
  button.disabled = true;
  try { await work(); } finally { button.disabled = false; }
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function dayOf(name) {
  const m = name.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// ---- tabs ---------------------------------------------------------------------------------------------------
let panel = "digest";
function showPanel(name) {
  panel = name;
  localStorage.setItem(KEY_PANEL, name);
  document.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.panel === name)));
  $("panel-digest").hidden = name !== "digest";
  $("panel-planner").hidden = name !== "planner";
  reload();
}

function reload() {
  if (panel === "digest") { loadSaved("scribe"); loadRuns(SCRIBE, "scribe"); }
  else { loadSaved("enguru"); loadRuns(PLANNER, "planner"); }
}

// ---- Daily Digest actions -----------------------------------------------------------------------------------
const SCRIBE_RUNS = {
  full: { inputs: { smoke_test: "false", resend_last: "false" }, ask: "Run today's digest now (all topics)?\n\nIt uses Kaggle GPU time; the email and the saved digest follow in about 30–40 min.", done: "Started: today's digest. It appears under Saved digests in about 30–40 min." },
  smoke: { inputs: { smoke_test: "true", resend_last: "false" }, ask: "Start a smoke test (1 paper)?\n\nIt uses some Kaggle GPU time.", done: "Started: smoke test." },
  resend: { inputs: { smoke_test: "true", resend_last: "true" }, ask: null, done: "Re-sending the last digest email (no GPU)." },
};

async function runScribe(event) {
  const kind = SCRIBE_RUNS[event.currentTarget.dataset.scribe];
  if (kind.ask && !confirm(kind.ask)) return;
  await withBusy(event.currentTarget, async () => {
    try { await dispatch(SCRIBE, kind.inputs); toast(kind.done); setTimeout(reload, 4000); }
    catch (e) { toast(e.message, true); }
  });
}

// ---- Research Planner actions -------------------------------------------------------------------------------
const DRAFT_FIELDS = ["q", "ctx", "base", "years", "seeds"];

function saveDraft() {
  localStorage.setItem(KEY_DRAFT, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map((f) => [f, $(f).value]))));
}

function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY_DRAFT) || "{}");
    DRAFT_FIELDS.forEach((f) => { if (typeof d[f] === "string" && d[f]) $(f).value = d[f]; });
  } catch { /* no draft */ }
}

async function runPlan(event) {
  event.preventDefault();
  const question = $("q").value.trim();
  if (question.length < 10 || question.length > 2000) { toast("Write the question in 10–2000 characters.", true); return; }
  const quick = $("quick").checked;
  if (!confirm(`Start a research plan${quick ? " (quick trial)" : ""} for:\n\n"${question.slice(0, 300)}"\n\nIt uses Kaggle GPU time (15–25 min).`)) return;
  const years = Math.min(50, Math.max(1, parseInt($("years").value, 10) || 10));
  await withBusy(event.submitter || event.target.querySelector("button[type=submit]"), async () => {
    try {
      await dispatch(PLANNER, { question, context: $("ctx").value.trim(), baseline: $("base").value.trim(),
                                years: String(years), seed_papers: $("seeds").value.trim(), quick: String(quick) });
      toast("Started. The plan appears under Saved plans in 15–25 min; an email says when.");
      setTimeout(reload, 4000);
    } catch (e) { toast(e.message, true); }
  });
}

// ---- saved results (private repo research-results) ----------------------------------------------------------
const MAIN_FILE = { enguru: "summary.html", scribe: "email.html" };

async function loadSaved(kind) {
  const list = $(`list-${kind}`);
  const msg = $(`msg-${kind}`);
  msg.classList.remove("bad");
  msg.textContent = "Loading…";
  let dirs;
  try {
    dirs = (await api(`/repos/${OWNER}/${RESULTS}/contents/${kind}`)).filter((d) => d.type === "dir");
  } catch (e) {
    list.replaceChildren();
    if (e.status === 404) {
      try { await api(`/repos/${OWNER}/${RESULTS}`); msg.textContent = "Nothing saved yet."; }
      catch {
        msg.classList.add("bad");
        msg.textContent = "Your token cannot read research-results: edit the token, add that repository and Contents: Read-only.";
      }
    } else { msg.classList.add("bad"); msg.textContent = e.message; }
    return;
  }
  dirs.sort((a, b) => b.name.replace(/\D/g, "").localeCompare(a.name.replace(/\D/g, "")) || b.name.localeCompare(a.name));
  const shown = dirs.slice(0, 25);
  const metas = await Promise.all(shown.map((d) =>
    raw(`/repos/${OWNER}/${RESULTS}/contents/${kind}/${d.name}/meta.json`).then(JSON.parse).catch(() => ({}))));
  list.replaceChildren(...shown.map((d, i) => savedItem(kind, d.name, metas[i])));
  msg.textContent = dirs.length ? `${dirs.length} saved · tap one to read it` : "Nothing saved yet.";
}

function titleOf(kind, name, meta) {
  if (kind === "scribe") return meta.subject || `Reader's Digest · ${dayOf(name)}`;
  return meta.question || meta.topic || name;
}

function savedItem(kind, name, meta) {
  const ok = (meta.status || "done") === "done";
  const extra = kind === "enguru" ? (meta.quick ? " · quick trial" : "") : (meta.smoke ? " · smoke test" : "");
  const when = meta.finished ? ago(meta.finished) : dayOf(name);
  const left = el("span", { className: "what" },
    el("b", { textContent: titleOf(kind, name, meta) }),
    el("span", { className: "muted", textContent: ` ${when}${extra}${meta.minutes ? ` · ${Math.round(meta.minutes)} min` : ""}` }));
  const badge = el("span", { className: `badge ${ok ? "ok" : "bad"}`, textContent: ok ? "✓ ready" : "✗ failed" });
  const a = el("a", { href: "#" }, left, badge);
  a.addEventListener("click", (ev) => { ev.preventDefault(); openSaved(kind, name, meta); });
  return el("li", {}, a);
}

// Render a saved page (our own pipelines' HTML) in an isolated shadow root, exactly as designed:
// its <style> rules apply only inside (":root"/"html" become ":host"); nothing executable survives.
function renderSaved(host, html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,iframe,frame,object,embed,meta,link,base,form,noscript").forEach((n) => n.remove());
  for (const node of doc.querySelectorAll("*")) {
    for (const attr of [...node.attributes]) {
      if (/^on/i.test(attr.name) || /^\s*(javascript|vbscript|data):/i.test(attr.value) && attr.name !== "src") node.removeAttribute(attr.name);
    }
    if (node.tagName === "A" && !(node.getAttribute("href") || "").startsWith("#")) {
      node.target = "_blank";
      node.rel = "noopener noreferrer";
    }
  }
  const styles = [...doc.querySelectorAll("style")].map((s) => {
    s.remove();
    return el("style", { textContent: s.textContent.replace(/:root\b/g, ":host").replace(/(^|[{},\s])html(?=[\s{,.:#[])/g, "$1:host") });
  });
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  root.replaceChildren(...styles, document.importNode(doc.body, true));
  if (!host.dataset.wired) {
    host.dataset.wired = "1";
    root.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      const target = root.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  host.scrollTop = 0;
}

async function openSaved(kind, name, meta) {
  const base = `/repos/${OWNER}/${RESULTS}/contents/${kind}/${name}`;
  const ok = (meta.status || "done") === "done";
  $("viewer-title").textContent = kind === "scribe" ? (meta.subject || "Reader's Digest") : (meta.topic || name);
  $("viewer-sub").textContent = dayOf(name);
  $("viewer-download").hidden = true;
  $("viewer").hidden = false;
  document.body.classList.add("noscroll");
  const host = $("viewer-body");
  renderSaved(host, "<p style='font-family:system-ui,sans-serif;padding:24px'>Loading…</p>");
  try {
    if (ok) {
      renderSaved(host, await raw(`${base}/${MAIN_FILE[kind]}`));
    } else {
      const log = await raw(`${base}/vllm.log.txt`).catch(() => "");
      const pre = el("pre", { className: "viewer-text",
        textContent: `This run did not finish.\n\n${meta.error || ""}${log ? `\n\n--- end of the model server's log ---\n${log.slice(-6000)}` : ""}` });
      (host.shadowRoot || host.attachShadow({ mode: "open" })).replaceChildren(
        el("style", { textContent: ".viewer-text{white-space:pre-wrap;font:13px/1.5 ui-monospace,Consolas,monospace;padding:20px;margin:0}" }), pre);
    }
    const zip = (await api(base)).find((f) => f.name.endsWith(".zip"));
    if (zip) {
      const btn = $("viewer-download");
      btn.hidden = false;
      btn.textContent = kind === "enguru" ? "Download run folder" : "Download (.zip)";
      btn.onclick = () => withBusy(btn, async () => {
        const url = URL.createObjectURL(await raw(`${base}/${zip.name}`, "blob"));
        el("a", { href: url, download: zip.name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    }
  } catch (e) { toast(e.message, true); }
}

function closeViewer() {
  $("viewer").hidden = true;
  document.body.classList.remove("noscroll");
  const root = $("viewer-body").shadowRoot;
  if (root) root.replaceChildren();
}

// ---- recent runs ----------------------------------------------------------------------------------------
const STATE = {
  success: ["ok", "✓ done"], failure: ["bad", "✗ failed"], cancelled: ["muted", "– cancelled"],
  in_progress: ["live", "● running"], queued: ["live", "● queued"], waiting: ["live", "● waiting"],
  pending: ["live", "● pending"], requested: ["live", "● requested"], timed_out: ["bad", "✗ timed out"],
};

async function loadRuns(target, key) {
  const msg = $(`runs-msg-${key}`);
  try {
    const data = await api(`/repos/${OWNER}/${target.repo}/actions/workflows/${target.workflow}/runs?per_page=6`);
    $(`runs-${key}`).replaceChildren(...data.workflow_runs.map((r) => {
      const [cls, text] = STATE[r.conclusion || r.status] || ["muted", r.conclusion || r.status];
      const end = r.status === "completed" ? new Date(r.updated_at) : new Date();
      const mins = Math.max(0, Math.round((end - new Date(r.run_started_at || r.created_at)) / 60000));
      const what = r.event === "schedule" ? "Scheduled (09:00 IST)" : "Started by you";
      const a = el("a", { href: r.html_url, target: "_blank", rel: "noopener" },
        el("span", { className: "what" }, el("b", { textContent: what })),
        el("span", { className: "when" }, el("span", { className: `badge ${cls}`, textContent: text }),
          el("span", { className: "muted", textContent: `${ago(r.created_at)} · ${mins} min` })));
      return el("li", {}, a);
    }));
    msg.classList.remove("bad");
    msg.textContent = data.workflow_runs.length ? "Tap a run to open its log on GitHub." : "No runs yet.";
  } catch (e) { msg.classList.add("bad"); msg.textContent = e.message; }
}

// ---- setup ----------------------------------------------------------------------------------------------
async function connect(event) {
  event.preventDefault();
  const token = $("token").value.trim();
  if (!/^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) {
    $("setup-msg").textContent = "That does not look like a GitHub token (it starts with github_pat_).";
    return;
  }
  localStorage.setItem(KEY_TOKEN, token);
  $("setup-msg").textContent = "Checking…";
  try {
    for (const t of [SCRIBE, PLANNER]) await api(`/repos/${OWNER}/${t.repo}/actions/workflows/${t.workflow}`);
    $("token").value = "";
    show();
  } catch (e) {
    localStorage.removeItem(KEY_TOKEN);
    $("setup-msg").textContent = e.message;
  }
}

let timer;
function show() {
  const connected = Boolean(localStorage.getItem(KEY_TOKEN));
  $("setup").hidden = connected;
  $("app").hidden = !connected;
  $("forget").hidden = !connected;
  clearInterval(timer);
  if (connected) {
    const wanted = (location.hash.slice(1) || localStorage.getItem(KEY_PANEL) || "digest");
    showPanel(wanted === "planner" ? "planner" : "digest");
    timer = setInterval(() => { if (!document.hidden && $("viewer").hidden) reload(); }, 60000);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $("token-form").addEventListener("submit", connect);
  $("plan-form").addEventListener("submit", runPlan);
  DRAFT_FIELDS.forEach((f) => $(f).addEventListener("input", saveDraft));
  loadDraft();
  document.querySelectorAll("[data-scribe]").forEach((b) => b.addEventListener("click", runScribe));
  document.querySelectorAll("[data-panel]").forEach((b) => b.addEventListener("click", () => showPanel(b.dataset.panel)));
  document.querySelectorAll("[data-reload]").forEach((b) => b.addEventListener("click", reload));
  $("viewer-close").addEventListener("click", closeViewer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("viewer").hidden) closeViewer(); });
  $("forget").addEventListener("click", () => {
    if (confirm("Remove the GitHub token from this browser?")) { localStorage.removeItem(KEY_TOKEN); show(); }
  });
  show();
});
