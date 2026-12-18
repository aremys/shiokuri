import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Fingerprint } from "lucide-react";
import { isLive, passkeysEnabled } from "../lib/config";
import { fingerprintAvailable, hasFingerprint, setupFingerprint } from "../lib/fingerprint";
import { createPasskeyWallet, storedPasskeyWallet } from "../lib/passkey";

/**
 * Demo: one tap registers a passkey on this device; every Mum payment then
 * asks for her fingerprint.
 * Live: creates Mum's Stellar smart account secured by that passkey, and shows
 * the address to deploy the vault with (MUM_ADDRESS=C... ./scripts/deploy-grow.sh).
 */
export function FingerprintCard({ beneficiary }: { beneficiary?: string }) {
  const [state, setState] = useState<"hidden" | "offer" | "busy" | "done" | "error">("hidden");
  const [wallet, setWallet] = useState<string | null>(null);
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
    try {
      if (isLive) setWallet(await createPasskeyWallet("Mama Ada"));
      else await setupFingerprint();
      setState(isLive ? "done" : "hidden");
    } catch {
      setState("error");
    }
  }

  return (
    <AnimatePresence>
      {state !== "hidden" && (
        <motion.div
          initial={{ opacity: 0, y: -8, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: -8, height: 0 }}
          className="mt-3 overflow-hidden rounded-3xl border border-line bg-paper p-4"
        >
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white">
              <Fingerprint size={22} />
            </div>
            <div className="flex-1">
              <div className="text-[14px] font-bold">{state === "done" ? "Fingerprint wallet ready" : "Protect payments with your fingerprint"}</div>
              <div className="text-[12px] text-muted">
                {state === "done"
                  ? "Deploy the vault with this as Mum's address"
                  : state === "error"
                    ? "That didn't work. Try again?"
                    : isLive
                      ? "Creates your Stellar wallet. No seed phrase, no XLM."
                      : "Nothing moves without your touch."}
              </div>
            </div>
            {state !== "done" && (
              <button onClick={setup} disabled={state === "busy"} className="rounded-xl bg-shu px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-60">
                {state === "busy" ? "…" : "Set up"}
              </button>
            )}
          </div>
          {state === "done" && wallet && (
            <button
              onClick={() => {
                navigator.clipboard?.writeText(`MUM_ADDRESS=${wallet} ./scripts/deploy-grow.sh`);
                setCopied(true);
              }}
              className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-washi p-3 text-left font-mono text-[11px] text-ink"
            >
              <span className="flex-1 break-all">MUM_ADDRESS={wallet} ./scripts/deploy-grow.sh</span>
              {copied ? <Check size={14} className="text-matcha" /> : <Copy size={14} className="text-muted" />}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
