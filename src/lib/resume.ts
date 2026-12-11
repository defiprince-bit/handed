// Re-opening an existing account in a new browser. The KeyWay wallet signs a one-time message, the server checks
// the signature and that the public key owns the saved wallet address, then points this browser at that account.
import { ccc } from "@ckb-ccc/core";

export const resumeMessage = (nonce: string) => `Sign in to Handed. One-time code: ${nonce}`;

/** True when `signature` over `message` was made by `publicKey`, and that key owns `address`. */
export async function provesWallet(o: { message: string; signature: string; publicKey: string; address: string }) {
  const ok = await ccc.Signer.verifyMessage(o.message, {
    signature: o.signature,
    identity: o.publicKey,
    signType: ccc.SignerSignType.CkbSecp256k1,
  }).catch(() => false);
  if (!ok) return false;
  const client = o.address.startsWith("ckb1") ? new ccc.ClientPublicMainnet() : new ccc.ClientPublicTestnet();
  const { script } = await ccc.Address.fromString(o.address, client);
  const keyHash = ccc.hashCkb(ccc.bytesFrom(o.publicKey)).slice(2, 42);
  // Plain secp256k1 locks use the key hash as args; Omnilock puts it after a one-byte flag.
  return script.args.toLowerCase().includes(keyHash.toLowerCase());
}
