// The asset the app moves. Testnet CKB today, labelled as a stand-in; set
// NEXT_PUBLIC_HANDED_ASSET=rusd (plus the RUSD_* vars, see .env.example) once testnet
// RUSD is in the hub. Both assets use 8 decimals, so amounts need no conversion.
export type AssetKind = "ckb" | "rusd";
export const ASSET_KIND: AssetKind = process.env.NEXT_PUBLIC_HANDED_ASSET === "rusd" ? "rusd" : "ckb";
export const ASSET_LABEL =
  ASSET_KIND === "ckb" ? "Testnet CKB, stand-in for RUSD" : "Testnet RUSD, demo";
export const TIME_ZONE = "Africa/Lagos";
