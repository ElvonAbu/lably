/**
 * scripts/checkTurn.js     run:  npm run check:turn     (from lablybackend/)
 * Asks your TURN provider for credentials the same way a call does and prints what came back
 * (passwords hidden). It cannot test a real relay from here: for that use TURN_FORCE_RELAY=true
 * (see docs/COMMS.md, "TURN relay").
 */
import "dotenv/config";
import { getIceServers, turnProviderId, turnStatus, turnForceRelay, checkTurn } from "../services/turn.js";

console.log(turnStatus());
const id = turnProviderId();
if (!id) {
  console.log("\nNothing to check. Fill ONE option in lablybackend/.env (see the TURN block) and run again.");
  process.exit(1);
}
const servers = await getIceServers("check-user");
if (!servers) {
  console.log("\nFAILED: the provider did not return credentials. Read the error printed above (wrong key / app name / no internet).");
  process.exit(1);
}
let turn = 0, tls = 0, tcp = 0;
servers.forEach((s) => {
  console.log("\n- " + s.urls.join("\n  "));
  if (s.username) {
    console.log("  username:", String(s.username).slice(0, 12) + "…", " credential: ••••••");
    s.urls.forEach((u) => {
      if (/^turns?:/.test(u)) turn++;
      if (/^turns:/.test(u)) tls++;
      if (/transport=tcp/.test(u)) tcp++;
    });
  }
});
console.log(`\nTURN addresses: ${turn}   over TLS (turns:): ${tls}   over TCP: ${tcp}`);
if (!turn) console.log("WARNING: no turn: address returned, so no relay is possible.");
else if (!tls && !tcp) console.log("WARNING: no TCP/TLS relay. Carriers that block UDP will still fail. Add turns: on port 443 / 5349.");
else console.log("OK: UDP, TCP and TLS relay paths are available.");
const login = await checkTurn();
console.log(login.state === "up" ? `\nLOGIN OK: ${login.reason}` : `\nLOGIN FAILED: ${login.reason}`);
if (turnForceRelay()) console.log("\nNOTE: TURN_FORCE_RELAY=true, so every call is forced through the relay (testing). Turn it off for normal use.");
