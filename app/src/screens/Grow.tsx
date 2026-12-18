import { useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Leaf, Sprout } from "lucide-react";
import type { Pot, VaultState } from "../lib/types";
import { DEMO_APY } from "../lib/demoVault";
import { isLive } from "../lib/config";
import { ngn } from "../lib/format";
import { Badge, Button, Ticker, cn } from "../components/ui";

const WEEK = 7 * 86400;
const fmtDate = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });

/** The grow row inside the school pot card. */
export function GrowRow({ pot, s, onStart, onStop, busy }: { pot: Pot; s: VaultState; onStart: () => void; onStop: () => void; busy: boolean }) {
  const growing = pot.supplied > 0;
  const earned = s.growth[pot.name] ?? 0;

  if (!s.yieldPool || !pot.due) return null;
  const tooLate = Date.now() / 1000 + WEEK >= pot.due;
  const homeBy = pot.due - WEEK;

  if (!growing)
    return (
      <button
        disabled={tooLate}
        onClick={onStart}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#cfe5d7] bg-matcha-soft/50 p-3 text-left disabled:opacity-50"
      >
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-matcha">
          <Sprout size={18} />
        </div>
        <div className="flex-1">
          <div className="text-[13px] font-bold text-ink">Grow while it waits</div>
          <div className="text-[11.5px] text-muted">
            {tooLate ? "Too close to the due date" : `Optional · fees due ${fmtDate(pot.due)}`}
          </div>
        </div>
        <span className="text-[12px] font-semibold text-matcha">Learn more</span>
      </button>
    );

  return (
    <div className="mt-3 rounded-2xl bg-matcha-soft p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[13px] font-bold text-matcha">
          <Leaf size={15} /> Growing
        </div>
        <Badge tone="matcha">Variable rate</Badge>
      </div>
      <div className="mt-1.5 flex items-end justify-between">
        <div>
          <div className="text-[11px] text-muted">Earned so far</div>
          <div className="text-[20px] font-extrabold text-matcha">
            +<Ticker value={earned} format={ngn} />
          </div>
        </div>
        <div className="text-right text-[11px] text-muted">
          Comes home by
          <div className="font-semibold text-ink">{fmtDate(homeBy)}</div>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[11px] text-muted">{isLive ? "Lent to a Blend pool on Stellar" : "Demo: 1 second = 1 day"}</span>
        <button onClick={onStop} disabled={busy} className="text-[12px] font-semibold text-shu">
          Stop growing
        </button>
      </div>
    </div>
  );
}

/** The risk sheet Mum must read and accept before anything moves. */
export function GrowRisks({ pot, busy, onConfirm }: { pot: Pot; busy: boolean; onConfirm: () => void }) {
  const [ok, setOk] = useState(false);
  const days = Math.max(0, (pot.due - WEEK - Date.now() / 1000) / 86400);
  const estimate = pot.balance * DEMO_APY * (days / 365);

  const RISKS = [
    {
      t: "Your school fees are lent out",
      d: "The money goes to Blend, a lending pool on Stellar. People borrow from it and pay interest. That interest is the growth.",
    },
    {
      t: "The rate is not fixed",
      d: "It's around 5% a year today, but it changes every day with how much people borrow. It can fall close to zero.",
    },
    {
      t: "You could lose some of it",
      d: "Lending pools can be hacked or go wrong. In February 2026 a Blend pool lost $10.97m to price manipulation. If that happens again, part of the school fees could be lost.",
    },
    {
      t: "Taking it out can be slow",
      d: "It comes home by itself 7 days before fees are due, and you can stop any time. But if many people are borrowing, getting it back can be delayed.",
    },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 rounded-2xl bg-matcha-soft p-3">
        <Sprout className="text-matcha" size={22} />
        <div className="text-[13px] leading-snug">
          At today's rate, <b>{ngn(pot.balance)}</b> could earn about <b className="text-matcha">{ngn(estimate)}</b> before it comes home.{" "}
          <span className="text-muted">Not guaranteed.</span>
        </div>
      </div>

      <div className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-shu">
        <AlertTriangle size={14} /> Read before you choose
      </div>
      <div className="space-y-2.5">
        {RISKS.map((r, i) => (
          <motion.div
            key={r.t}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i }}
            className="rounded-2xl border border-line p-3"
          >
            <div className="text-[13.5px] font-bold">{r.t}</div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-muted">{r.d}</div>
          </motion.div>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-muted">Interest goes to your daily upkeep. School fees still only go to the school.</p>

      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-washi p-3">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#e5482f]" />
        <span className="text-[13px] font-semibold leading-snug">I understand the rate can change and the school fees could lose value.</span>
      </label>

      <Button className={cn("mt-4 w-full", !ok && "opacity-40")} disabled={!ok} loading={busy} onClick={onConfirm}>
        <Sprout size={17} /> Grow my school pot
      </Button>
      <p className="mt-2 text-center text-[11px] text-muted">You can stop any time.</p>
    </div>
  );
}
