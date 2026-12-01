// Read-only: wait until a Studio transaction is decided, then print its outcome. Sends nothing.
//   node scripts/wait-tx.mjs <hash>
const id = process.argv[2];
const DECIDED = ["ACCEPTED", "FINALIZED", "UNDETERMINED", "CANCELED"];
for (let i = 0; i < 240; i++) {
  try {
    const res = await fetch("https://studio.genlayer.com/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [id] }),
      signal: AbortSignal.timeout(30_000),
    });
    const tx = (await res.json()).result;
    if (DECIDED.includes(tx?.status)) {
      const lr = tx.consensus_data?.leader_receipt;
      const first = Array.isArray(lr) ? lr[0] : lr;
      console.log(new Date().toISOString(), tx.status, first?.execution_result, (tx.consensus_history?.consensus_results ?? []).map((r) => r.consensus_round).join(" > "));
      console.log("contract", tx.data?.contract_address ?? tx.to_address ?? tx.recipient);
      process.exit(0);
    }
  } catch {
    // Studio sometimes answers with an error page; ask again later.
  }
  await new Promise((r) => setTimeout(r, 60_000));
}
console.log("still undecided after 4 hours");
process.exit(1);
