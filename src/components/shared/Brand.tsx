import Link from "next/link";

/** The Vice cut-out wordmark (vector, made by assets-src/logo.py). `size` is the rendered height in px. */
export function Brand({ href = "/", size = 34 }: { href?: string; size?: number }) {
  return (
    <Link href={href} className="brand" aria-label="Vice home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-logo" src="/brand/vice-logo.svg" alt="Vice" width={Math.round(size * 466 / 210)} height={size} />
    </Link>
  );
}
