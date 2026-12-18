import { createContext, useContext } from "react";

const NOOP = {
  call: null, muted: false, notice: "", needsAudioTap: false, connectedAt: null,
  socketState: { connected: false, transport: "-" }, debugLog: [], liveStats: null, lastCall: null,
  startCall: async () => {}, accept: async () => {}, decline: async () => {}, cancel: async () => {},
  hangup: async () => {}, toggleMute: async () => {}, enableAudio: () => {}, rejoin: async () => {},
  clearNotice: () => {}, showNotice: () => {}, setChatOpen: () => {}, leadCallUi: false, setLeadCallUi: () => {},
};

export const CommsContext = createContext(NOOP);
export const useComms = () => useContext(CommsContext);
