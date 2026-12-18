// A bill-paying merchant that speaks x402: it answers 402 Payment Required with
// what it wants, then serves the goods once the buyer proves payment.
//
// Twist for Shiokuri: the payer is the family VAULT, not the agent's own wallet.
// The agent asks the vault to pay (`agent_pay`), so the leash is enforced
// on-chain. The merchant verifies the proof by reading the vault's
// `agent_paid` event from the transaction on Stellar.
//

import { createServer } from "node:http";
import { StrKey, rpc, scValToNative } from "@stellar/stellar-sdk";
import { cfg, env, toUnits, type PaymentRequirements } from "./shared.js";


const CATALOG: Record<string, { what: string; usd: number }> = {
  data: { what: "10GB data bundle", usd: 2 },
  power: { what: "Prepaid electricity token", usd: 2 },
};

export function startMerchant(NAME: string, PORT: number, PAY_TO: string) {
const TOKEN = env("TOKEN_ID");
const VAULT = env("VAULT_ID");
const server = new rpc.Server(cfg.rpcUrl);
const used = new Set<string>(); // each payment proof works once

async function verify(hash: string, minUnits: bigint): Promise<string | null> {
  if (used.has(hash)) return "payment already used";
  const tx = await server.getTransaction(hash);
  if (tx.status !== rpc.Api.GetTransactionStatus.SUCCESS) return `transaction ${tx.status}`;
  for (const group of tx.events?.contractEventsXdr ?? []) {
    for (const ev of group) {
      // Only trust events emitted by the vault contract itself.
      if (!ev.contractId || StrKey.encodeContract(Buffer.from(ev.contractId.toBytes())) !== VAULT) continue;
      const body = ev.body.v0;
      const topics = body.topics.map((t) => scValToNative(t));
      // agent_paid event: topics [ "agent_paid", merchant ], data [amount, spent_today]
      if (topics[0] !== "agent_paid" || topics[1] !== PAY_TO) continue;
      const [amount] = scValToNative(body.data) as bigint[];
      if (BigInt(amount) >= minUnits) {
        used.add(hash);
        return null;
      }
      return "paid too little";
    }
  }
  return "no vault payment to this merchant in that transaction";
}

return createServer(async (req, res) => {
  const item = (req.url ?? "").split("/").pop() ?? "";
  const product = CATALOG[item];
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body, null, 2));
  };
  if (!product) return send(404, { error: "unknown item", items: Object.keys(CATALOG) });

  const units = toUnits(product.usd);
  const proof = req.headers["x-payment"];
  if (!proof) {
    const reqs: PaymentRequirements = {
      x402Version: 1,
      accepts: [
        {
          scheme: "shiokuri-vault",
          network: "stellar-testnet",
          payTo: PAY_TO,
          maxAmountRequired: units.toString(),
          asset: TOKEN,
          resource: req.url ?? "",
          description: `${NAME}: ${product.what}`,
        },
      ],
    };
    return send(402, reqs);
  }

  try {
    const problem = await verify(String(proof), units);
    if (problem) return send(402, { error: problem });
    send(200, { ok: true, delivered: product.what, receipt: String(proof) });
  } catch (e) {
    send(502, { error: `could not verify payment: ${(e as Error).message}` });
  }
}).listen(PORT, () => console.log(`${NAME} (x402) on http://localhost:${PORT}  — items: ${Object.keys(CATALOG).join(", ")}`));
}

// Run standalone: MERCHANT_NAME=DataPlug PORT=4021 MERCHANT_ADDRESS=G... npm run merchant
if (import.meta.url === `file://${process.argv[1]}`) {
  startMerchant(env("MERCHANT_NAME", "DataPlug"), Number(env("PORT", "4021")), env("MERCHANT_ADDRESS"));
}
