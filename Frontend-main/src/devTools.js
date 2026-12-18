// Developer pages (/call-test). On in `npm run dev`; in a built app (`npm run phone`) only when
// VITE_DEV_TOOLS=true is set in Frontend-main/.env. REMOVE that line for a real production build.
export const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS === "true";
