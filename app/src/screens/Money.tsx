import { useState, type ReactNode } from "react";
import { Lock, Minus, Plus } from "lucide-react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn, usd } from "../lib/format";
import { customVault, label, NAMES } from "../lib/people";
import { Badge, Button, Group, Meter, Row, Section } from "../components/ui";
import { Seal, SEALS, type SealKind } from "../components/Seal";
import { GrowRow, fmtDate } from "./Grow";
import { ChangeAccount } from "./ChangeAccount";
import { PaymentRecord } from "./Home";

type V = ReturnType<typeof useVault>;

function Bucket({ seal, title, rule, amount, children }: { seal: SealKind; title: string; rule: string; amount: number; children?: ReactNode }) {
  return (
    <div className="mt-3 rounded-[24px] bg-paper p-4 ring-1 ring-line/80">
      <div className="flex items-start gap-3.5">
        <Seal kind={seal} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[16px] font-bold">{title}</h3>
            <span className="num text-[18px] font-extrabold">{ngn(amount)}</span>
          </div>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{rule}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function MoneyScreen({
  s,
  v,
  role,
  onPaySchool,
  onGrow,
  onStopGrow,
  onFamily,
  onBills,
  onAdd,
}: {
  s: VaultState;
  v: V;
  role: "mum" | "sender";
  onPaySchool: () => void;
  onGrow: () => void;
  onStopGrow: () => void;
  onFamily: () => void;
  onBills: () => void;
  onAdd: (target: string) => void;
}) {
  const [limit, setLimit] = useState(s.dailyLimit);
  const school = s.pots.find((p) => p.name === "school");
  const isSender = role === "sender";

  const saveLimit = () =>
    v.run(
      "limit",
      { kind: "fund", title: `Daily allowance set to ${ngn(limit)}`, okTitle: "Rule changed", okSub: `${NAMES.mum} can now spend up to ${ngn(limit)} a day.` },
      () => vault.setDailyLimit(limit),
    );

  return (
    <div className="px-4 pb-32">
      <p className="px-1 text-[14px] leading-snug text-muted">
        The money is split into parts. Each part has one rule, written into a contract on Stellar. Nobody can break it, not even the sender.
      </p>

      <Bucket seal="daily" title="Daily allowance" rule={`Up to ${ngn(s.dailyLimit)} a day, anywhere. Anything above that is refused.`} amount={s.allowance}>
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-[12.5px] text-muted">
            <span className="num">{ngn(s.spentToday)} spent today</span>
            <span>Resets at midnight</span>
          </div>
          <Meter value={s.spentToday} max={s.dailyLimit} />
        </div>
        {isSender && (
          <Button size="md" variant="outline" className="mt-4 w-full" onClick={() => onAdd("allowance")}>
            Add to the allowance
          </Button>
        )}
        {isSender && (
          <div className="mt-3 rounded-[18px] bg-washi p-3">
            <p className="mb-2 text-[13px] font-semibold">Change the daily limit</p>
            <div className="flex items-center gap-3">
              <button aria-label="Lower the limit" onClick={() => setLimit((l) => Math.max(1, l - 1))} className="grid h-10 w-10 place-items-center rounded-full bg-paper ring-1 ring-line">
                <Minus size={17} />
              </button>
              <div className="flex-1 text-center">
                <div className="num text-[20px] font-extrabold">{ngn(limit)}</div>
                <div className="num text-[12px] text-muted">{usd(limit)} USDC a day</div>
              </div>
              <button aria-label="Raise the limit" onClick={() => setLimit((l) => l + 1)} className="grid h-10 w-10 place-items-center rounded-full bg-paper ring-1 ring-line">
                <Plus size={17} />
              </button>
            </div>
            <Button size="md" variant="ink" className="mt-3 w-full" disabled={limit === s.dailyLimit} loading={v.busy === "limit"} onClick={saveLimit}>
              Save new limit
            </Button>
          </div>
        )}
      </Bucket>

      {school && (
        <Bucket seal="school" title="School fees" rule={`Locked. Can only be paid to ${label(school.recipient)}.`} amount={school.balance}>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone="kin">
              <Lock size={12} /> {label(school.recipient)} only
            </Badge>
            {!!school.due && <Badge>Due {fmtDate(school.due)}</Badge>}
          </div>
          {role === "mum" ? (
            <Button size="md" variant="ink" className="mt-4 w-full" onClick={onPaySchool}>
              Pay school fees
            </Button>
          ) : (
            <Button size="md" variant="outline" className="mt-4 w-full" onClick={() => onAdd("school")}>
              Add to school fees
            </Button>
          )}
          <GrowRow pot={school} s={s} onStart={onGrow} onStop={onStopGrow} busy={v.busy === "stopgrow"} />
          <ChangeAccount s={s} v={v} role={role} pot={school} />
        </Bucket>
      )}

      <Bucket seal="emergency" title="Emergency fund" rule={`Opens only when ${s.threshold} of ${s.guardians.length} relatives approve. No one person can take it.`} amount={s.emergency}>
        {isSender && (
          <Button size="md" variant="outline" className="mt-4 w-full" onClick={() => onAdd("emergency")}>
            Add to the emergency fund
          </Button>
        )}
        <Button size="md" variant="outline" className={isSender ? "mt-2 w-full" : "mt-4 w-full"} onClick={onFamily}>
          {s.request ? `See the request, ${s.request.approvals.length} of ${s.threshold} approved` : role === "mum" ? "Ask family for help" : "See guardians"}
        </Button>
      </Bucket>

      <Bucket
        seal="agent"
        title="Bills on autopilot"
        rule={s.agent ? `An agent can pay ${s.agent.merchants.map(label).join(" and ")}, up to ${ngn(s.agent.dailyLimit)} a day. Nothing else.` : "Turned off. The agent can't spend anything."}
        amount={s.agent ? Math.max(0, s.agent.dailyLimit - s.agentSpentToday) : 0}
      >
        <Button size="md" variant="outline" className="mt-4 w-full" onClick={onBills}>
          Manage bills
        </Button>
      </Bucket>

      <Section title="Where the money went">
        <p className="-mt-1 mb-2.5 px-1 text-[13px] leading-snug text-muted">
          The last 30 payments out of the vault, kept on Stellar. {NAMES.mum}'s allowance payments say what they were for.
        </p>
        <PaymentRecord payments={s.payments} />
      </Section>

      <Section title="Who's involved">
        <Group>
          <Row title={NAMES.mum} sub="Receives the money and spends it under the rules" trailing={customVault ? undefined : <Badge>Lagos</Badge>} />
          <Row title={NAMES.sender} sub="Sends money and sets the rules" trailing={customVault ? undefined : <Badge>London</Badge>} />
          <Row title="Family guardians" sub={s.guardians.map(label).join(", ")} trailing={<Badge>{`${s.threshold} of ${s.guardians.length}`}</Badge>} />
        </Group>
      </Section>

      <Section title="What the seals mean">
        <Group>
          {(["daily", "school", "emergency", "agent", "grow"] as SealKind[]).map((k) => (
            <Row key={k} leading={<Seal kind={k} size={34} />} title={SEALS[k].name} sub={SEAL_HELP[k]} />
          ))}
        </Group>
      </Section>
    </div>
  );
}

const SEAL_HELP: Partial<Record<SealKind, string>> = {
  daily: "日 means day. Stamps payments from the daily allowance.",
  school: "学 means study. Stamps anything touching school fees.",
  emergency: "急 means urgent. Stamps emergency requests.",
  agent: "機 means machine. Stamps what the bills agent does.",
  grow: "育 means grow. Stamps savings that earn while they wait.",
};
