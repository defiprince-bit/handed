import { FREE_COUNT, feeMillionths } from "./config";
import type { LinkRecord } from "./store";

export function ourFeeShannons(amount: bigint, landedBefore: number): bigint {
  if (landedBefore < FREE_COUNT) return 0n;
  return (amount * feeMillionths()) / 1_000_000n;
}

export function landedCount(links: LinkRecord[], freelancerId: string, before?: number): number {
  return links.filter(
    (l) =>
      l.freelancerId === freelancerId &&
      l.paidAt != null &&
      (before == null || l.paidAt < before) &&
      (l.status === "held" ||
        l.status === "released" ||
        l.status === "disputed" ||
        l.status === "refunded"),
  ).length;
}
