// On-chain payouts. Runs ONLY on the node box (relay worker or local mode), never in the browser or on Vercel.
// It signs with the hub's own wallet key, the same key file the Fiber node uses. The key is decrypted in
// memory with the node's password file and is never logged, printed or stored anywhere else.
import { ccc } from "@ckb-ccc/core";
import { createDecipheriv, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const NODE_DIR = process.env.HANDED_NODE_DIR ?? "/workspace/handed-node";
const KEY_FILE = process.env.HANDED_HUB_KEY_FILE ?? path.join(NODE_DIR, "hub/ckb/key");
const PW_FILE = process.env.HANDED_HUB_PW_FILE ?? path.join(NODE_DIR, ".pw");
const CKB_RPC = process.env.HANDED_CKB_RPC_URL ?? "https://testnet.ckbapp.dev/";

export const testnet = () => new ccc.ClientPublicTestnet({ url: CKB_RPC });

/** Fiber's key file: version byte 0, 16-byte salt, 12-byte nonce, then AES-256-GCM(scrypt(password)). */
function readHubKey(): string {
  const file = readFileSync(KEY_FILE);
  const password = readFileSync(PW_FILE, "utf8").trim();
  const key = scryptSync(password, file.subarray(1, 17), 32, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const body = file.subarray(29);
  const d = createDecipheriv("aes-256-gcm", key, file.subarray(17, 29));
  d.setAuthTag(body.subarray(body.length - 16));
  const plain = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
  return "0x" + plain.toString("hex");
}

let signer: ccc.SignerCkbPrivateKey | null = null;
export function hubSigner() {
  return (signer ??= new ccc.SignerCkbPrivateKey(testnet(), readHubKey()));
}

export type ChainState = "committed" | "pending" | "rejected" | "unknown";

export async function chainState(txHash: string): Promise<ChainState> {
  const res = await testnet().getTransactionNoCache(txHash);
  if (!res) return "unknown";
  if (res.status === "committed") return "committed";
  if (res.status === "rejected") return "rejected";
  if (res.status === "unknown") return "unknown";
  return "pending";
}

export type Built = { txHash: string; rawTx: string; fee: bigint };

/** Builds and signs one transaction paying "capacity" to the address, with Handed covering the fee. Nothing is broadcast. */
export async function buildPayout(address: string, capacity: bigint): Promise<Built> {
  const s = hubSigner();
  const { script } = await ccc.Address.fromString(address, s.client);
  const tx = ccc.Transaction.from({ outputs: [{ lock: script, capacity }] });
  await tx.completeInputsByCapacity(s);
  await tx.completeFeeBy(s);
  const signed = await s.signTransaction(tx);
  return { txHash: signed.hash(), rawTx: ccc.hexFrom(signed.toBytes()), fee: await signed.getFee(s.client) };
}

/** Broadcasts a saved signed transaction. Sending the same one again is harmless: it has the same hash. */
export async function broadcast(rawTx: string) {
  return testnet().sendTransaction(ccc.Transaction.fromBytes(rawTx));
}
