// Shiokuri Agent: pays the family's bills, on a leash.
//
// For each bill it calls the merchant, gets 402 Payment Required, asks the
// vault to pay (`agent_pay`), then retries with the transaction hash as proof.
// The agent's key can ONLY call agent_pay; the vault decides if the payment is
// allowed (merchant allow-list + daily cap). If not, nothing moves.
//
//   AGENT_SECRET=S... VAULT_ID=C... MERCHANTS=http://localhost:4021,http://localhost:4022 npm run agent

import { Keypair, contract } from "@stellar/stellar-sdk";
import { cfg, env, CONTRACT_ERRORS, type PaymentRequirements } from "./shared.js";

const agent = Keypair.fromSecret(env("AGENT_SECRET"));
const VAULT = env("VAULT_ID");
const [DATA, POWER] = env("MERCHANTS", "http://localhost:4021,http://localhost:4022").split(",");

// Today's bills. The 3rd should hit the daily cap; the last merchant is not on the allow-list.
const BILLS = [
  { url: `${DATA}/buy/data`, what: "Data bundle" },
  { url: `${POWER}/buy/power`, what: "Electricity token" },
  { url: `${DATA}/buy/data`, what: "Extra data bundle" },
  ...(process.env.ROGUE_MERCHANT ? [{ url: `${process.env.ROGUE_MERCHANT}/buy/data`, what: "Rogue merchant" }] : []),
];

const c = { dim: "\x1b[2m", ok: "\x1b[32m", bad: "\x1b[31m", pay: "\x1b[33m", end: "\x1b[0m" };

async function vaultClient() {
  const { signTransaction } = contract.basicNodeSigner(agent, cfg.passphrase);
  return (await contract.Client.from({
    contractId: VAULT,
    rpcUrl: cfg.rpcUrl,
    networkPassphrase: cfg.passphrase,
    publicKey: agent.publicKey(),
    signTransaction,
  })) as any;
}

async function payBill(vault: any, url: string, what: string) {
  console.log(`${c.dim}→ GET ${url}  (${what})${c.end}`);
  const first = await fetch(url);
  if (first.status !== 402) {
    console.log(`  unexpected ${first.status}`);
    return;
  }
  const reqs = (await first.json()) as PaymentRequirements;
  const offer = reqs.accepts[0];
  console.log(`${c.pay}← 402 Payment Required · ${Number(offer.maxAmountRequired) / 1e7} USDC to ${offer.payTo.slice(0, 6)}…${c.end}`);

  let hash: string | undefined;
  try {
    const tx = await vault.agent_pay({ merchant: offer.payTo, amount: BigInt(offer.maxAmountRequired) });
    const sent = await tx.signAndSend();
    hash = sent.sendTransactionResponse?.hash;
    console.log(`${c.ok}  ✓ vault.agent_pay confirmed · ${cfg.explorer}/tx/${hash}${c.end}`);
  } catch (e) {
    const m = String((e as Error).message).match(/Error\(Contract, #(\d+)\)/);
    const why = m ? CONTRACT_ERRORS[Number(m[1])] ?? `contract error #${m[1]}` : (e as Error).message.split("\n")[0];
    console.log(`${c.bad}  ✕ vault refused: ${why} — no money moved${c.end}`);
    return;
  }

  const second = await fetch(url, { headers: { "x-payment": hash! } });
  const body = await second.json();
  console.log(second.ok ? `${c.ok}← 200 OK · ${body.delivered}${c.end}` : `${c.bad}← ${second.status} ${body.error}${c.end}`);
}

export async function runAgent() {
  const vault = await vaultClient();
  console.log(`Shiokuri Agent ${agent.publicKey().slice(0, 6)}… · vault ${VAULT.slice(0, 6)}…\n`);
  for (const b of BILLS) {
    await payBill(vault, b.url, b.what);
    console.log();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await runAgent();
