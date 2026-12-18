import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

/** Needs in .env: LIVEKIT_URL (wss://...), LIVEKIT_API_KEY, LIVEKIT_API_SECRET */
export const livekitConfigured = () =>
  !!(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);

const httpHost = () => process.env.LIVEKIT_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
const client = () =>
  new RoomServiceClient(httpHost(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);

/** Short-lived, single-room token. identity = Supabase user id. */
export async function createCallToken({ roomName, identity, name }) {
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
    identity,
    name,
    ttl: "4h",
  });
  at.addGrant({ room: roomName, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false });
  return at.toJwt(); // async in livekit-server-sdk v2
}

export async function deleteRoom(roomName) {
  try {
    await client().deleteRoom(roomName);
  } catch {
    /* room already gone */
  }
}

export async function roomHasParticipants(roomName) {
  try {
    return (await client().listParticipants(roomName)).length > 0;
  } catch {
    return false;
  }
}
