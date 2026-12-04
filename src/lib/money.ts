import { TIME_ZONE } from "./display";

export const dollarsToShannons = (dollars: number): bigint =>
  BigInt(Math.round(dollars * 1e8));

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

export function formatWat(ms: number): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `${fmt.format(new Date(ms))} WAT`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)}s`;
  return `${Math.round(s)}s`;
}
