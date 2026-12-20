// open.html#<id>: fetch the locked result r/<id>.bin from this site, unlock it in this browser with the one-time code
// from its email, and show it. Nothing is sent anywhere, and the code is never stored. Mirrors the publisher:
//   key  = PBKDF2-HMAC-SHA256(code, salt, rounds) -> 64 bytes = AES-256 key | HMAC-SHA256 key
//   file = "RR2" | salt(16) | iv(16) | HMAC(iv | ciphertext)(32) | AES-256-CBC(content)   (RR2: 600k rounds; RR1: 310k)
"use strict";

const ROUNDS = { RR1: 310000, RR2: 600000 };
const ALPHABET = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;
const $ = (id) => document.getElementById(id);
const id = (location.hash.slice(1).match(/^[a-f0-9]{24}$/) || [""])[0];
let page = "";
let code = "";                                   // kept in memory only, for the run folder; gone with the tab

function say(text, bad = true) {
  $("msg").textContent = text;
  $("msg").style.color = bad ? "var(--bad)" : "var(--muted)";
}

async function unlock(buffer, secret) {
  const bytes = new Uint8Array(buffer);
  const magic = new TextDecoder().decode(bytes.slice(0, 3));
  if (bytes.length < 68 || !ROUNDS[magic]) throw new Error("This file is not a locked result.");
  const salt = bytes.slice(3, 19), iv = bytes.slice(19, 35), tag = bytes.slice(35, 67), data = bytes.slice(67);
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS[magic] }, base, 512));
  const mac = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = new Uint8Array(iv.length + data.length);
  signed.set(iv);
  signed.set(data, iv.length);
  if (!(await crypto.subtle.verify("HMAC", mac, tag, signed))) throw Object.assign(new Error("wrong code"), { wrong: true });
  const aes = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, aes, data));
}

async function open(secret) {
  const button = $("code-form").querySelector("button");
  button.disabled = true;
  say("Opening… (this takes a second or two)", false);
  try {
    const res = await fetch(`r/${id}.bin`, { cache: "no-store" });
    if (res.status === 404) { say("This result is still being published (about a minute). Please try again shortly."); return; }
    if (!res.ok) { say(`The site answered ${res.status}. Please try again.`); return; }
    page = new TextDecoder().decode(await unlock(await res.arrayBuffer(), secret));
    code = secret;
    show();
  } catch (e) {
    say(e.wrong ? "That code does not open this result. Check it against the email (letters and digits; no 0, 1, I, L or O)."
      : `Could not open it: ${e.message}`);
  } finally { button.disabled = false; }
}

function show() {
  const title = (new DOMParser().parseFromString(page, "text/html").title || "Your result").replace(/\s*·\s*EnGuru-lite$/, "");
  document.title = `${title} · Research Runner`;
  $("title").textContent = title;
  $("ask").hidden = true;
  $("viewer").hidden = false;
  document.body.classList.add("noscroll");
  RR.draw($("page"), page);
  fetch(`r/${id}.zip.bin`, { method: "HEAD", cache: "no-store" }).then((r) => { $("data").hidden = !r.ok; }).catch(() => {});
}

function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function downloadData() {
  const btn = $("data");
  btn.disabled = true;
  try {
    const res = await fetch(`r/${id}.zip.bin`, { cache: "no-store" });
    download(await unlock(await res.arrayBuffer(), code), `run-${id.slice(0, 8)}.zip`, "application/zip");
  } catch (e) { alert(`Could not get the data: ${e.message}`); } finally { btn.disabled = false; }
}

document.addEventListener("DOMContentLoaded", () => {
  RR.wireTheme();
  const second = $("theme2");                       // the same switch, inside the viewer's bar
  second.addEventListener("click", () => $("theme").click());
  const mirror = () => { second.innerHTML = $("theme").innerHTML; second.title = $("theme").title; };
  RR.onTheme((dark) => { mirror(); if (page && !$("viewer").hidden) RR.draw($("page"), page, dark); });
  mirror();
  $("save").addEventListener("click", () => download(page, `result-${id.slice(0, 8)}.html`, "text/html"));
  $("data").addEventListener("click", downloadData);
  $("code").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase(); });
  $("code-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const secret = $("code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!ALPHABET.test(secret)) { say("The code has 10 letters and digits, like ABCDE-FGHJK."); return; }
    open(secret);
  });
  if (!id) { say("This link is incomplete. Use the button in your email again."); $("code-form").hidden = true; }
  else $("code").focus();
});
