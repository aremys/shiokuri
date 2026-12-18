import { useState } from "react";
import { motion } from "motion/react";
import { Check, Sprout } from "lucide-react";
import type { Pot, VaultState } from "../lib/types";
import { DEMO_APY } from "../lib/demoVault";
import { isLive } from "../lib/config";
import { ngn } from "../lib/format";
import { Button, Ticker, cn, haptic } from "../components/ui";
import { Seal } from "../components/Seal";

const WEEK = 7 * 86400;
export const fmtDate = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });

/** The grow line inside the school fees card. */
export function GrowRow({ pot, s, onStart, onStop, busy }: { pot: Pot; s: VaultState; onStart: () => void; onStop: () => void; busy: boolean }) {
  if (!s.yieldPool || !pot.due) return null;
  const growing = pot.supplied > 0;
  const earned = s.growth[pot.name] ?? 0;
  const tooLate = Date.now() / 1000 + WEEK >= pot.due;

  if (!growing)
    return (
      <motion.button
        whileTap={{ scale: 0.985 }}
        disabled={tooLate}
        onClick={() => (haptic(), onStart())}
        className="mt-4 flex w-full items-center gap-3 rounded-[18px] bg-matcha-soft/70 p-3.5 text-left ring-1 ring-[#cfe5d7] disabled:opacity-50"
      >
        <Seal kind="grow" size={38} />
        <span className="flex-1">
          <span className="block text-[15px] font-semibold">Grow it while it waits</span>
          <span className="block text-[13px] leading-snug text-muted">{tooLate ? "Too close to the due date to start" : "Optional. Read the risks first."}</span>
        </span>
        <span className="text-[14px] font-semibold text-matcha">Learn more</span>
      </motion.button>
    );

  return (
    <div className="mt-4 rounded-[18px] bg-matcha-soft p-4">
      <div className="flex items-center gap-3">
        <motion.span animate={{ rotate: [-8, -4, -8] }} transition={{ repeat: Infinity, duration: 3 }}>
          <Seal kind="grow" size={38} />
        </motion.span>
        <div className="flex-1">
          <p className="text-[13px] text-muted">Growing. Earned so far</p>
          <p className="text-[22px] font-extrabold leading-tight text-matcha">
            +<Ticker value={earned} format={ngn} />
          </p>
        </div>
        <Button size="sm" variant="outline" loading={busy} onClick={onStop}>
          Bring it home
        </Button>
      </div>
      <p className="mt-2.5 text-[12.5px] leading-snug text-muted">
        Comes home by itself on {fmtDate(pot.due - WEEK)}, 7 days before fees are due. {isLive ? "Lent to a Blend pool on Stellar." : "Demo: 1 second is 1 day."}
      </p>
    </div>
  );
}

const RISKS = [
  { t: "Your school fees are lent out", d: "The money goes to Blend, a lending pool on Stellar. People borrow from it and pay interest. That interest is the growth." },
  { t: "The rate is not fixed", d: "It's around 5% a year today, but it changes every day with how much people borrow. It can fall close to zero." },
  { t: "You could lose some of it", d: "Lending pools can be hacked or go wrong. In February 2026 a Blend pool lost $10.97m to price manipulation. If that happens again, part of the school fees could be lost." },
  { t: "Taking it out can be slow", d: "It comes home by itself 7 days before fees are due, and you can stop any time. If many people are borrowing, getting it back can be delayed." },
];

/** What Mum reads and accepts before anything moves. */
export function GrowRisks({ pot, busy, onConfirm }: { pot: Pot; busy: boolean; onConfirm: () => void }) {
  const [ok, setOk] = useState(false);
  const days = Math.max(0, (pot.due - WEEK - Date.now() / 1000) / 86400);
  const estimate = pot.balance * DEMO_APY * (days / 365);

  return (
    <div>
      <div className="rounded-[20px] bg-matcha-soft p-4">
        <p className="text-[13px] text-muted">At today's rate, {ngn(pot.balance)} could earn about</p>
        <p className="mt-0.5 text-[30px] font-extrabold leading-tight text-matcha">
          <span className="num">+{ngn(estimate)}</span>
        </p>
        <p className="text-[13px] text-muted">before it comes home on {fmtDate(pot.due - WEEK)}. Not guaranteed.</p>
      </div>

      <h4 className="mb-2.5 mt-6 text-[15px] font-bold">Read this before you choose</h4>
      <ol className="space-y-2">
        {RISKS.map((r, i) => (
          <motion.li
            key={r.t}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 * i }}
            className="flex gap-3 rounded-[18px] bg-washi p-3.5"
          >
            <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper text-[12px] font-bold text-shu ring-1 ring-line">{i + 1}</span>
            <span>
              <span className="block text-[14.5px] font-semibold">{r.t}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{r.d}</span>
            </span>
          </motion.li>
        ))}
      </ol>
      <p className="mt-3 px-1 text-[13px] leading-snug text-muted">Interest is added to your daily allowance. School fees still only go to the school.</p>

      <button
        role="checkbox"
        aria-checked={ok}
        onClick={() => (haptic(), setOk((x) => !x))}
        className={cn("mt-4 flex w-full items-start gap-3 rounded-[18px] p-3.5 text-left ring-1 transition", ok ? "bg-paper ring-2 ring-ink" : "bg-paper ring-line")}
      >
        <span className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-[8px]", ok ? "bg-ink text-white" : "ring-1 ring-line")}>{ok && <Check size={15} strokeWidth={3} />}</span>
        <span className="text-[14px] font-semibold leading-snug">I understand the rate can change and the school fees could lose value.</span>
      </button>

      <Button className="mt-4 w-full" icon={Sprout} disabled={!ok} loading={busy} onClick={onConfirm}>
        Grow my school fees
      </Button>
      <p className="mt-2.5 text-center text-[12.5px] text-muted">You can bring it home any time.</p>
    </div>
  );
}
