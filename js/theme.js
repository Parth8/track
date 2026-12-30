// Runs before first paint (classic script in <head>) so there is no flash of the wrong theme.
// The only things this site stores: your appearance and clock choices, on your own device.
(function () {
  var choice = "auto"; // follow the device until you choose
  var clock = "12";
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark" || saved === "auto") choice = saved;
  } catch (e) {}
  try {
    var savedClock = localStorage.getItem("clock");
    if (savedClock === "12" || savedClock === "24") clock = savedClock;
    else {
      // No choice yet: follow the device's own clock.
      var o = new Intl.DateTimeFormat(navigator.language || "en-IN", { hour: "numeric" }).resolvedOptions();
      if (o.hourCycle === "h23" || o.hourCycle === "h24" || o.hour12 === false) clock = "24";
    }
  } catch (e) {}
  // The look follows the device: Liquid Glass on iPhone, iPad and Mac, Material 3 on Android,
  // Fluent on Windows, Track's own everywhere else. You can pick another in the You tab.
  var look = "auto";
  try {
    var savedLook = localStorage.getItem("look");
    if (/^(auto|ios|macos|android|windows|track)$/.test(savedLook || "")) look = savedLook;
  } catch (e) {}
  var platform = look;
  if (look === "auto") {
    var ua = navigator.userAgent || "";
    var p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    var touchMac = /Mac/.test(p) && navigator.maxTouchPoints > 1; // iPadOS asks for the desktop site
    if (/iPhone|iPad|iPod/.test(ua) || touchMac) platform = "ios";
    else if (/Android/.test(ua)) platform = "android";
    else if (/Win/.test(p) || /Windows/.test(ua)) platform = "windows";
    else if (/Mac/.test(p) || /Macintosh/.test(ua)) platform = "macos";
    else platform = "track";
  }
  // What you chose, and what that is right now: the stylesheets only ever read the second
  var dark = choice === "dark" || (choice === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.themeChoice = choice;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.clock = clock;
  document.documentElement.dataset.platform = platform;
  document.documentElement.dataset.look = look;
  // Text follows the size set on the phone. Android and computers do it through rem alone; an
  // iPhone or iPad only tells a page through its own body style, which is 17px at the usual size.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) {
    var root = document.documentElement;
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
