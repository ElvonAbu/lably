/*
 * No browser back gesture / back button inside the app.
 *   - every in-app "push" to the history replaces the current entry instead, so there is no earlier page of the app
 *     for a swipe-back (iPhone edge swipe, Android back gesture, trackpad swipe) or the back button to go to;
 *   - overscroll-behavior-x (horizontal only) stops the swipe-to-navigate gesture in Chrome / Edge / Firefox; scrolling is untouched.
 * The app has its own back arrows (they do not use the browser history).
 * Limits: a web page cannot stop the iPhone Safari edge swipe from leaving to the page you opened the link from
 * (installed app: nothing to go back to, so the gesture does nothing).
 */
export function lockHistory() {
  try {
    const replace = window.history.replaceState.bind(window.history);
    window.history.pushState = (state, title, url) => replace(state, title, url);

    const style = document.createElement("style");
    // horizontal only: stops the swipe-to-go-back/forward gesture but leaves up/down scrolling (and its bounce) alone
    style.textContent = "html{overscroll-behavior-x:none;}";
    document.head.appendChild(style);
  } catch {
    /* an old browser: leave the history alone */
  }
}
