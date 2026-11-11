import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="wrap narrow page">
      <p className="eyebrow">Not found</p>
      <h1>We could not find that</h1>
      <p className="muted">It may have been deleted, or the link belongs to a different account.</p>
      <Link className="btn btn-primary" href="/app">Back to your projects</Link>
    </main>
  );
}
