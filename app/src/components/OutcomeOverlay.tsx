// The moment a rule decides. The rule's own seal stamps down on the card.
import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ExternalLink, Fingerprint } from "lucide-react";
import type { Outcome } from "../lib/useVault";
import { config, isLive } from "../lib/config";
import { Button, haptic } from "./ui";
import { Seal, SEALS, sealForError, type SealKind } from "./Seal";

export function OutcomeOverlay({ outcome, onClose }: { outcome: Outcome | null; onClose: () => void }) {
  const seal: SealKind | null = !outcome ? null : outcome.ok ? "approved" : outcome.kind === "fingerprint" ? "finger" : sealForError(outcome.code);

  useEffect(() => {
    if (!outcome) return;
    const t = setTimeout(() => haptic(outcome.ok ? [12, 40, 12] : [40, 60, 90]), 260);
    return () => clearTimeout(t);
  }, [outcome]);

  return (
    <AnimatePresence>
      {outcome && seal && (
        <motion.div
          className="absolute inset-0 z-50 grid place-items-center bg-[#141414]/55 p-5 backdrop-blur-[3px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ y: 24, scale: 0.96 }}
            animate={outcome.ok ? { y: 0, scale: 1 } : { y: 0, scale: 1, x: [0, 0, -9, 8, -5, 3, 0] }}
            transition={{ type: "spring", stiffness: 380, damping: 26, x: { duration: 0.5, delay: 0.22 } }}
            className="relative w-full overflow-hidden rounded-[30px] bg-paper px-6 pb-6 pt-8"
          >
            {/* the stamp */}
            <div className="relative mx-auto grid h-[120px] w-[120px] place-items-center">
              <motion.div
                className="absolute inset-0 rounded-full"
                style={{ background: seal === "approved" || seal === "grow" ? "rgba(47,138,87,.12)" : "rgba(229,72,47,.12)" }}
                initial={{ scale: 0.2, opacity: 0 }}
                animate={{ scale: [0.2, 1.35, 1.2], opacity: [0, 0.9, 0] }}
                transition={{ duration: 0.7, delay: 0.22, times: [0, 0.4, 1] }}
              />
              <motion.div
                initial={{ scale: 2.6, rotate: -28, opacity: 0, filter: "blur(6px)" }}
                animate={{ scale: 1, rotate: 0, opacity: 1, filter: "blur(0px)" }}
                transition={{ type: "spring", stiffness: 520, damping: 22, mass: 0.9, delay: 0.05 }}
              >
                <Seal kind={seal} size={112} tilt={-10} />
              </motion.div>
            </div>

            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="mt-4 text-center">
              {outcome.ok ? (
                <>
                  <h3 className="text-[24px] font-bold tracking-tight">{outcome.title}</h3>
                  {outcome.sub && <p className="mx-auto mt-1.5 max-w-[30ch] text-[15px] leading-snug text-muted">{outcome.sub}</p>}
                  {outcome.fingerprint && (
                    <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-matcha-soft px-3.5 py-2 text-[13px] font-semibold text-matcha">
                      <Fingerprint size={15} /> Approved with your fingerprint
                    </div>
                  )}
                  {outcome.hash && (
                    <a href={`${config.explorer}/tx/${outcome.hash}`} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-1 text-[14px] font-semibold text-shu">
                      See it on Stellar <ExternalLink size={14} />
                    </a>
                  )}
                </>
              ) : outcome.kind === "fingerprint" ? (
                <>
                  <h3 className="text-[24px] font-bold tracking-tight">Not approved</h3>
                  <p className="mx-auto mt-1.5 max-w-[30ch] text-[15px] leading-snug text-muted">{outcome.human}</p>
                </>
              ) : outcome.code === undefined ? (
                <>
                  <h3 className="text-[24px] font-bold tracking-tight">Didn't go through</h3>
                  <p className="mx-auto mt-1.5 max-w-[32ch] break-words text-[15px] leading-snug text-muted">{outcome.human}</p>
                  <p className="mt-2 text-[14px] text-muted">No money moved.</p>
                </>
              ) : (
                <>
                  <p className="text-[14px] font-semibold text-shu">Refused by the {SEALS[seal].name.toLowerCase()} rule</p>
                  <h3 className="mt-1 text-[24px] font-bold leading-tight tracking-tight">{outcome.human}</h3>
                  <p className="mt-2 text-[14px] text-muted">No money moved.</p>
                  <div className="mt-4 rounded-2xl bg-washi px-4 py-3 text-left text-[12.5px] leading-relaxed text-muted">
                    The vault contract on Stellar answered <span className="font-semibold text-ink">{outcome.error}</span>
                    {outcome.code !== undefined && <> (error {outcome.code})</>}.{isLive ? " The transaction was never sent." : " Same rule, same answer as on-chain."}
                  </div>
                </>
              )}
            </motion.div>

            <Button variant="ink" className="mt-6 w-full" onClick={onClose}>
              {outcome.ok ? "Done" : "Got it"}
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
