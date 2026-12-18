import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Bot, Fingerprint, GraduationCap, HeartPulse, Lock, Send, ShieldCheck } from "lucide-react";
import type { Activity, VaultState } from "../lib/types";
import { ngn, usd, ago } from "../lib/format";
import { label, PLACES, keyOf } from "../lib/people";
import { config } from "../lib/config";
import { Badge, Button, Card, Meter, SectionTitle, Ticker, cn } from "../components/ui";
import { GrowRow } from "./Grow";
import { FingerprintCard } from "./FingerprintCard";

export function Home({
  s,
  activity,
  onPay,
  onPaySchool,
  onSos,
  onAgent,
  onGrow,
  onStopGrow,
  busy,
}: {
  s: VaultState;
  activity: Activity[];
  onPay: () => void;
  onPaySchool: () => void;
  onSos: () => void;
  onAgent: () => void;
  onGrow: () => void;
  onStopGrow: () => void;
  busy: string | null;
}) {
  const leftToday = Math.max(0, Math.min(s.dailyLimit - s.spentToday, s.allowance));
  const school = s.pots.find((p) => p.name === "school");
  const total = s.allowance + s.emergency + s.pots.reduce((a, p) => a + p.balance, 0);
  const [showUsd, setShowUsd] = useState(false);

  return (
    <div className="px-4 pb-28">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="seigaiha relative overflow-hidden rounded-[30px] p-5 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,.6)]"
      >
        <div className="absolute -right-6 -top-10 font-jp text-[120px] font-extrabold leading-none text-white/[.04] select-none">送</div>
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-white/60">You can spend today</span>
          <button onClick={() => setShowUsd((v) => !v)} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/80">
            {showUsd ? "USDC" : "NGN"}
          </button>
        </div>
        <div className="mt-1 text-[44px] font-extrabold leading-tight tracking-tight">
          <Ticker value={leftToday} format={showUsd ? usd : ngn} />
        </div>
        <div className="mb-2 mt-1 flex items-center justify-between text-[12px] text-white/55">
          <span>
            {ngn(s.spentToday)} of {ngn(s.dailyLimit)} used today
          </span>
          <span>resets at midnight</span>
        </div>
        <Meter value={s.spentToday} max={s.dailyLimit} tone="white" />

        <div className="mt-5 grid grid-cols-3 gap-2">
          {[
            { icon: Send, label: "Pay", on: onPay },
            { icon: GraduationCap, label: "School", on: onPaySchool },
            { icon: HeartPulse, label: "SOS", on: onSos },
          ].map(({ icon: I, label: l, on }) => (
            <motion.button
              whileTap={{ scale: 0.95 }}
              key={l}
              onClick={on}
              className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[.08] py-3 text-[12px] font-semibold"
            >
              <I size={19} />
              {l}
            </motion.button>
          ))}
        </div>
      </motion.div>

      <FingerprintCard beneficiary={s.beneficiary} />

      <div className="mt-3 flex items-center justify-between px-1 text-[12px] text-muted">
        <span>
          Vault total <b className="text-ink">{ngn(total)}</b> · {usd(total)} USDC
        </span>
        <span>@ ₦{config.ngnRate.toLocaleString()}/$</span>
      </div>

      {/* Pots */}
      <SectionTitle>Money with rules</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Card className="col-span-2">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#f7efdb] text-xl">🎓</div>
              <div>
                <div className="font-bold">School fees</div>
                <div className="text-[12px] text-muted">Only to {label(school?.recipient ?? "school")}</div>
              </div>
            </div>
            <Badge tone="kin">
              <Lock size={11} /> Locked
            </Badge>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div className="text-2xl font-extrabold">
              <Ticker value={school?.balance ?? 0} format={ngn} />
            </div>
            <button onClick={onPaySchool} className="flex items-center gap-1 text-[13px] font-semibold text-shu">
              Pay school <ArrowUpRight size={14} />
            </button>
          </div>
          {school && <GrowRow pot={school} s={s} onStart={onGrow} onStop={onStopGrow} busy={busy === "stopgrow"} />}
        </Card>

        <Card>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-bold">
            <span className="text-lg">🍲</span> Upkeep
          </div>
          <div className="text-lg font-extrabold">
            <Ticker value={s.allowance} format={ngn} />
          </div>
          <div className="text-[11px] text-muted">{ngn(s.dailyLimit)}/day cap</div>
        </Card>

        <Card>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-bold">
            <span className="text-lg">🚨</span> Emergency
          </div>
          <div className="text-lg font-extrabold">
            <Ticker value={s.emergency} format={ngn} />
          </div>
          <div className="text-[11px] text-muted">
            {s.threshold} of {s.guardians.length} family approve
          </div>
        </Card>
      </div>

      {/* Agent */}
      <SectionTitle>Bills on autopilot</SectionTitle>
      <Card>
        <button onClick={onAgent} className="flex w-full items-center gap-3 text-left">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white">
            <Bot size={20} />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 font-bold">
              Shiokuri Agent
              {s.agent ? <Badge tone="matcha">On a leash</Badge> : <Badge tone="shu">Revoked</Badge>}
            </div>
            <div className="text-[12px] text-muted">
              {s.agent ? `${ngn(s.agentSpentToday)} of ${ngn(s.agent.dailyLimit)} today · data & power only` : "Can't spend anything"}
            </div>
          </div>
        </button>
        {s.agent && (
          <div className="mt-3">
            <Meter value={s.agentSpentToday} max={s.agent.dailyLimit} tone="matcha" />
          </div>
        )}
      </Card>

      {/* Activity */}
      <SectionTitle>Activity</SectionTitle>
      <Card className="p-2">
        {activity.slice(0, 8).map((a) => (
          <div key={a.id} className="flex items-center gap-3 rounded-2xl px-2 py-2.5">
            <div
              className={cn(
                "grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px]",
                a.ok ? "bg-washi" : "bg-shu-soft",
              )}
            >
              {a.ok ? icon(a) : "⛔"}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold">{a.title}</div>
              <div className={cn("truncate text-[12px]", a.ok ? "text-muted" : "text-shu")}>
                {a.ok ? a.note ?? ago(a.at) : `Blocked · ${a.note}`}
              </div>
            </div>
            {a.amount !== undefined && (
              <div className={cn("text-[14px] font-bold", !a.ok && "text-muted line-through")}>{ngn(a.amount)}</div>
            )}
          </div>
        ))}
      </Card>

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted">
        <ShieldCheck size={12} /> Every rule is enforced by a Soroban contract on Stellar
      </div>
    </div>
  );
}

function icon(a: Activity) {
  return { spend: "🛒", pot: "🎓", agent: "🤖", fund: "💸", sos: "🚨", revoke: "✂️", blocked: "⛔", grow: "🌱" }[a.kind];
}

/** Pay sheet: pick who and how much, in naira. */
export function PayForm({
  mode,
  s,
  busy,
  onSubmit,
}: {
  mode: "spend" | "school";
  s: VaultState;
  busy: boolean;
  onSubmit: (to: string, usdAmount: number) => void;
}) {
  const targets = mode === "spend" ? ["market", "pharmacy", "transport"] : ["school", "unknown"];
  const presets = mode === "spend" ? [1.5, 3, 6, 12] : [50, 150, 300];
  const [to, setTo] = useState(targets[0]);
  const [amt, setAmt] = useState(presets[1]);
  const school = s.pots.find((p) => p.name === "school");

  return (
    <div>
      <div className="mb-2 text-[12px] font-bold uppercase tracking-wider text-muted">To</div>
      <div className="space-y-2">
        {targets.map((t) => {
          const p = PLACES[keyOf(t)] ?? PLACES.unknown;
          const sel = to === t;
          return (
            <button
              key={t}
              onClick={() => setTo(t)}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition",
                sel ? "border-ink bg-washi" : "border-line",
              )}
            >
              <span className="text-xl">{p.icon}</span>
              <span className="flex-1">
                <span className="block text-[14px] font-semibold">{p.name}</span>
                {t === "unknown" && <span className="block text-[12px] text-shu">Someone asked you to pay fees here instead</span>}
                {t === "school" && <span className="block text-[12px] text-muted">The locked school wallet</span>}
              </span>
              <span className={cn("h-5 w-5 rounded-full border-2", sel ? "border-shu bg-shu shadow-[inset_0_0_0_3px_white]" : "border-line")} />
            </button>
          );
        })}
      </div>

      <div className="mb-2 mt-5 text-[12px] font-bold uppercase tracking-wider text-muted">Amount</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${presets.length}, 1fr)` }}>
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => setAmt(p)}
            className={cn(
              "rounded-2xl border py-3 text-[13px] font-bold",
              amt === p ? "border-ink bg-ink text-white" : "border-line",
            )}
          >
            {ngn(p)}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-muted">
        {mode === "spend"
          ? `${ngn(Math.max(0, s.dailyLimit - s.spentToday))} left in today's allowance.`
          : `${ngn(school?.balance ?? 0)} in the school pot.`}{" "}
        Paid as {usd(amt)} USDC.
      </p>

      <Button className="mt-5 w-full" loading={busy} onClick={() => onSubmit(to, amt)}>
        {busy ? "Confirming on Stellar…" : `Pay ${ngn(amt)}`}
      </Button>
      <p className="mt-2 flex items-center justify-center gap-1 text-center text-[11px] text-muted">
        <Fingerprint size={12} /> You'll confirm with your fingerprint
      </p>
    </div>
  );
}
