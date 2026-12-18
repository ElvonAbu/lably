import { createCallToken, deleteRoom, livekitConfigured } from "../livekit.js";
import { getIceServers, turnForceRelay, turnStatus } from "../turn.js";

export default {
  id: "livekit",
  label: "LiveKit",
  configured: livekitConfigured,
  note: () => turnStatus(),
  async prepare() {
    return {}; // rooms are created automatically on first join
  },
  async join(call, { userId, name }) {
    // TURN relay for phones that cannot connect directly (null = none set up: LiveKit's own relay is used)
    const [token, iceServers] = await Promise.all([
      createCallToken({ roomName: call.roomName, identity: userId, name }),
      getIceServers(userId),
    ]);
    return {
      provider: "livekit",
      url: process.env.LIVEKIT_URL,
      token,
      ...(iceServers ? { iceServers, forceRelay: turnForceRelay() } : {}),
    };
  },
  async end(call) {
    await deleteRoom(call.roomName);
  },
};
