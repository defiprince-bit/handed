export const FEE_RATE = Number(process.env.HANDED_FEE_RATE ?? "0.005");
export const FREE_COUNT = Number(process.env.HANDED_FREE_COUNT ?? "3");
export const RELEASE_WINDOW_MS =
  Number(process.env.HANDED_RELEASE_WINDOW_HOURS ?? "48") * 60 * 60 * 1000;
export const FINAL_EXPIRY_DELTA_MS = Number(
  process.env.HANDED_FINAL_EXPIRY_DELTA_MS ?? String(4 * 24 * 60 * 60 * 1000),
);
export const INVOICE_EXPIRY_SECONDS = Number(
  process.env.HANDED_INVOICE_EXPIRY_SECONDS ?? String(4 * 24 * 60 * 60),
);
/** Largest single withdrawal, in whole CKB (also enforced by the relay worker before it pays). */
export const MAX_WITHDRAW_CKB = Number(process.env.HANDED_MAX_WITHDRAW_CKB ?? "500");
/** Most the worker pays out in any rolling 24 hours, in whole CKB. */
export const MAX_WITHDRAW_DAILY_CKB = Number(process.env.HANDED_MAX_WITHDRAW_DAILY_CKB ?? "2000");
export const ALLOW_TEST_PAY = process.env.ALLOW_TEST_PAY === "true";
/** Judge test payments on the hosted site: the relay worker pays from a test node, with tight limits (lib/test-pay.ts). */
export const JUDGE_TEST_PAY = process.env.HANDED_JUDGE_TEST_PAY === "true";
/** Largest test payment, in whole CKB. */
export const TEST_PAY_MAX_CKB = Number(process.env.HANDED_TEST_PAY_MAX_CKB ?? "2");
/** Test payments allowed per connection (hashed IP) in any rolling 24 hours. */
export const TEST_PAY_PER_IP_DAILY = Number(process.env.HANDED_TEST_PAY_PER_IP_DAILY ?? "6");
/** Most the test node pays in total in any rolling 24 hours, in whole CKB. */
export const TEST_PAY_DAILY_CKB = Number(process.env.HANDED_TEST_PAY_DAILY_CKB ?? "60");
/** Short review windows for tests (always on with ALLOW_TEST_PAY; HANDED_TEST_WINDOWS for a preview). */
export const ALLOW_TEST_WINDOWS = ALLOW_TEST_PAY || process.env.HANDED_TEST_WINDOWS === "true";
/** Resolve a held payment this long before its hold limit (final_expiry_delta). */
export const HOLD_SAFETY_MARGIN_MS =
  Number(process.env.HANDED_HOLD_SAFETY_MARGIN_HOURS ?? "24") * 60 * 60 * 1000;

export const feeMillionths = () => BigInt(Math.round(FEE_RATE * 1_000_000));

export { ASSET_LABEL, TIME_ZONE } from "./display";
