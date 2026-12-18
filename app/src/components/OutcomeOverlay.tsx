import { AnimatePresence, motion } from "motion/react";
import { Check, ExternalLink, Fingerprint, ShieldX } from "lucide-react";
import type { Outcome } from "../lib/useVault";
import { config, isLive } from "../lib/config";
import { Button } from "./ui";

export function OutcomeOverlay({ outcome, onClose }: { outcome: Outcome | null; onClose: () => void }) {
  return (
    <AnimatePresence>
      {outcome && (
        <motion.div
          className="absolute inset-0 z-50 grid place-items-center bg-black/50 p-6 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.9, y: 20 }}
            animate={outcome.ok ? { scale: 1, y: 0 } : { scale: 1, y: 0, x: [0, -10, 10, -7, 7, -3, 0] }}
            transition={{ type: "spring", stiffness: 380, damping: 24, x: { duration: 0.45 } }}
            className="w-full rounded-[28px] bg-paper p-6 text-center"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.08, type: "spring", stiffness: 400, damping: 15 }}
              className={`mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full ${outcome.ok ? "bg-matcha text-white" : "bg-shu text-white"}`}
            >
              {outcome.ok ? (
                <Check size={32} strokeWidth={3} />
              ) : outcome.kind === "fingerprint" ? (
                <Fingerprint size={30} strokeWidth={2.2} />
              ) : (
                <ShieldX size={30} strokeWidth={2.5} />
              )}
            </motion.div>
            <h3 className="text-xl font-extrabold">{outcome.title}</h3>
            {outcome.ok ? (
              <>
                {outcome.sub && <p className="mt-1 text-[14px] text-muted">{outcome.sub}</p>}
                {outcome.fingerprint && (
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-matcha-soft px-3 py-1.5 text-[12px] font-semibold text-matcha">
                    <Fingerprint size={14} /> Approved with your fingerprint
                  </div>
                )}
              </>
            ) : outcome.kind === "fingerprint" ? (
              <p className="mt-1 text-[14px] text-muted">{outcome.human}</p>
            ) : (
              <>
                <p className="mt-1 text-[14px] text-muted">{outcome.human}</p>
                <div className="mt-4 rounded-2xl bg-ink p-3 text-left font-mono text-[11.5px] leading-relaxed text-white/85">
                  <div className="text-white/45">// enforced on-chain by the vault contract</div>
                  <div>
                    <span className="text-[#ff8a75]">Error(Contract, #{outcome.code ?? "?"})</span>
                  </div>
                  <div>{outcome.error}</div>
                  <div className="text-white/45">no money moved</div>
                </div>
              </>
            )}
            {outcome.ok && outcome.hash && (
              <a
                href={`${config.explorer}/tx/${outcome.hash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-shu"
              >
                View transaction <ExternalLink size={13} />
              </a>
            )}
            {outcome.ok && !isLive && <p className="mt-3 text-[11px] text-muted">Demo mode · same rules as the contract</p>}
            <Button variant="ink" className="mt-5 w-full" onClick={onClose}>
              {outcome.ok ? "Done" : "Got it"}
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
