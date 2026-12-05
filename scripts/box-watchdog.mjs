// Keeps hub and test payer connected to the official testnet peers (nodes don't reconnect by themselves).
// Peers are connected by IP because this box's DNS returns fake IPs for *.fiber.channel.
const nodes = {
  hub: { port: 8227, peers: [["0291a6576bd5a94bd74b27080a48340875338fff9f6d6361fe6b8db8d0d1912fcc", "/ip4/18.163.221.211/tcp/8119"], ["02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71", "/ip4/18.162.235.225/tcp/8119"]] },
  payer: { port: 8237, peers: [["02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71", "/ip4/18.162.235.225/tcp/8119"]] },
};
const rpc = async (port, method, params = []) => {
  const r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) });
  return r.json();
};
const log = (m) => console.log(new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos" }) + " WAT " + m);
async function once() {
  for (const [name, n] of Object.entries(nodes)) {
    try {
      const have = new Set(((await rpc(n.port, "list_peers")).result?.peers ?? []).map((p) => p.pubkey));
      for (const [pk, addr] of n.peers) {
        if (have.has(pk)) continue;
        const r = await rpc(n.port, "connect_peer", [{ address: addr }]);
        log(`${name}: reconnect ${pk.slice(0, 8)} ${r.error ? "ERR " + r.error.message : "ok"}`);
      }
    } catch (e) { log(`${name}: ${e.message}`); }
  }
}
log("watchdog started");
for (;;) { await once(); await new Promise((r) => setTimeout(r, 20000)); }
