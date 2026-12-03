/** Small display helpers. Amounts on-chain are raw 6-dp units. */

export function fmtUsdc(raw: number): string {
  return (raw / 1_000_000).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtTokens(raw: number): string {
  return (raw / 1_000_000).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function fmtPct(price: number): string {
  return `${(price * 100).toFixed(1)}%`;
}

export function fmtTimeLeft(secondsLeft: number): string {
  if (secondsLeft <= 0) return "ended";
  const d = Math.floor(secondsLeft / 86_400);
  const h = Math.floor((secondsLeft % 86_400) / 3_600);
  const m = Math.floor((secondsLeft % 3_600) / 60);
  const s = secondsLeft % 60;
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  if (m > 0) return `${m}m ${s}s left`;
  return `${s}s left`;
}

export function shortAddr(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}

/** Parse a human amount like "12.5" into raw 6-dp units; null if invalid. */
export function parseAmount(text: string): number | null {
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n * 1_000_000);
}
