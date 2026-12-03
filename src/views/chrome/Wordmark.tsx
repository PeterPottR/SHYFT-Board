import Link from "next/link";

/** SHYFT wordmark + product name, as on shyftprod.com. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group flex items-baseline gap-3 outline-none" aria-label="SHYFT Board home">
      <span className={`wordmark text-fg ${compact ? "text-[13px]" : "text-[16px]"}`}>SHYFT</span>
      <span
        className={`font-serif italic text-fg-muted transition-colors duration-300 group-hover:text-accent ${compact ? "text-[15px] max-sm:hidden" : "text-[18px]"}`}
      >
        Board
      </span>
    </Link>
  );
}
