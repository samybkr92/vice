import Link from "next/link";
import { Brand } from "@/components/shared/Brand";

export default function NotFound() {
  return (
    <main id="main" className="wrap narrow page">
      <p style={{ marginBottom: "2rem" }}><Brand /></p>
      <h1>Page not found</h1>
      <p className="muted">That address does not exist.</p>
      <Link className="btn btn-primary" href="/">Go home</Link>
    </main>
  );
}
