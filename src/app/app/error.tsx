"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="wrap narrow page">
      <p className="eyebrow">Something went wrong</p>
      <h1>This page could not be loaded</h1>
      <p className="muted">Your files and guides are not affected. Try again; if it keeps happening, reload the page.</p>
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </main>
  );
}
