import { useState } from "react";
import { motion } from "motion/react";
import { Bot, GraduationCap, HeartHandshake, Plus, Send } from "lucide-react";
import type { Activity, Payment, VaultState } from "../lib/types";
import { ngn, usd, ago } from "../lib/format";
import { label, NAMES } from "../lib/people";
import { config, isLive } from "../lib/config";
import { Badge, Button, Group, Meter, Row, Section, Ticker, cn } from "../components/ui";
import { ACTIVITY_ICONS, IconTile } from "../components/icons";
import { Seal, type SealKind } from "../components/Seal";
import { FingerprintCard } from "./FingerprintCard";

type Role = "mum" | "sender";

export function Home({
  s,
  role,
  activity,
  onSend,
  onSchool,
  onEmergency,
  onBills,
  onMoney,
  onActivity,
  onAddMoney,
}: {
  s: VaultState;
  role: Role;
  activity: Activity[];
  onSend: () => void;
  onSchool: () => void;
  onEmergency: () => void;
  onBills: () => void;
  onMoney: () => void;
  onActivity: () => void;
  onAddMoney: () => void;
}) {
  const leftToday = Math.max(0, Math.min(s.dailyLimit - s.spentToday, s.allowance));
  const school = s.pots.find((p) => p.name === "school");
  const total = s.allowance + s.emergency + s.pots.reduce((a, p) => a + p.balance, 0);
  const [currency, setCurrency] = useState<"ngn" | "usd">("ngn");
  const fmt = currency === "ngn" ? ngn : usd;
  const growing = !!school && school.supplied > 0;

  return (
    <div className="px-4 pb-32">
      {/* The envelope */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="seigaiha relative overflow-hidden rounded-[30px] px-5 pb-5 pt-5 text-white shadow-[0_24px_48px_-24px_rgba(20,20,20,.75)]"
      >
        <div aria-hidden className="pointer-events-none absolute -right-4 -top-8 select-none font-jp text-[150px] font-extrabold leading-none text-white/[.035]">
          送
        </div>
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-medium text-white/65">{role === "mum" ? "You can spend today" : `In ${NAMES.mum}'s vault`}</p>
          <button
            onClick={() => setCurrency((c) => (c === "ngn" ? "usd" : "ngn"))}
            className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold text-white/85"
            aria-label="Switch currency"
          >
            {currency === "ngn" ? "Naira" : "USDC"}
          </button>
        </div>
        <div className="mt-1 text-[46px] font-extrabold leading-[1.05] tracking-[-0.035em]">
          <Ticker value={role === "mum" ? leftToday : total} format={fmt} />
        </div>
        {role === "mum" ? (
          <>
            <div className="mb-2 mt-2 flex items-center justify-between text-[13px] text-white/55">
              <span className="num">
                {ngn(s.spentToday)} of {ngn(s.dailyLimit)} used
              </span>
              <span>Resets at midnight</span>
            </div>
            <Meter value={s.spentToday} max={s.dailyLimit} tone="white" track="dark" />
          </>
        ) : (
          <p className="mt-2 text-[13px] text-white/55">Held by the vault on Stellar, under the rules you set.</p>
        )}
        <Button variant="white" icon={role === "mum" ? Send : Plus} className="mt-5 w-full" onClick={role === "mum" ? onSend : onAddMoney}>
          {role === "mum" ? "Send money" : "Add money"}
        </Button>
      </motion.div>

      {Object.entries(s.changes).map(([pot, c]) => (
        <motion.button
          key={pot}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          whileTap={{ scale: 0.985 }}
          onClick={onMoney}
          className="mt-3 flex w-full items-center gap-3 rounded-[20px] bg-[#f6eedb] p-3.5 text-left ring-1 ring-[#eadcb3]"
        >
          <Seal kind="school" size={40} />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">School account change {c.approvedBy ? "approved, waiting 48 hours" : "needs a second person"}</span>
            <span className="block text-[13px] leading-snug text-[#6b5419]">To {label(c.newRecipient)}. Check it's real, or cancel it.</span>
          </span>
        </motion.button>
      ))}

      {role === "mum" && <FingerprintCard beneficiary={s.beneficiary} />}

      <Section title={role === "mum" ? "What would you like to do?" : `${NAMES.mum}'s money`}>
        <Group>
          <Row
            onClick={onSchool}
            leading={<IconTile icon={GraduationCap} tone="kin" />}
            title={role === "mum" ? "Pay school fees" : "School fees"}
            sub={growing ? "Growing while it waits" : `Only to ${label(school?.recipient ?? "school")}`}
            trailing={<span className="num text-[15px] font-semibold">{ngn(school?.balance ?? 0)}</span>}
          />
          <Row
            onClick={onEmergency}
            leading={<IconTile icon={HeartHandshake} tone="shu" />}
            title={role === "mum" ? "Ask family for emergency money" : "Emergency fund"}
            sub={s.request ? `Waiting for approval, ${s.request.approvals.length} of ${s.threshold}` : `Needs ${s.threshold} of ${s.guardians.length} relatives to approve`}
            trailing={<span className="num text-[15px] font-semibold">{ngn(s.emergency)}</span>}
          />
          <Row
            onClick={onBills}
            leading={<IconTile icon={Bot} tone="ink" />}
            title="Bills on autopilot"
            sub={s.agent ? `Paid ${ngn(s.agentSpentToday)} of ${ngn(s.agent.dailyLimit)} today` : "Turned off"}
            trailing={s.agent ? <Badge tone="matcha">On</Badge> : <Badge tone="shu">Off</Badge>}
          />
        </Group>
      </Section>

      <Section title="Every naira has a rule">
        <motion.button whileTap={{ scale: 0.985 }} onClick={onMoney} className="w-full rounded-[22px] bg-paper p-4 text-left ring-1 ring-line/80">
          <div className="flex items-center">
            {(["daily", "school", "emergency", "agent", "grow"] as SealKind[]).map((k, i) => (
              <div key={k} className={cn("rounded-full bg-paper", i > 0 && "-ml-2.5")}>
                <Seal kind={k} size={42} tilt={-8 + i * 4} />
              </div>
            ))}
          </div>
          <p className="mt-3 text-[14px] leading-snug text-muted">
            Allowance, school fees, emergency, bills and savings each have their own rule, enforced on Stellar. <span className="font-semibold text-ink">See the rules</span>
          </p>
          <p className="num mt-2 text-[12.5px] text-muted">
            Vault total {ngn(total)}, {usd(total)} USDC at ₦{config.ngnRate.toLocaleString()} per dollar
          </p>
        </motion.button>
      </Section>

      {role === "mum" ? (
        <Section
          title="Recent activity"
          action={
            <button onClick={onActivity} className="text-[14px] font-semibold text-shu">
              See all
            </button>
          }
        >
          {isLive ? <PaymentRecord payments={s.payments} limit={4} /> : <ActivityList items={activity.slice(0, 4)} />}
        </Section>
      ) : (
        <Section
          title="Where the money went"
          action={
            <button onClick={onMoney} className="text-[14px] font-semibold text-shu">
              See all
            </button>
          }
        >
          <p className="-mt-1 mb-2.5 px-1 text-[13px] leading-snug text-muted">Read straight from the vault on Stellar. Nobody can edit or hide a payment.</p>
          <PaymentRecord payments={s.payments} limit={5} />
        </Section>
      )}
    </div>
  );
}

export function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return <p className="px-1 text-[14px] text-muted">Nothing yet. Payments and rule decisions appear here.</p>;
  return (
    <Group>
      {items.map((a) => {
        const Icon = ACTIVITY_ICONS[a.kind];
        return (
          <Row
            key={a.id}
            leading={<IconTile icon={Icon} tone={a.ok ? "plain" : "shu"} size={40} />}
            title={a.title}
            sub={a.ok ? a.note ?? ago(a.at) : `Refused: ${a.note}`}
            trailing={
              a.amount !== undefined ? (
                <span className={cn("num text-[15px] font-semibold", !a.ok && "text-muted line-through")}>{ngn(a.amount)}</span>
              ) : undefined
            }
          />
        );
      })}
    </Group>
  );
}

const KIND_TITLE: Record<Payment["kind"], string> = {
  spend: "Daily allowance",
  pot: "School fees",
  agent: "Bills agent",
  sos: "Emergency fund",
  reclaim: "Taken back by the sender",
};
const KIND_SEAL: Record<Payment["kind"], SealKind> = { spend: "daily", pot: "school", agent: "agent", sos: "emergency", reclaim: "refused" };

const when = (at: number) => {
  const d = new Date(at * 1000);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-NG", { day: "numeric", month: "short" });
};

/** The on-chain record: every payment out, where it went, and what it was for. */
export function PaymentRecord({ payments, limit }: { payments: Payment[]; limit?: number }) {
  const list = [...payments].reverse().slice(0, limit);
  if (!list.length) return <p className="px-1 text-[14px] text-muted">No payments yet. Every naira that leaves the vault will show here, with where it went.</p>;
  return (
    <Group>
      {list.map((p, i) => (
        <Row
          key={`${p.at}-${i}`}
          leading={<Seal kind={KIND_SEAL[p.kind]} size={38} />}
          title={label(p.to)}
          sub={`${p.note ? `${p.note[0].toUpperCase()}${p.note.slice(1)}. ` : ""}${KIND_TITLE[p.kind]}, ${when(p.at)}`}
          trailing={<span className="num text-[15px] font-semibold">{ngn(p.amount)}</span>}
        />
      ))}
    </Group>
  );
}
