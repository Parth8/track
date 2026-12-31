// Runs before first paint (a classic script in <head>), so the wrong theme never flashes.
(function () {
  var root = document.documentElement;
  var get = function (k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  var choice = /^(light|dark|auto)$/.test(get("theme") || "") ? get("theme") : "auto"; // follow the device until you choose
  var clock = get("clock");
  if (clock !== "12" && clock !== "24") {
    clock = "12";
    try {
      var o = new Intl.DateTimeFormat(navigator.language || "en-IN", { hour: "numeric" }).resolvedOptions();
      if (o.hourCycle === "h23" || o.hourCycle === "h24" || o.hour12 === false) clock = "24";
    } catch (e) {}
  }
  root.dataset.themeChoice = choice;
  root.dataset.theme = choice === "dark" || (choice === "auto" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  root.dataset.clock = clock;
  var bar = document.querySelector('meta[name="theme-color"]');
  // The startup screen is for opening Track, not for a reload of it (lib/splash.ts)
  try {
    if (sessionStorage.getItem("opened")) root.dataset.opened = "";
  } catch (e) {}
  // The phone's own bar: the startup screen's violet, else the page's; then it follows what's on screen (lib/bar.ts)
  var top = !("opened" in root.dataset) ? "#4a28b5" : root.dataset.theme === "dark" ? "#0a1322" : "#a9dcff";
  if (bar) bar.setAttribute("content", top);
  root.style.backgroundColor = top;
  // Text follows the size set on the phone. Android and computers do it through rem alone; an
  // iPhone or iPad only tells a page through its own body style, which is 17px at the usual size.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) {
    var fit = function () {
      if (!window.CSS || !CSS.supports("font", "-apple-system-body")) return;
      var probe = document.createElement("span");
      probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
      root.appendChild(probe);
      var k = parseFloat(getComputedStyle(probe).fontSize) / 17;
      probe.remove();
      root.style.fontSize = k > 1 ? Math.min(k, 1.5) * 100 + "%" : "";
    };
    fit();
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) fit(); // changed in Settings, then back here
    });
  }
})();

// For a minute after a release, some of Cloudflare's machines don't have the newest files yet. The app's
// own file not there: open the page again shortly, three times, then say so and keep looking for it.
addEventListener("error", function (e) {
  var u = e.target && (e.target.src || e.target.href);
  if (!u || u.indexOf(location.origin + "/assets/index-") || navigator.onLine === false) return;
  try {
    var n = Number(sessionStorage.getItem("opened-again") || 0);
    if (n > 2) {
      sessionStorage.removeItem("opened-again");
      var box = document.createElement("div");
      box.setAttribute("role", "alert");
      box.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;gap:16px;padding:32px;text-align:center;font:600 18px/1.5 system-ui,sans-serif;color:#fff;background:#23115e";
      box.textContent = "Track couldn't load just now. Your trips are safe on this phone.";
      var b = document.createElement("button");
      b.textContent = "Try again";
      b.style.cssText = "justify-self:center;min-height:48px;padding:0 28px;border:0;border-radius:999px;font:inherit;color:#23115e;background:#fff";
      b.addEventListener("click", function () { location.reload(); });
      box.appendChild(b);
      document.body ? document.body.appendChild(box) : addEventListener("DOMContentLoaded", function () { document.body.appendChild(box); });
      setInterval(function () {
        fetch(u, { method: "HEAD", cache: "reload" }).then(function (r) { if (r.ok) location.reload(); }, function () {});
      }, 10000);
      return;
    }
    sessionStorage.setItem("opened-again", n + 1);
    setTimeout(function () { location.reload(); }, 1500 * (n + 1));
  } catch (x) {}
}, true);
