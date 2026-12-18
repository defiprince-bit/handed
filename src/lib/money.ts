import { ASSET_KIND } from "./display";

/** Whole units of the asset (CKB, or RUSD later) to base units. Both have 8 decimals. */
export const unitsToBase = (units: number): bigint => BigInt(Math.round(units * 1e8));
export const dollarsToShannons = unitsToBase;

export const shannonsToDollars = (s: bigint | string): number =>
  Number(BigInt(s)) / 1e8;

export function formatDollars(s: bigint | string | number, digits = 2): string {
  const n = typeof s === "number" ? s : shannonsToDollars(s);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, n < 0.01 && n !== 0 ? 6 : digits),
  }).format(n);
}

/** Date and time in the visitor's own timezone, e.g. "18 Dec 2026, 09:17 GMT" or "… GMT-5". */
export function formatWat(ms: number): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  return fmt.format(new Date(ms));
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)}s`;
  return `${Math.round(s)}s`;
}

/** Base units to a plain decimal string, e.g. 100000000 -> "1", 200100 -> "0.002001". */
export function formatUnits(base: bigint | string): string {
  const n = BigInt(base);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 100_000_000n;
  const frac = (abs % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  const w = new Intl.NumberFormat("en-US").format(whole);
  return `${neg ? "-" : ""}${w}${frac ? `.${frac}` : ""}`;
}

/** Amount in the asset actually in use: "1 CKB" today, "$1.00" once RUSD (a dollar stablecoin) is live. */
export function formatAmount(base: bigint | string | number): string {
  const b = typeof base === "number" ? BigInt(Math.round(base)) : BigInt(base);
  if (ASSET_KIND === "rusd") return formatDollars(b);
  return `${formatUnits(b)} CKB`;
}
