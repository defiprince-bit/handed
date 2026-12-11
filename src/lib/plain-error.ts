// Turns technical wallet, Fiber and server errors into plain sentences people can act on.
// The raw text still goes to the browser console for debugging.

type Rule = [RegExp, string];

const RULES: Rule[] = [
  [/capacity not enough|insufficient (balance|capacity|funds)|not enough (ckb|balance)/i,
    "Your wallet doesn’t have enough CKB yet. Opening a payment channel needs about 1,000 test CKB. Add more and try again."],
  [/no path found|pathfind|failed to build route|route error|no route/i,
    "The network is still finding a way to send your payment. Give it a minute and try again."],
  [/expired|invoice.*(timeout|time out)/i,
    "This payment request has expired. Ask the freelancer for a new link."],
  [/already (paid|used|exists)|duplicate/i,
    "This payment has already been made."],
  [/not approved|user (rejected|cancel)|cancell?ed/i,
    "You cancelled, so nothing was sent."],
  [/network|fetch|timeout|timed out|econn|503|502|504/i,
    "We couldn’t reach the network just now. Check your connection and try again."],
  [/could not send login email/i,
    "We couldn’t send the sign-in email. Check the address and try again."],
  [/invalid (invoice|address)|parse/i,
    "That doesn’t look like a valid payment request or wallet address. Check it and try again."],
];

/** Plain-English message for an error. Falls back to a calm generic line, never raw jargon. */
export function plainError(err: unknown, fallback = "Something went wrong. Nothing was sent, so please try again in a minute."): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (raw) console.error("[handed]", raw);
  for (const [re, text] of RULES) if (re.test(raw)) return text;
  // Our own server already writes plain messages; keep those if they read like a sentence.
  if (raw && raw.length < 140 && !/[`{}_:]|0x|error/i.test(raw)) return raw;
  return fallback;
}

/** True for the "network hasn't learned the route yet" family, which is worth retrying automatically. */
export const isNoPath = (raw: string) => /no path found|pathfind|failed to build route|route error|no route/i.test(raw);
