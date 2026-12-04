"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicLink } from "@/lib/store";

export function useLink(id: string) {
  const [link, setLink] = useState<PublicLink | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/links/${id}`, { cache: "no-store" });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error ?? "Payment not found.");
      return;
    }
    setLink(body.link);
    setEstimate(body.networkFeeEstimate ?? null);
    setError(null);
  }, [id]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await refresh();
      t = setTimeout(tick, 1500);
    };
    tick();
    return () => clearTimeout(t);
  }, [refresh]);

  return { link, estimate, error, setLink, refresh };
}

export async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as T;
}
