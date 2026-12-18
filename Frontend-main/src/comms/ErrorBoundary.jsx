import { Component } from "react";

/** If any screen crashes, show what happened instead of a blank page (and let you reload). */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("LABLY screen crashed:", error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div style={{ padding: 20, fontFamily: "system-ui", maxWidth: 560, margin: "0 auto" }}>
        <h2 style={{ margin: "0 0 8px" }}>Something went wrong</h2>
        {/MIME|dynamically imported|Importing a module script/i.test(String(error?.message || error)) ? (
          <p style={{ color: "#6b7280", fontSize: 14 }}>
            LABLY was updated while this page was open. Tap Reload. If it keeps happening, delete LABLY from your Home Screen, clear this site's
            data in Settings &gt; Safari &gt; Advanced &gt; Website Data, and add it again.
          </p>
        ) : (
          <p style={{ color: "#6b7280", fontSize: 14 }}>The page hit an error. Reload to try again. If it keeps happening, send this text to the developer:</p>
        )}
        <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", background: "#111827", color: "#e5e7eb", padding: 12, borderRadius: 10, fontSize: 12 }}>
          {String(error?.stack || error?.message || error).slice(0, 1500)}
        </pre>
        <button onClick={() => window.location.reload()} style={{ padding: "10px 16px", borderRadius: 10, border: 0, background: "#4f46e5", color: "#fff", fontWeight: 600 }}>
          Reload
        </button>
      </div>
    );
  }
}
