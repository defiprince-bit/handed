"use client";

import { useEffect, useState } from "react";
import { formatWat } from "@/lib/money";

/**
 * The receipt is rendered on the server, which doesn't know the visitor's timezone.
 * Format after mount so the time shows in the visitor's own timezone (no hydration mismatch).
 */
export function LocalTime({ ms }: { ms: number }) {
  const [text, setText] = useState("");
  useEffect(() => setText(formatWat(ms)), [ms]);
  return <time dateTime={new Date(ms).toISOString()}>{text}</time>;
}
