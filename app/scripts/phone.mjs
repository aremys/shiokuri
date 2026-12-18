// npm run phone — open the app on your phone with a real fingerprint prompt.
//
// Phones only allow passkeys (fingerprint / face) on https pages, and a phone
// can't reach "localhost" on your laptop. This starts the app and a free
// Cloudflare quick tunnel (a temporary https link to your laptop), then prints
// a QR code to scan. Add `-- --demo` for demo mode. Stop with Ctrl+C. Each run gets a new link, and a passkey
// belongs to its link, so set the fingerprint up again on a new run.
import { spawn } from "node:child_process";
import { Tunnel, bin, install } from "cloudflared";
import qrcode from "qrcode-terminal";

const PORT = 5174; // separate from `npm run dev` (5173) so both can run
// `npm run phone -- --demo` ignores .env.local and runs demo mode (no testnet).
const DEMO = process.argv.includes("--demo");

const vite = spawn("npx", ["vite", "--host", "--port", String(PORT), "--strictPort", "--bypass-lock"], {
  stdio: ["ignore", "pipe", "inherit"],
  // Vite lets variables already in the environment win over .env files.
  env: DEMO ? { ...process.env, VITE_VAULT_ID: "" } : process.env,
});
await new Promise((resolve, reject) => {
  vite.stdout.on("data", (d) => String(d).includes("Local") && resolve());
  vite.on("exit", (c) => reject(new Error(`vite exited (${c})`)));
});

console.log(`\nStarting a secure link for your phone (${DEMO ? "demo mode" : "live testnet vault"})…`);
await install(bin, {});
const tunnel = Tunnel.quick(`http://localhost:${PORT}`);
const url = await new Promise((resolve) => tunnel.once("url", resolve));
await new Promise((resolve) => tunnel.once("connected", resolve));

console.log("\nScan this with your phone camera:\n");
qrcode.generate(url, { small: true });
console.log(`\n  ${url}\n`);
console.log("  On the phone: tap “Set up” on the fingerprint card, then pay something as Mum.");
console.log("  Press Ctrl+C here to stop.\n");

const stop = () => {
  tunnel.stop();
  vite.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
