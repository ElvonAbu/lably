/** Agora: tokens only (channels vanish when empty). Needs AGORA_APP_ID (+ AGORA_APP_CERTIFICATE if the project uses tokens). Run: npm i agora-token */
export default {
  id: "agora",
  label: "Agora",
  configured: () => !!process.env.AGORA_APP_ID,
  async prepare() {
    return {};
  },
  async join(call, { role }) {
    const appId = process.env.AGORA_APP_ID;
    const cert = process.env.AGORA_APP_CERTIFICATE;
    const uid = role === "caller" ? 1 : 2; // numeric id inside this one call's channel
    let token = null; // null is fine for projects in Agora "testing mode" (no certificate)
    if (cert) {
      let mod;
      try {
        mod = await import("agora-token");
      } catch {
        throw new Error("Agora needs the package: npm i agora-token");
      }
      const AT = mod.default?.RtcTokenBuilder ? mod.default : mod;
      const ttl = 4 * 3600;
      token = AT.RtcTokenBuilder.buildTokenWithUid(appId, cert, call.roomName, uid, AT.RtcRole.PUBLISHER, ttl, ttl);
    }
    return { provider: "agora", appId, channel: call.roomName, token, uid };
  },
  async end() {
    /* both clients leave when the call ends */
  },
};
