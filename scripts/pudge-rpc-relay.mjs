import http from "node:http";

const upstreamUrl = "https://testnet.ckbapp.dev/";
const host = process.env.TWILLBY_RELAY_HOST;
const port = Number(process.env.TWILLBY_RELAY_PORT ?? "18116");
const allowedMethods = new Set([
  "get_blockchain_info",
  "get_consensus",
  "get_block_by_number",
  "get_block",
  "get_block_hash",
  "get_current_epoch",
  "get_epoch_by_number",
  "get_tip_block_number",
  "get_tip_header",
  "get_block_median_time",
  "get_indexer_tip",
  "get_header",
  "get_header_by_number",
  "get_cells",
  "get_cells_capacity",
  "get_live_cell",
  "get_transaction",
  "get_transactions",
  "get_transaction_proof",
  "estimate_cycles",
  "dry_run_transaction",
  "send_transaction",
]);

if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Set TWILLBY_RELAY_HOST to the Windows WSL virtual adapter IPv4 address.");
  process.exit(2);
}

const server = http.createServer((request, response) => {
  if (request.method !== "POST" || request.url !== "/") {
    response.writeHead(404).end();
    return;
  }

  const chunks = [];
  let size = 0;
  request.on("data", (chunk) => {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) {
      response.writeHead(413).end();
      request.destroy();
      return;
    }
    chunks.push(chunk);
  });
  request.on("end", () => {
    let rpc;
    try {
      rpc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (rpc && typeof rpc.method === "string") {
      console.log(`Pudge RPC incoming method=${rpc.method}`);
    }
    if (!rpc || typeof rpc.method !== "string" || !allowedMethods.has(rpc.method)) {
      console.error(`Pudge RPC blocked method=${rpc?.method ?? "invalid"}`);
      response.writeHead(403, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "RPC method is not allowed by the local Pudge relay" }));
      return;
    }
    if (rpc.method === "get_cells" || rpc.method === "get_cells_capacity") {
      console.log(`Pudge RPC request ${rpc.method}: ${JSON.stringify(rpc.params)}`);
    }

    void (async () => {
      try {
        const upstream = await fetch(upstreamUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(rpc),
          signal: AbortSignal.timeout(60_000),
        });
        const payload = Buffer.from(await upstream.arrayBuffer());
        if (rpc.method === "get_cells" || rpc.method === "get_cells_capacity") {
          console.log(`Pudge RPC response ${rpc.method}: status=${upstream.status} content-type=${upstream.headers.get("content-type")} body=${payload.toString("utf8", 0, 3000)}`);
        } else {
          console.log(`Pudge RPC response ${rpc.method}: status=${upstream.status} content-type=${upstream.headers.get("content-type")} body=${payload.toString("utf8", 0, 300)}`);
        }
        if (payload.length > 8 * 1024 * 1024) {
          response.writeHead(502).end();
          return;
        }
        response.writeHead(upstream.status, {
          "content-type": upstream.headers.get("content-type") ?? "application/json",
        });
        response.end(payload);
      } catch (error) {
        console.error(`Pudge RPC upstream failed for ${rpc.method}: ${error.message}`);
        if (!response.headersSent) response.writeHead(502, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "Pudge RPC upstream request failed" }));
      }
    })();
  });
});

server.listen(port, host, () => {
  console.log(`Pudge RPC relay listening on ${host}:${port}; upstream https://testnet.ckbapp.dev`);
});
