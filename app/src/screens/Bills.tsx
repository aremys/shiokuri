import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Play, RotateCcw, Scissors } from "lucide-react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn } from "../lib/format";
import { NAMES, PLACES, hasKey, label } from "../lib/people";
import { isLive } from "../lib/config";
import { Badge, Button, Group, Meter, Row, Section, cn } from "../components/ui";
import { IconTile, PLACE_ICONS } from "../components/icons";
import { Seal } from "../components/Seal";

// Today's to-do list. The 3rd bill and the betting site are there on purpose:
// the rule should stop both.
const BILLS = [
  { merchant: "dataplug", what: "10GB data bundle", amount: 2 },
  { merchant: "powerhub", what: "Prepaid electricity", amount: 2 },
  { merchant: "dataplug", what: "Extra 10GB data bundle", amount: 2 },
  { merchant: "betsite", what: "\"Double your money\" bet", amount: 1 },
];

type Status = "waiting" | "asking" | "paid" | "refused";
type Result = { status: Status; why?: string };

export function BillsScreen({ s, v, role }: { s: VaultState; v: ReturnType<typeof useVault>; role: "mum" | "sender" }) {
  const [results, setResults] = useState<Result[]>(BILLS.map(() => ({ status: "waiting" })));
  const [running, setRunning] = useState(false);
  const ran = results.some((r) => r.status !== "waiting");

  async function run() {
    setRunning(true);
    setResults(BILLS.map(() => ({ status: "waiting" })));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < BILLS.length; i++) {
      const b = BILLS[i];
      const set = (r: Result) => setResults((x) => x.map((y, j) => (j === i ? r : y)));
      set({ status: "asking" });
      await wait(650);
      const name = PLACES[b.merchant]?.name ?? "LuckyBet247";
      const ok = await v.run("agent", { kind: "agent", title: `Agent paid ${name}`, amount: b.amount, okTitle: "", quiet: true }, () => vault.agentPay(b.merchant, b.amount));
      const st = await vault.state();
      if (ok) set({ status: "paid", why: `Paid on Stellar. ${ngn(st.agentSpentToday)} of ${ngn(st.agent?.dailyLimit ?? 0)} used today.` });
      else
        set({
          status: "refused",
          why: !st.agent ? "The agent is turned off." : st.agent.merchants.includes(b.merchant) ? "Today's bills limit is used up." : "Not a place the agent is allowed to pay.",
        });
      await wait(450);
    }
    setRunning(false);
  }

  const turnOff = () =>
    v.run("revoke", { kind: "revoke", title: "Bills agent turned off", okTitle: "Agent turned off", okSub: "It can't spend anything now. Only the sender can turn it back on." }, () => vault.revokeAgent(role));
  const turnOn = () =>
    v.run("restore", { kind: "fund", title: "Bills agent turned on", okTitle: "Agent turned on", okSub: "DataPlug and PowerHub only, up to ₦7,500 a day." }, () => vault.setAgent("agent", 5, ["dataplug", "powerhub"]));

  return (
    <div className="px-4 pb-32">
      <div className="seigaiha relative overflow-hidden rounded-[28px] p-5 text-white">
        <div className="flex items-start gap-3.5">
          <Seal kind="agent" size={48} />
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[18px] font-bold">Bills on autopilot</h3>
              {s.agent ? <Badge tone="matcha">On</Badge> : <Badge tone="shu">Off</Badge>}
            </div>
            <p className="mt-1 text-[13.5px] leading-snug text-white/65">An AI agent pays data and electricity for {NAMES.mum}. The vault decides what it is allowed to spend.</p>
          </div>
        </div>
        {s.agent && (
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-[13px] text-white/60">
              <span>Spent today</span>
              <span className="num">
                {ngn(s.agentSpentToday)} of {ngn(s.agent.dailyLimit)}
              </span>
            </div>
            <Meter value={s.agentSpentToday} max={s.agent.dailyLimit} tone="matcha" track="dark" />
          </div>
        )}
      </div>

      <Section title="What the agent may do">
        <Group>
          <Row title="Pay these places only" sub={s.agent ? s.agent.merchants.map(label).join(" and ") : "Nowhere, it's turned off"} />
          <Row title="Daily limit" sub={s.agent ? `${ngn(s.agent.dailyLimit)} a day, then it stops` : "None"} />
          <Row title="Can't touch" sub="School fees, the emergency fund, or anyone else" />
          <Row title="Who can turn it off" sub={`${NAMES.mum} or the sender, instantly`} />
        </Group>
      </Section>

      <Section title="Today's bills" action={ran && !running ? <span className="text-[13px] text-muted">Done</span> : undefined}>
        <Group>
          {BILLS.map((b, i) => {
            const r = results[i];
            const name = PLACES[b.merchant]?.name ?? "LuckyBet247";
            return (
              <div key={i} className="flex items-center gap-3.5 px-4 py-3.5">
                <IconTile icon={PLACE_ICONS[b.merchant]} tone={b.merchant === "betsite" ? "shu" : "plain"} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-snug">{b.what}</p>
                  <p className={cn("mt-0.5 text-[13px] leading-snug", r.status === "refused" ? "text-shu" : "text-muted")}>
                    {r.status === "waiting" && `${name}, asks for ${ngn(b.amount)}`}
                    {r.status === "asking" && "Asking the vault…"}
                    {(r.status === "paid" || r.status === "refused") && r.why}
                  </p>
                </div>
                <div className="grid h-11 w-11 place-items-center">
                  <AnimatePresence mode="wait">
                    {r.status === "paid" || r.status === "refused" ? (
                      <motion.span key="seal" initial={{ scale: 2.2, opacity: 0, rotate: -25 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}>
                        <Seal kind={r.status === "paid" ? "approved" : "refused"} size={40} />
                      </motion.span>
                    ) : r.status === "asking" ? (
                      <motion.span key="dot" className="h-2.5 w-2.5 rounded-full bg-kin" animate={{ scale: [1, 1.6, 1] }} transition={{ repeat: Infinity, duration: 0.8 }} />
                    ) : (
                      <span className="num text-[14px] font-semibold text-muted">{ngn(b.amount)}</span>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </Group>
        <p className="mt-2 px-1 text-[12.5px] leading-snug text-muted">
          Each shop asks for payment the x402 way. The agent can only pay through the vault, so the rule decides.
        </p>
      </Section>

      <div className="mt-5 space-y-2.5">
        {isLive ? (
          <p className="rounded-[18px] bg-washi p-3.5 text-[13px] leading-snug text-muted">On testnet the agent runs on its own. On the laptop, run npm run demo inside the agent folder and watch the vault decide.</p>
        ) : (
          <Button className="w-full" icon={ran ? RotateCcw : Play} loading={running} onClick={run}>
            {running ? "Paying today's bills" : ran ? "Run today's bills again" : "Run today's bills"}
          </Button>
        )}
        {s.agent ? (
          <Button variant="danger" className="w-full" icon={Scissors} loading={v.busy === "revoke"} onClick={turnOff}>
            Turn off the agent
          </Button>
        ) : isLive && !hasKey("dataplug") ? (
          <p className="rounded-[18px] bg-washi p-3.5 text-[13px] leading-snug text-muted">
            No bills agent is set up for this vault yet. The sender can give one an allowance with set_agent, naming the shops it may pay.
          </p>
        ) : (
          <Button variant="outline" className="w-full" loading={v.busy === "restore"} disabled={role !== "sender"} onClick={turnOn}>
            {role === "sender" ? "Turn the agent back on" : "Only the sender can turn it back on"}
          </Button>
        )}
      </div>
    </div>
  );
}
