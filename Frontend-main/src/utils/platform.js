/*
 * Works out which device / operating system / browser the user is on, so the
 * install page can show the right instructions.
 *
 *   os      "ios" | "android" | "windows" | "mac" | "linux" | "chromeos" | "other"
 *   browser "chrome" | "edge" | "safari" | "firefox" | "samsung" | "opera" | "other"
 *   device  "ios" | "android" | "laptop"
 */
export function detectPlatform() {
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  const touch = (typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) || false;

  let os = "other";
  // iPadOS pretends to be a Mac, but a Mac has no touch screen
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/i.test(ua) && touch)) os = "ios";
  else if (/android/i.test(ua)) os = "android";
  else if (/CrOS/i.test(ua)) os = "chromeos";
  else if (/Windows/i.test(ua)) os = "windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "mac";
  else if (/Linux|X11/i.test(ua)) os = "linux";

  let browser = "other";
  if (/Edg\//.test(ua)) browser = "edge";
  else if (/SamsungBrowser/i.test(ua)) browser = "samsung";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "firefox";
  else if (/OPR\//.test(ua)) browser = "opera";
  else if (/Chrome|CriOS/i.test(ua)) browser = "chrome";
  else if (/Safari/i.test(ua)) browser = "safari";

  const device = os === "ios" ? "ios" : os === "android" ? "android" : "laptop";

  return { os, browser, device, isMobile: device !== "laptop" };
}

export const OS_LABEL = {
  windows: "Windows",
  mac: "Mac",
  linux: "Linux",
  chromeos: "Chromebook",
  ios: "iPhone",
  android: "Android",
  other: "Laptop",
};

export const BROWSER_LABEL = {
  chrome: "Chrome",
  edge: "Edge",
  safari: "Safari",
  firefox: "Firefox",
  samsung: "Samsung Internet",
  opera: "Opera",
  other: "your browser",
};
