import { useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Check, Fingerprint, GraduationCap, UserRoundX } from "lucide-react";
import type { VaultState } from "../lib/types";
import { config } from "../lib/config";
import { ngn, usd } from "../lib/format";
import { NAMES, PLACES, keyOf, label } from "../lib/people";
import { Button, cn, haptic } from "../components/ui";
import { IconTile, PLACE_ICONS } from "../components/icons";
import { Seal } from "../components/Seal";

type Mode = "spend" | "school";

const CHOICES: Record<Mode, { key: string; name: string; sub: string }[]> = {
  spend: [
    { key: "market", name: PLACES.market.name, sub: "Food and groceries" },
    { key: "pharmacy", name: PLACES.pharmacy.name, sub: "Medicine" },
    { key: "transport", name: PLACES.transport.name, sub: "Bus fares" },
  ],
  school: [
    { key: "school", name: PLACES.school.name, sub: "The school's own account" },
    { key: "unknown", name: "A different account", sub: "Someone asked you to send the fees to them" },
  ],
};
const PRESETS: Record<Mode, number[]> = { spend: [1.5, 3, 6, 12], school: [50, 150, 300] };
const PURPOSES = ["Food", "Medicine", "Transport", "Bills", "Rent", "Family"];
const DEFAULT_PURPOSE: Record<string, string> = { market: "Food", pharmacy: "Medicine", transport: "Transport" };

export function PayForm({ mode, s, busy, onSubmit }: { mode: Mode; s: VaultState; busy: boolean; onSubmit: (to: string, usdAmount: number, note: string) => void }) {
  const school = s.pots.find((p) => p.name === "school");
  // School fees go to whatever account the vault has for the school right now.
  const choices =
    mode === "school" && school
      ? [{ key: school.recipient, name: label(school.recipient), sub: "The school's account, as set in the vault" }, CHOICES.school[1]]
      : CHOICES[mode];
  const [to, setTo] = useState(choices[0].key);
  const [purpose, setPurpose] = useState(DEFAULT_PURPOSE[CHOICES[mode][0].key] ?? "");
  const [own, setOwn] = useState("");
  const note = (own.trim() || purpose).slice(0, 64);
  const [amt, setAmt] = useState(PRESETS[mode][1]);
  const [typed, setTyped] = useState("");
  const leftToday = Math.max(0, Math.min(s.dailyLimit - s.spentToday, s.allowance));

  const typedUsd = typed ? Number(typed.replace(/[^\d]/g, "")) / config.ngnRate : null;
  const value = typedUsd ?? amt;

  // Tell her before she pays if the rule will refuse it. She can still try.
  const warning =
    mode === "spend"
      ? value > leftToday
        ? `Today's allowance has ${ngn(leftToday)} left, so the daily allowance rule will refuse this.`
        : null
      : to !== school?.recipient
        ? `School fees can only go to ${label(school?.recipient ?? "school")}, so the school fees rule will refuse this.`
        : value > (school?.balance ?? 0)
          ? `The school pot holds ${ngn(school?.balance ?? 0)}.`
          : null;

  return (
    <div>
      <div className="mb-5 flex items-center gap-3 rounded-2xl bg-washi p-3.5">
        <Seal kind={mode === "spend" ? "daily" : "school"} size={40} />
        <p className="text-[13.5px] leading-snug text-muted">
          {mode === "spend" ? (
            <>
              <span className="font-semibold text-ink">Daily allowance rule:</span> up to {ngn(s.dailyLimit)} a day. {ngn(leftToday)} left today.
            </>
          ) : (
            <>
              <span className="font-semibold text-ink">School fees rule:</span> this money can only be paid to {label(school?.recipient ?? "school")}.
            </>
          )}
        </p>
      </div>

      <h4 className="mb-2.5 text-[15px] font-bold">Who are you paying?</h4>
      <div className="space-y-2" role="radiogroup">
        {choices.map((c) => {
          const sel = to === c.key;
          const Icon = c.key === "unknown" ? UserRoundX : (PLACE_ICONS[keyOf(c.key)] ?? GraduationCap);
          return (
            <motion.button
              key={c.key}
              role="radio"
              aria-checked={sel}
              whileTap={{ scale: 0.985 }}
              onClick={() => {
                haptic();
                setTo(c.key);
                if (DEFAULT_PURPOSE[c.key]) setPurpose(DEFAULT_PURPOSE[c.key]);
              }}
              className={cn("flex w-full items-center gap-3.5 rounded-[18px] p-3 text-left ring-1 transition", sel ? "bg-paper ring-2 ring-ink" : "bg-paper ring-line")}
            >
              <IconTile icon={Icon} tone={c.key === "unknown" ? "shu" : mode === "school" ? "kin" : "plain"} size={42} />
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">{c.name}</span>
                <span className="block text-[13px] text-muted">{c.sub}</span>
              </span>
              <span className={cn("grid h-6 w-6 place-items-center rounded-full", sel ? "bg-ink text-white" : "ring-1 ring-line")}>{sel && <Check size={14} strokeWidth={3} />}</span>
            </motion.button>
          );
        })}
      </div>

      <h4 className="mb-2.5 mt-6 text-[15px] font-bold">How much?</h4>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${PRESETS[mode].length}, 1fr)` }}>
        {PRESETS[mode].map((p) => {
          const sel = !typed && amt === p;
          return (
            <button
              key={p}
              onClick={() => (haptic(), setTyped(""), setAmt(p))}
              className={cn("num rounded-[14px] py-3 text-[14px] font-semibold ring-1 transition", sel ? "bg-ink text-white ring-ink" : "bg-paper ring-line")}
            >
              {ngn(p)}
            </button>
          );
        })}
      </div>
      <label className="mt-2 flex items-center gap-2 rounded-[14px] bg-paper px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink">
        <span className="text-[16px] font-semibold text-muted">₦</span>
        <input
          inputMode="numeric"
          placeholder="Or type an amount"
          value={typed}
          onChange={(e) => setTyped(e.target.value.replace(/[^\d,]/g, ""))}
          className="num h-12 w-full bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
        />
      </label>
      <p className="num mt-2 px-1 text-[12.5px] text-muted">Sent as {usd(value)} USDC.</p>

      {mode === "spend" && (
        <>
          <h4 className="mb-1 mt-6 text-[15px] font-bold">What is it for?</h4>
          <p className="mb-2.5 text-[13px] leading-snug text-muted">Saved with the payment on Stellar, so {NAMES.sender} can see where the money went.</p>
          <div className="flex flex-wrap gap-2">
            {PURPOSES.map((p) => {
              const sel = !own && purpose === p;
              return (
                <button
                  key={p}
                  onClick={() => (haptic(), setOwn(""), setPurpose(p))}
                  className={cn("rounded-full px-4 py-2 text-[14px] font-semibold ring-1 transition", sel ? "bg-ink text-white ring-ink" : "bg-paper ring-line")}
                >
                  {p}
                </button>
              );
            })}
          </div>
          <input
            value={own}
            maxLength={64}
            onChange={(e) => setOwn(e.target.value)}
            placeholder="Or say what it's for"
            className="mt-2 h-12 w-full rounded-[14px] bg-paper px-4 text-[15px] ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-ink"
          />
        </>
      )}

      {warning && (
        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex gap-2 rounded-2xl bg-shu-soft px-3.5 py-3 text-[13px] leading-snug text-shu">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {warning}
        </motion.p>
      )}

      <Button className="mt-5 w-full" loading={busy} disabled={!(value > 0) || (mode === "spend" && !note)} onClick={() => onSubmit(to, value, mode === "spend" ? note : "")}>
        {busy ? "Waiting for the vault" : `Pay ${ngn(value)}`}
      </Button>
      <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[12.5px] text-muted">
        <Fingerprint size={14} /> You'll confirm with your fingerprint
      </p>
    </div>
  );
}
