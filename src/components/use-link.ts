"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicLink } from "@/lib/store";

export type MilestoneRow = { id: string; milestoneIndex?: number; amount: string; status: PublicLink["status"] };
export type Fees = { rate: number; freeCount: number; windowHours: number };
export type ClientStats = { paid: number; approved: number; disputed: number; autoReleased: number; refunded: number };

export function useLink(id: string) {
  const [link, setLink] = useState<PublicLink | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<MilestoneRow[]>([]);
  const [client, setClient] = useState<ClientStats | null>(null);
  const [freelancer, setFreelancer] = useState<ClientStats | null>(null);
  const [fees, setFees] = useState<Fees | null>(null);
  // True while the server can't be reached (e.g. during a restart); polling keeps going.
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    let res: Response;
    let body: { error?: string; link?: PublicLink; networkFeeEstimate?: string | null; milestones?: MilestoneRow[]; client?: ClientStats | null; freelancer?: ClientStats; fees?: Fees };
    try {
      res = await fetch(`/api/links/${id}`, { cache: "no-store" });
      body = await res.json();
    } catch {
      setOffline(true);
      return;
    }
    setOffline(false);
    if (!res.ok || !body.link) {
      if (res.status === 404) setError(body.error ?? "Payment not found.");
      return;
    }
    setLink(body.link);
    setEstimate(body.networkFeeEstimate ?? null);
    setMilestones(body.milestones ?? []);
    setClient(body.client ?? null);
    setFreelancer(body.freelancer ?? null);
    setFees(body.fees ?? null);
    setError(null);
  }, [id]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await refresh();
      } finally {
        t = setTimeout(tick, 1500);
      }
    };
    tick();
    return () => clearTimeout(t);
  }, [refresh]);

  return { link, estimate, error, setLink, refresh, milestones, client, freelancer, fees, offline };
}

export async function postJson<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Couldn’t reach Handed. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as T;
}
