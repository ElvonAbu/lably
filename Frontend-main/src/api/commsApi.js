import { apiClient, API_URL } from "./apiClient";

const post = (url, body) => apiClient(url, { method: "POST", body: JSON.stringify(body || {}) });

// ---- chat
export const getConversation = (jobId) => apiClient(`/conversations/${jobId}`);
export const getMessages = (jobId, before) =>
  apiClient(`/conversations/${jobId}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`);
export const sendMessage = (jobId, text, clientId) => post(`/conversations/${jobId}/messages`, { text, clientId });

// A photo, PDF, Word file or voice note (max 8 MB). The file goes up as the raw request body.
const TYPE_BY_EXT = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif", pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
export function sendAttachment(jobId, blob, { name, durationSec, clientId } = {}) {
  const ext = String(name || "").split(".").pop().toLowerCase();
  const contentType = blob.type || TYPE_BY_EXT[ext] || "application/octet-stream"; // iPhones often send HEIC with no type
  const q = new URLSearchParams();
  if (name) q.set("name", name);
  if (durationSec != null) q.set("dur", String(Math.round(durationSec)));
  if (clientId) q.set("clientId", clientId);
  return apiClient(`/conversations/${jobId}/attachments?${q}`, { method: "POST", headers: { "Content-Type": contentType }, body: blob });
}
// the server sends attachment links relative to the API (signed, valid for a few hours)
export const attachmentUrl = (path) => (!path ? "" : /^(https?:|blob:|data:)/i.test(path) ? path : `${API_URL}${path}`);
export const markDelivered = (jobId) => apiClient(`/conversations/${jobId}/delivered`, { method: "POST" });
export const markRead = (jobId) => post(`/conversations/${jobId}/read`);

// ---- calls
export const startCall = (jobId, provider) => post(`/calls/job/${jobId}/start`, { provider });
export const getProviders = () => apiClient(`/calls/providers`);
export const getMyJobs = () => apiClient(`/comms-dev/my-jobs`);
export const postQuality = (id, body) => post(`/calls/${id}/quality`, body);
export const acceptCall = (id) => post(`/calls/${id}/accept`);
export const declineCall = (id) => post(`/calls/${id}/decline`);
export const cancelCall = (id) => post(`/calls/${id}/cancel`);
export const endCall = (id) => post(`/calls/${id}/end`);
export const getCallToken = (id) => post(`/calls/${id}/token`);
export const getCallState = (id) => apiClient(`/calls/${id}`);
export const getActiveCall = () => apiClient(`/calls/active/me`);
export const getCallHistory = (jobId) => apiClient(`/calls/job/${jobId}/history`);

// ---- native app tokens (real phone-call ringing)
export const registerNativeDevice = (platform, kind, token) => post(`/native/register`, { platform, kind, token });
