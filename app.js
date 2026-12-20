// Research Runner: starts GitHub Actions workflows (workflow_dispatch) and lists their runs.
// The token lives only in this browser's localStorage and is sent only to api.github.com.
// Text from GitHub is always inserted with textContent, never as HTML.
"use strict";

const OWNER = "anandulle";
const PROJECTS = {
  enguru: { repo: "EnGuru-lite", label: "EnGuru-lite", workflow: "first-pass.yml" },
  scribe: { repo: "scribe", label: "Scribe", workflow: "daily-digest.yml" },
};
const KEY_TOKEN = "rr.token";
const KEY_TOPICS = "rr.topics";
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const $ = (id) => document.getElementById(id);

// ---- GitHub API -----------------------------------------------------------------------------------------
async function api(path, options = {}) {
  const token = localStorage.getItem(KEY_TOKEN);
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* no body */ }
    const err = new Error(explain(res.status, detail));
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

function explain(status, detail) {
  if (status === 401) return "GitHub did not accept the token (expired or revoked). Forget it and connect a new one.";
  if (status === 403) return "The token lacks permission: it needs Actions: Read and write on both repositories.";
  if (status === 404) return "Not found: check that the token includes both repositories.";
  if (status === 422) return `GitHub refused the request: ${detail}`;
  return `GitHub answered ${status}${detail ? `: ${detail}` : ""}`;
}

function dispatch(project, inputs) {
  const p = PROJECTS[project];
  return api(`/repos/${OWNER}/${p.repo}/actions/workflows/${p.workflow}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
  });
}

// ---- small UI helpers -----------------------------------------------------------------------------------
let toastTimer;
function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("bad", bad);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 5000);
}

function topics() {
  try { return JSON.parse(localStorage.getItem(KEY_TOPICS) || "[]").filter((t) => NAME.test(t)); }
  catch { return []; }
}

function remember(topic) {
  localStorage.setItem(KEY_TOPICS, JSON.stringify([topic, ...topics().filter((t) => t !== topic)].slice(0, 30)));
  fillTopics();
}

function fillTopics() {
  const list = $("topics");
  list.replaceChildren(...topics().map((t) => Object.assign(document.createElement("option"), { value: t })));
  if (!$("topic").value && topics()[0]) $("topic").value = topics()[0];
}

async function withBusy(button, work) {
  button.disabled = true;
  try { await work(); } finally { button.disabled = false; }
}

// ---- actions ------------------------------------------------------------------------------------------
async function runEnguru(event) {
  event.preventDefault();
  const topic = $("topic").value.trim();
  const quick = $("quick").checked;
  if (!NAME.test(topic)) { toast("Topic names use letters, digits, '-', '_' and '.' only.", true); return; }
  if (!confirm(`Start the EnGuru-lite first pass for "${topic}"${quick ? " (quick trial)" : ""}?\n\nIt uses Kaggle GPU time; the result comes by email.`)) return;
  await withBusy(event.submitter || event.target.querySelector("button"), async () => {
    try {
      await dispatch("enguru", { topic, quick: String(quick) });
      remember(topic);
      toast(`Started: EnGuru-lite first pass (${topic}). The email follows in 15–25 min.`);
      setTimeout(refresh, 4000);
    } catch (e) { toast(e.message, true); }
  });
}

const SCRIBE = {
  full: { inputs: { smoke_test: "false", resend_last: "false" }, ask: "Send today's Scribe digest now (all topics)?\n\nIt uses Kaggle GPU time.", done: "Started: Scribe digest. The email follows in about 30–40 min." },
  smoke: { inputs: { smoke_test: "true", resend_last: "false" }, ask: "Start a Scribe smoke test (1 paper)?\n\nIt uses some Kaggle GPU time.", done: "Started: Scribe smoke test." },
  resend: { inputs: { smoke_test: "true", resend_last: "true" }, ask: null, done: "Re-sending the last Scribe email (no GPU)." },
};

async function runScribe(event) {
  const kind = SCRIBE[event.currentTarget.dataset.scribe];
  if (kind.ask && !confirm(kind.ask)) return;
  await withBusy(event.currentTarget, async () => {
    try {
      await dispatch("scribe", kind.inputs);
      toast(kind.done);
      setTimeout(refresh, 4000);
    } catch (e) { toast(e.message, true); }
  });
}

// ---- recent runs ----------------------------------------------------------------------------------------
const STATE = {
  success: ["ok", "✓ done"], failure: ["bad", "✗ failed"], cancelled: ["muted", "– cancelled"],
  in_progress: ["live", "● running"], queued: ["live", "● queued"], waiting: ["live", "● waiting"],
  pending: ["live", "● pending"], requested: ["live", "● requested"], timed_out: ["bad", "✗ timed out"],
};

function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function minutes(run) {
  const end = run.status === "completed" ? new Date(run.updated_at) : new Date();
  return Math.max(0, Math.round((end - new Date(run.run_started_at || run.created_at)) / 60000));
}

async function refresh() {
  $("runs-msg").textContent = "Refreshing…";
  const all = [];
  const problems = [];
  await Promise.all(Object.values(PROJECTS).map(async (p) => {
    try {
      const data = await api(`/repos/${OWNER}/${p.repo}/actions/runs?per_page=10&event=workflow_dispatch`);
      const sched = await api(`/repos/${OWNER}/${p.repo}/actions/runs?per_page=5&event=schedule`);
      for (const r of [...data.workflow_runs, ...sched.workflow_runs]) all.push({ ...r, project: p.label });
    } catch (e) { problems.push(`${p.label}: ${e.message}`); }
  }));
  all.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const items = all.slice(0, 10).map((r) => {
    const [cls, text] = STATE[r.conclusion || r.status] || ["muted", r.conclusion || r.status];
    const li = document.createElement("li");
    const a = Object.assign(document.createElement("a"), { href: r.html_url, target: "_blank", rel: "noopener" });
    const left = document.createElement("span");
    left.className = "what";
    const b = document.createElement("b");
    b.textContent = r.project;
    const name = document.createElement("span");
    name.textContent = ` ${r.name}${r.event === "schedule" ? " · scheduled" : ""}`;
    left.append(b, name);
    const right = document.createElement("span");
    right.className = "when";
    const badge = Object.assign(document.createElement("span"), { className: `badge ${cls}`, textContent: text });
    const time = document.createElement("span");
    time.className = "muted";
    time.textContent = `${ago(r.created_at)} · ${minutes(r)} min`;
    right.append(badge, time);
    a.append(left, right);
    li.append(a);
    return li;
  });
  $("runs").replaceChildren(...items);
  const reasons = [...new Set(problems.map((m) => m.replace(/^[^:]+: /, "")))];
  $("runs-msg").textContent = problems.length
    ? (reasons.length === 1 && problems.length > 1 ? reasons[0] : problems.join(" · "))
    : items.length ? "Updates every 30 s. Tap a run to open it on GitHub." : "No runs yet.";
  if (problems.some((m) => m.includes("token"))) $("runs-msg").classList.add("bad");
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
    for (const p of Object.values(PROJECTS)) await api(`/repos/${OWNER}/${p.repo}/actions/workflows/${p.workflow}`);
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
    fillTopics();
    refresh();
    timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $("token-form").addEventListener("submit", connect);
  $("enguru-form").addEventListener("submit", runEnguru);
  document.querySelectorAll("[data-scribe]").forEach((b) => b.addEventListener("click", runScribe));
  $("refresh").addEventListener("click", refresh);
  $("forget").addEventListener("click", () => {
    if (confirm("Remove the GitHub token from this browser?")) { localStorage.removeItem(KEY_TOKEN); show(); }
  });
  show();
});
