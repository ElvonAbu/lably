// Asks the Permissions API what the location permission is RIGHT NOW. This never shows a prompt, so it is safe
// to call every second. Returns "granted" | "prompt" | "denied" | "unknown" (API missing or failed).
export async function queryGeoPermission() {
  if (!navigator.permissions?.query) return "unknown";
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return "unknown";
  }
}
