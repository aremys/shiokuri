// For the person receiving money: make a wallet secured by their fingerprint
// (a passkey smart account) and get the address to send to the sender.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Copy, Fingerprint, Share2, X } from "lucide-react";
import { createPasskeyWallet, storedPasskeyWallet } from "../lib/passkey";
import { fingerprintAvailable } from "../lib/fingerprint";
import { Button } from "../components/ui";
import { Seal } from "../components/Seal";

export function Receive({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canFinger, setCanFinger] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    storedPasskeyWallet().then((w) => w && setAddress(w));
    fingerprintAvailable().then(setCanFinger);
  }, []);

  async function make() {
    setBusy(true);
    setError("");
    try {
      setAddress(await createPasskeyWallet(name.trim() || "Shiokuri"));
    } catch (e) {
      const err = e as { name?: string; message?: string };
      setError(err?.name === "NotAllowedError" ? "The fingerprint prompt was closed. Try again and finish it." : `${err?.name ?? "Error"}: ${err?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  const message = `My Shiokuri address: ${address}`;

  return (
    <motion.div className="absolute inset-0 z-[55] flex flex-col bg-washi" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <header className="flex justify-end px-4 pb-2 pt-[max(env(safe-area-inset-top),16px)] lg:pt-6">
        <button onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-paper ring-1 ring-line">
          <X size={19} />
        </button>
      </header>
      <div className="no-scrollbar flex-1 overflow-y-auto px-6 pb-10">
        <div className="mt-4">
          <Seal kind={address ? "approved" : "finger"} size={80} />
        </div>
        {!address ? (
          <>
            <h2 className="mt-6 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Get your address to receive money</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              This makes a wallet that only your fingerprint can use. There's nothing to install and no password or seed phrase to remember.
            </p>
            <label className="mt-6 block">
              <span className="mb-1.5 block text-[14px] font-semibold">Your name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Mama Ada"
                className="h-12 w-full rounded-[14px] bg-paper px-4 text-[15px] ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-ink"
              />
            </label>
            {canFinger === false && (
              <p className="mt-4 rounded-[16px] bg-shu-soft p-3.5 text-[13px] leading-snug text-shu">
                This browser can't use a fingerprint here. Open the link on your phone, in Chrome or Safari.
              </p>
            )}
            {error && <p className="mt-4 break-words rounded-[16px] bg-shu-soft p-3.5 text-[13px] leading-snug text-shu">{error}</p>}
            <Button className="mt-6 w-full" icon={Fingerprint} loading={busy} disabled={canFinger === false} onClick={make}>
              {busy ? "Waiting for your fingerprint" : "Create my fingerprint wallet"}
            </Button>
            <p className="mt-3 text-center text-[12.5px] text-muted">Stellar testnet. Fees are paid for you.</p>
          </>
        ) : (
          <>
            <h2 className="mt-6 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">This is your address</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">Send it to the person sending you money. They'll put it in your vault.</p>
            <p className="mt-5 break-all rounded-[18px] bg-paper p-4 font-mono text-[13px] leading-relaxed ring-1 ring-line">{address}</p>
            <div className="mt-4 grid gap-2">
              {"share" in navigator && (
                <Button icon={Share2} className="w-full" onClick={() => navigator.share({ text: message }).catch(() => {})}>
                  Send it
                </Button>
              )}
              <Button
                variant="outline"
                icon={copied ? Check : Copy}
                className="w-full"
                onClick={() => {
                  navigator.clipboard?.writeText(address);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy address"}
              </Button>
            </div>
            <p className="mt-5 text-[13px] leading-snug text-muted">Keep using this phone. Your fingerprint wallet lives on it.</p>
          </>
        )}
      </div>
    </motion.div>
  );
}
