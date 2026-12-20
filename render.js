// Shared by the dashboard (app.js) and the code-protected viewer (open.js):
//   RR.draw(host, html, dark)  draw a saved result page exactly as designed, isolated in a shadow root
//   RR.theme                   the light / dark switch
// A saved page comes from our own pipelines (EnGuru-lite's summary.html, Scribe's digest). It keeps its own
// styles (":root"/"html" become ":host"; its dark-mode block follows the switch); anything executable is removed,
// and the page's Content-Security-Policy blocks scripts anyway.
"use strict";

window.RR = (() => {
  const KEY = "rr.theme";
  const store = {
    get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
    set: (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } },
  };
  const ICON = {
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };
  const listeners = [];
  const isDark = () => {
    const t = store.get();
    return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  };

  function apply() {
    const dark = isDark();
    if (store.get()) document.documentElement.dataset.theme = dark ? "dark" : "light";
    const btn = document.getElementById("theme");
    if (btn) {
      btn.innerHTML = dark ? ICON.light : ICON.dark;            // our own constant SVG
      btn.title = dark ? "Switch to light" : "Switch to dark";
      btn.setAttribute("aria-label", btn.title);
    }
    listeners.forEach((fn) => fn(dark));
  }

  function wireTheme() {
    const btn = document.getElementById("theme");
    if (btn) btn.addEventListener("click", () => { store.set(isDark() ? "light" : "dark"); apply(); });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
    apply();
  }

  function draw(host, html, dark = isDark()) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script,iframe,frame,object,embed,meta,link,base,form,noscript").forEach((n) => n.remove());
    for (const node of doc.querySelectorAll("*")) {
      for (const a of [...node.attributes]) {
        if (/^on/i.test(a.name) || /^\s*(javascript|vbscript):/i.test(a.value)) node.removeAttribute(a.name);
      }
      if (node.tagName === "A" && !(node.getAttribute("href") || "").startsWith("#")) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    }
    const scheme = dark ? "@media all" : "@media not all";
    const styles = [...doc.querySelectorAll("style")].map((s) => {
      s.remove();
      const st = document.createElement("style");
      st.textContent = s.textContent
        .replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/g, scheme)
        .replace(/:root\b/g, ":host")
        .replace(/(^|[{},\s])html(?=[\s{,.:#[])/g, "$1:host");
      return st;
    });
    const root = host.shadowRoot || host.attachShadow({ mode: "open" });
    root.replaceChildren(...styles, document.importNode(doc.body, true));
    if (!host.dataset.wired) {                       // in-page links (#lit, #data …) scroll inside the page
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

  function clear(host) { if (host.shadowRoot) host.shadowRoot.replaceChildren(); }

  return { draw, clear, isDark, wireTheme, onTheme: (fn) => listeners.push(fn) };
})();
