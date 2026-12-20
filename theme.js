// Applied before the page draws (no flash): your light / dark choice, if you made one; otherwise the device's.
"use strict";
try {
  const t = localStorage.getItem("rr.theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch { /* storage blocked: follow the device */ }
