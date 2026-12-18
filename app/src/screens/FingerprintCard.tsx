import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Fingerprint } from "lucide-react";
import { isLive, passkeysEnabled } from "../lib/config";
import { fingerprintAvailable, hasFingerprint, setupFingerprint } from "../lib/fingerprint";
import { createPasskeyWallet, storedPasskeyWallet } from "../lib/passkey";
import { Button } from "../components/ui";
import { NAMES } from "../lib/people";

/** Plain-language reason for a failed passkey setup, plus the raw message. */
function explain(e: unknown): string {
  const err = e as { name?: string; message?: string };
  const raw = `${err?.name ?? "Error"}: ${err?.message ?? String(e)}`;
  if (err?.name === "NotAllowedError") return `The fingerprint prompt was closed or timed out. Try again and finish it. (${raw})`;
  if (err?.name === "SecurityError") return `This page isn't secure enough for passkeys. Open it on localhost or an https link. (${raw})`;
  if (err?.name === "InvalidStateError") return `A passkey for this app already exists on this device. (${raw})`;
  return raw;
}

/**
 * Demo: one tap registers a passkey on this device; every Mum payment then
 * asks for her fingerprint.
 * Live: creates Mum's Stellar smart account secured by that passkey, and shows
 * the command to deploy the vault with it.
 */
export function FingerprintCard({ beneficiary }: { beneficiary?: string }) {
  const [state, setState] = useState<"hidden" | "offer" | "busy" | "done" | "error">("hidden");
  const [wallet, setWallet] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (async () => {
      if (!(await fingerprintAvailable())) return;
      if (isLive) {
        if (!passkeysEnabled) return;
        const w = await storedPasskeyWallet();
        if (w && beneficiary === w) return; // already in use by the vault
        setWallet(w);
        setState(w ? "done" : "offer");
      } else setState(hasFingerprint() ? "hidden" : "offer");
    })();
  }, [beneficiary]);

  async function setup() {
    setState("busy");
    setError("");
    try {
      if (isLive) setWallet(await createPasskeyWallet(NAMES.mum));
      else await setupFingerprint(true);
      setState(isLive ? "done" : "hidden");
    } catch (e) {
      console.error("Fingerprint setup failed", e);
      setError(explain((e as { cause?: unknown })?.cause ?? e));
      setState("error");
    }
  }

  const cmd = wallet ? `MUM_ADDRESS=${wallet} ./scripts/deploy-grow.sh` : "";

  return (
    <AnimatePresence>
      {state !== "hidden" && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          <div className="mt-3 rounded-[22px] bg-paper p-4 ring-1 ring-line/80">
            <div className="flex items-start gap-3.5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-ink text-white">
                <Fingerprint size={22} />
              </span>
              <div className="flex-1">
                <p className="text-[15px] font-semibold leading-snug">
                  {state === "done" ? "Your fingerprint wallet is ready" : "Approve payments with your fingerprint"}
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">
                  {state === "done"
                    ? "Run this once on the laptop so the vault uses it."
                    : isLive
                      ? "Creates your Stellar wallet. No seed phrase, no XLM needed."
                      : "Nothing leaves your vault without your touch."}
                </p>
              </div>
            </div>

            {state === "error" && (
              <p className="mt-3 rounded-2xl bg-shu-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-shu">
                Setup didn't finish. {error}
              </p>
            )}

            {state === "done" && wallet ? (
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(cmd);
                  setCopied(true);
                }}
                className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-washi p-3 text-left font-mono text-[11.5px] text-ink"
              >
                <span className="flex-1 break-all">{cmd}</span>
                {copied ? <Check size={15} className="text-matcha" /> : <Copy size={15} className="text-muted" />}
              </button>
            ) : (
              <Button size="md" icon={Fingerprint} className="mt-3.5 w-full" loading={state === "busy"} onClick={setup}>
                {state === "busy" ? "Waiting for your fingerprint" : state === "error" ? "Try again" : "Set up fingerprint"}
              </Button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
