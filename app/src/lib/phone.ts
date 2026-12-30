/** What this is running on, where it changes what Track can offer. */
export const onIPhone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const onHomeScreen = () => matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
/** An iPhone browser other than Safari: "this browser" rather than its name. */
export const browserName = () => (/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) ? "this browser" : "Safari");
