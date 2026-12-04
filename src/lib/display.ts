// The asset the app currently moves. Switch to "rusd" once testnet RUSD is in the hub.
export type AssetKind = "ckb" | "rusd";
export const ASSET_KIND: AssetKind = "ckb";
export const ASSET_LABEL =
  ASSET_KIND === "ckb" ? "Testnet CKB, stand-in for RUSD" : "Testnet RUSD, demo";
export const TIME_ZONE = "Africa/Lagos";
