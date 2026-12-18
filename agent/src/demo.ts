// One command for the full agent demo on testnet:
// two allow-listed merchants, one rogue merchant, and the agent paying bills.
//   npm run demo     (reads .env written by scripts/deploy.sh)
import type { Server } from "node:http";
import { env } from "./shared.js";

process.env.MERCHANTS ??= "http://localhost:4021,http://localhost:4022";
process.env.ROGUE_MERCHANT ??= "http://localhost:4023";

const { startMerchant } = await import("./merchant.js");
const servers: Server[] = [
  startMerchant("DataPlug", 4021, env("DATAPLUG_ADDRESS")),
  startMerchant("PowerHub", 4022, env("POWERHUB_ADDRESS")),
  startMerchant("LuckyBet247 (not allow-listed)", 4023, env("ROGUE_ADDRESS")),
];
await new Promise((r) => setTimeout(r, 300));
console.log();

const { runAgent } = await import("./agent.js");
await runAgent();
servers.forEach((s) => s.close());
