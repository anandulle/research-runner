// Applied before the page draws (no flash): the saved theme choice, if any; otherwise the system's.
"use strict";
try {
  const t = localStorage.getItem("rr.theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch { /* storage blocked: follow the system */ }
