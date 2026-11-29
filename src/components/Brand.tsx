import Link from "next/link";

/** Sentire Cloud lockup: the cloud-and-pulse tile, "Sentire" at 600 and "Cloud" at 500 (Sentire Designs, product logos). */
export function Brand({ href = "/", onDark = false, size = 32 }: { href?: string; onDark?: boolean; size?: number }) {
  return (
    <Link href={href} className="brand flex items-center gap-2.5 no-underline" aria-label="Sentire Cloud">
      <img src="/mark.svg" alt="" width={size} height={size} />
      <span className="brand-word" style={{ fontSize: Math.round(size * 0.6) }}>
        <span className={onDark ? "text-white" : "text-ink"} style={{ fontWeight: 600 }}>Sentire</span>{" "}
        <span className={onDark ? "text-mint" : "text-teal"} style={{ fontWeight: 500 }}>Cloud</span>
      </span>
    </Link>
  );
}
