import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Play, Scissors, Zap } from "lucide-react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn } from "../lib/format";
import { PLACES, label } from "../lib/people";
import { isLive } from "../lib/config";
import { Badge, Button, Card, Meter, SectionTitle, cn } from "../components/ui";

type Line = { t: string; tone?: "dim" | "ok" | "bad" | "pay" };

// The agent's to-do list for today. The 3rd bill and the betting site are
// there on purpose: the leash should stop both.
const BILLS = [
  { merchant: "dataplug", what: "10GB data bundle", amount: 2 },
  { merchant: "powerhub", what: "Prepaid electricity token", amount: 2 },
  { merchant: "dataplug", what: "Extra 10GB bundle", amount: 2 },
  { merchant: "betsite", what: "\"Double your money\" bet", amount: 1 },
];

export function AgentScreen({ s, v, role }: { s: VaultState; v: ReturnType<typeof useVault>; role: "mum" | "sender" }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);

  async function runAgent() {
    setRunning(true);
    setLines([]);
    const log = (l: Line) => setLines((x) => [...x, l]);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    for (const b of BILLS) {
      const name = PLACES[b.merchant]?.name ?? "LuckyBet247";
      log({ t: `→ GET ${name.toLowerCase().replace(/\s/g, "")}/buy  (${b.what})`, tone: "dim" });
      await wait(350);
      log({ t: `← 402 Payment Required · ${ngn(b.amount)} USDC`, tone: "pay" });
      await wait(300);
      log({ t: `  vault.agent_pay(${b.merchant}, ${b.amount.toFixed(2)})`, tone: "dim" });
      const ok = await v.run(
        "agent",
        { kind: "agent", title: `Agent paid ${name}`, amount: b.amount, okTitle: "", quiet: true },
        () => vault.agentPay(b.merchant, b.amount),
      );
      const st = await vault.state();
      if (ok) {
        log({ t: `  ✓ paid · ${ngn(st.agentSpentToday)} of ${ngn(st.agent?.dailyLimit ?? 0)} used`, tone: "ok" });
        log({ t: `← 200 OK · ${b.what} delivered`, tone: "ok" });
      } else {
        const why = !st.agent
          ? "NoAgent — leash revoked"
          : st.agent.merchants.includes(b.merchant)
            ? "AgentLimitExceeded — daily cap reached"
            : "MerchantNotAllowed — not on the list";
        log({ t: `  ✕ Error(Contract) ${why}`, tone: "bad" });
        log({ t: `  no money moved`, tone: "dim" });
      }
      await wait(450);
    }
    setRunning(false);
  }

  const revoke = () =>
    v.run(
      "revoke",
      { kind: "revoke", title: "Agent revoked", okTitle: "Agent cut off", okSub: "It can't move a single kobo now. Only the sender can give it a new leash." },
      () => vault.revokeAgent(role),
    );

  const restore = () =>
    v.run(
      "restore",
      { kind: "fund", title: "Agent leash restored", okTitle: "Agent back on a leash", okSub: "₦7,500/day · DataPlug and PowerHub only" },
      () => vault.setAgent("agent", 5, ["dataplug", "powerhub"]),
    );

  return (
    <div className="px-4 pb-28">
      <Card className="bg-ink text-white border-ink">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10">
            <Bot size={22} />
          </div>
          <div className="flex-1">
            <div className="text-[16px] font-bold">Shiokuri Agent</div>
            <div className="text-[12px] text-white/55">Pays bills over x402 · the vault decides what it may spend</div>
          </div>
          {s.agent ? <Badge tone="matcha">Active</Badge> : <Badge tone="shu">Revoked</Badge>}
        </div>
        {s.agent && (
          <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-[12px] text-white/60">
              <span>Spent today</span>
              <span>
                {ngn(s.agentSpentToday)} / {ngn(s.agent.dailyLimit)}
              </span>
            </div>
            <Meter value={s.agentSpentToday} max={s.agent.dailyLimit} tone="matcha" />
          </div>
        )}
      </Card>

      <SectionTitle>The leash</SectionTitle>
      <Card className="space-y-3">
        <Rule ok label="Daily cap" value={s.agent ? ngn(s.agent.dailyLimit) : "—"} />
        <Rule ok label="Can pay" value={s.agent ? s.agent.merchants.map(label).join(", ") : "Nobody"} />
        <Rule label="Can't touch" value="School pot, emergency fund, anyone else" />
        <Rule label="Who can cut it off" value="Mum or the sender, instantly" />
      </Card>

      <SectionTitle>Today's run</SectionTitle>
      <div className="rounded-3xl bg-[#0f0f10] p-4 font-mono text-[11.5px] leading-[1.7] text-white/80 min-h-[150px]">
        {lines.length === 0 && (
          <div className="text-white/40">
            {isLive ? "In live mode the agent runs on its own: `npm run agent` in /agent." : "4 bills queued. Press run to watch the leash work."}
          </div>
        )}
        <AnimatePresence initial={false}>
          {lines.map((l, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              className={cn(
                l.tone === "dim" && "text-white/45",
                l.tone === "ok" && "text-[#7fdca6]",
                l.tone === "bad" && "text-[#ff8a75]",
                l.tone === "pay" && "text-[#f2c96b]",
              )}
            >
              {l.t}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="ink" onClick={runAgent} loading={running} disabled={isLive}>
          <Play size={16} /> {running ? "Running…" : "Run agent"}
        </Button>
        {s.agent ? (
          <Button variant="danger" onClick={revoke} loading={v.busy === "revoke"}>
            <Scissors size={16} /> Revoke
          </Button>
        ) : (
          <Button variant="ghost" onClick={restore} loading={v.busy === "restore"} disabled={role !== "sender"}>
            <Zap size={16} /> {role === "sender" ? "New leash" : "Sender only"}
          </Button>
        )}
      </div>
    </div>
  );
}

function Rule({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 text-[14px]">
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-muted">
        <span className={cn("h-2 w-2 rounded-full", ok ? "bg-matcha" : "bg-shu")} />
        {label}
      </span>
      <span className="min-w-0 break-words text-right font-semibold">{value}</span>
    </div>
  );
}
