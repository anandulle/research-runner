// open.html#<id>: fetch the locked result r/<id>.bin from this site, unlock it with the code from your email,
// and show it. Mirrors research-results/.github/scripts/publish.py:
//   key  = PBKDF2-HMAC-SHA256(code, salt, 310000) -> 64 bytes = AES-256 key | HMAC-SHA256 key
//   file = "RR1" | salt(16) | iv(16) | HMAC(iv | ciphertext)(32) | AES-256-CBC(page)
"use strict";

const ITERATIONS = 310000;
const ALPHABET = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;
const $ = (id) => document.getElementById(id);
const id = (location.hash.slice(1).match(/^[a-f0-9]{24}$/) || [""])[0];
let html = "";

function say(text, bad = true) {
  $("msg").textContent = text;
  $("msg").style.color = bad ? "var(--bad)" : "var(--muted)";
}

async function unlock(blob, code) {
  const bytes = new Uint8Array(blob);
  if (bytes.length < 68 || new TextDecoder().decode(bytes.slice(0, 3)) !== "RR1") throw new Error("This file is not a locked result.");
  const salt = bytes.slice(3, 19), iv = bytes.slice(19, 35), tag = bytes.slice(35, 67), data = bytes.slice(67);
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, base, 512));
  const mac = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = new Uint8Array(iv.length + data.length);
  signed.set(iv); signed.set(data, iv.length);
  if (!(await crypto.subtle.verify("HMAC", mac, tag, signed))) throw Object.assign(new Error("wrong code"), { wrong: true });
  const aes = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, aes, data));
}

async function open(code) {
  if (!id) { say("This link is incomplete. Use the button in your email again."); return; }
  const button = $("code-form").querySelector("button");
  button.disabled = true;
  say("Opening…", false);
  try {
    const res = await fetch(`r/${id}.bin`, { cache: "no-store" });
    if (res.status === 404) { say("This result is still being published (it takes about a minute). Please try again shortly."); return; }
    if (!res.ok) { say(`The site answered ${res.status}. Please try again.`); return; }
    html = await unlock(await res.arrayBuffer(), code);
    try { sessionStorage.setItem(`rr.code.${id}`, code); } catch { /* fine */ }
    show();
  } catch (e) {
    say(e.wrong ? "That code does not open this result. Check it against the email (letters and digits, no 0, 1, I, L or O)."
      : `Could not open it: ${e.message}`);
  } finally { button.disabled = false; }
}

function show() {
  const title = (new DOMParser().parseFromString(html, "text/html").title || "Your result").replace(/\s*·\s*EnGuru-lite$/, "");
  document.title = `${title} · Research Runner`;
  $("title").textContent = title;
  $("ask").hidden = true;
  $("viewer").hidden = false;
  document.body.classList.add("noscroll");
  RR.draw($("page"), html);
}

function save() {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `research-plan-${id.slice(0, 8)}.html` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

document.addEventListener("DOMContentLoaded", () => {
  RR.wireTheme();
  const second = $("theme2");                       // the same switch, inside the viewer's bar
  second.addEventListener("click", () => $("theme").click());
  RR.onTheme((dark) => {
    second.innerHTML = $("theme").innerHTML;
    second.title = $("theme").title;
    if (html && !$("viewer").hidden) RR.draw($("page"), html, dark);
  });
  second.innerHTML = $("theme").innerHTML;
  $("save").addEventListener("click", save);
  $("code").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase(); });
  $("code-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!ALPHABET.test(code)) { say("The code has 10 letters and digits, like ABCDE-FGHJK."); return; }
    open(code);
  });
  if (!id) say("This link is incomplete. Use the button in your email again.");
  let remembered = null;
  try { remembered = sessionStorage.getItem(`rr.code.${id}`); } catch { /* fine */ }
  if (id && remembered) open(remembered);
  else $("code").focus();
});
