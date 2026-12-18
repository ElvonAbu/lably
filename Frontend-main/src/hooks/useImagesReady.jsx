import { useEffect, useState } from "react";

/*
 * Pictures and text appear TOGETHER: a card's text used to show first and its illustration popped in later.
 * preloadImages() warms the pictures up while the person is still on the previous screen (Home calls it),
 * and withArtReady() keeps a card invisible for the few milliseconds its pictures still need
 * (never longer than maxWaitMs, so a broken picture can't hide a card).
 */
const loaded = new Set();

function preload(url) {
  if (!url || loaded.has(url)) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => {
      loaded.add(url);
      resolve();
    };
    img.onload = () => (img.decode ? img.decode().catch(() => {}).then(done) : done());
    img.onerror = done;
    img.src = url;
  });
}

export const preloadImages = (urls) => Promise.all(urls.map(preload));

export function useImagesReady(urls, maxWaitMs = 1200) {
  const [ready, setReady] = useState(() => urls.every((u) => loaded.has(u)));

  useEffect(() => {
    if (ready) return undefined;
    let off = false;
    preloadImages(urls).then(() => !off && setReady(true));
    const t = setTimeout(() => !off && setReady(true), maxWaitMs);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return ready;
}

// visibility is inherited through display: contents, so the card keeps its own layout
export function withArtReady(Component, urls) {
  return function ArtReady(props) {
    const ready = useImagesReady(urls);
    return (
      <div style={{ display: "contents", visibility: ready ? "visible" : "hidden" }}>
        <Component {...props} />
      </div>
    );
  };
}
