import { useState } from "react";
import { motion } from "motion/react";
import { Bot, Home as HomeIcon, ScrollText, Users } from "lucide-react";
import { useVault } from "./lib/useVault";
import { vault } from "./lib/vault";
import { isLive } from "./lib/config";
import { ngn } from "./lib/format";
import { label, PLACES } from "./lib/people";
import { Home, PayForm } from "./screens/Home";
import { AgentScreen } from "./screens/Agent";
import { FamilyScreen } from "./screens/Family";
import { RulesScreen } from "./screens/Rules";
import { GrowRisks } from "./screens/Grow";
import { OutcomeOverlay } from "./components/OutcomeOverlay";
import { Logo, Sheet, cn } from "./components/ui";

type Tab = "home" | "agent" | "family" | "rules";
type Role = "mum" | "sender";

const TABS: { id: Tab; label: string; icon: typeof HomeIcon }[] = [
  { id: "home", label: "Home", icon: HomeIcon },
  { id: "agent", label: "Agent", icon: Bot },
  { id: "family", label: "Family", icon: Users },
  { id: "rules", label: "Rules", icon: ScrollText },
];

const TRY = [
  ["Spend over the limit", "Pay ₦18,000 at the market → blocked: DailyLimitExceeded"],
  ["Divert school fees", "Pay school fees to the 'unknown wallet' → blocked: RecipientLocked"],
  ["Pay the school", "Pay the real school → goes through"],
  isLive
    ? ["Watch the agent", "Run `npm run demo` in /agent. 2 bills pass, the 3rd hits the cap, the bet is refused"]
    : ["Watch the agent", "Agent tab → Run. 2 bills pass, the 3rd hits the cap, the bet is refused"],
  ["Emergency", "Family tab → ask, then approve as 2 relatives → money released"],
  ["Grow it (optional)", "School pot → Grow while it waits → read the risks, tick the box → watch it earn"],
];

export default function App() {
  const v = useVault();
  const [tab, setTab] = useState<Tab>("home");
  const [role, setRole] = useState<Role>("mum");
  const [pay, setPay] = useState<null | "spend" | "school">(null);
  const [growOpen, setGrowOpen] = useState(false);

  const s = v.state;

  async function submitPay(to: string, amount: number) {
    const place = PLACES[to]?.name ?? label(to);
    const isSchool = pay === "school";
    setPay(null);
    await v.run(
      "pay",
      {
        kind: isSchool ? "pot" : "spend",
        title: isSchool ? `School fees → ${place}` : `Paid ${place}`,
        amount,
        okTitle: `${ngn(amount)} sent`,
        okSub: `to ${place}`,
      },
      () => (isSchool ? vault.payPot("school", to, amount) : vault.spend(to, amount)),
    );
  }

  async function startGrowing() {
    setGrowOpen(false);
    await v.run(
      "grow",
      { kind: "grow", title: "School pot is growing", okTitle: "Your school pot is growing 🌱", okSub: "It comes home by itself 7 days before fees are due. Stop any time." },
      () => vault.growPot("school"),
    );
  }
  async function stopGrowing() {
    await v.run(
      "stopgrow",
      { kind: "grow", title: "Stopped growing · money home", okTitle: "Money is home", okSub: "School fees are back in the pot. Any interest went to your upkeep." },
      () => vault.stopGrowing("school"),
    );
  }

  const greeting = role === "mum" ? "Good evening, Mama Ada" : "Hi Auntie Ngozi";

  return (
    <div className="min-h-full w-full lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-10 lg:px-10">
      {/* Pitch panel (desktop only) */}
      <aside className="hidden lg:block justify-self-end max-w-[380px]">
        <Logo className="mb-8" />
        <h1 className="text-[44px] font-extrabold leading-[1.05] tracking-tight">
          Money home,
          <br />
          <span className="text-shu">with rules.</span>
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          <span className="font-jp text-ink">仕送り</span> (shiokuri) is money sent home to support family. Shiokuri lets the sender attach rules to it: a daily allowance, fees that can only reach the school, an
          emergency fund that needs family approval, and an AI agent that pays bills on a leash. Every rule is a Soroban contract on Stellar.
        </p>
        <div className="mt-6 flex flex-wrap gap-2 text-[11px] font-semibold">
          {["Soroban vault", "Passkey wallets", "x402-style agent payments", "USDC", "Guardian multisig"].map((t) => (
            <span key={t} className="rounded-full border border-line bg-paper px-3 py-1.5">
              {t}
            </span>
          ))}
        </div>
      </aside>

      {/* Phone */}
      <div className="mx-auto h-[100dvh] w-full lg:h-[860px] lg:w-[400px] lg:rounded-[52px] lg:border-[10px] lg:border-ink lg:shadow-[0_40px_80px_-30px_rgba(0,0,0,.45)]">
        <div className="relative flex h-full flex-col overflow-hidden bg-washi lg:rounded-[42px]">
          {/* Top bar */}
          <header className="flex items-center justify-between px-5 pb-3 pt-[max(env(safe-area-inset-top),18px)] lg:pt-6">
            <Logo />
            <div className="flex rounded-full bg-paper p-1 text-[12px] font-semibold shadow-sm border border-line">
              {(["mum", "sender"] as Role[]).map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    setRole(r);
                    setTab(r === "sender" ? "rules" : "home");
                  }}
                  className={cn("relative rounded-full px-3 py-1.5 transition-colors", role === r ? "text-white" : "text-muted")}
                >
                  {role === r && <motion.span layoutId="role" className="absolute inset-0 rounded-full bg-ink" />}
                  <span className="relative">{r === "mum" ? "👩🏾 Mum" : "👩🏾‍💼 Sender"}</span>
                </button>
              ))}
            </div>
          </header>

          <div className="px-5 pb-3">
            <div className="text-[20px] font-extrabold tracking-tight">{tab === "home" ? greeting : TABS.find((t) => t.id === tab)!.label}</div>
            <div className="text-[11px] font-medium text-muted">
              {isLive ? "Live · Stellar testnet vault" : "Demo mode · testnet-identical rules"}
            </div>
          </div>

          <main className="flex-1 overflow-y-auto no-scrollbar">
            {!s ? (
              v.loadError ? (
                <div className="m-4 rounded-3xl bg-shu-soft p-5 text-[13px] text-shu">
                  <div className="mb-1 font-bold">Couldn't read the vault</div>
                  <div className="break-words">{v.loadError}</div>
                  <button onClick={v.refresh} className="mt-3 font-semibold underline">
                    Try again
                  </button>
                </div>
              ) : (
                <div className="p-10 text-center text-muted">Loading vault…</div>
              )
            ) : (
              <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                {tab === "home" && (
                  <Home
                    s={s}
                    activity={v.activity}
                    onPay={() => setPay("spend")}
                    onPaySchool={() => setPay("school")}
                    onSos={() => setTab("family")}
                    onAgent={() => setTab("agent")}
                    onGrow={() => setGrowOpen(true)}
                    onStopGrow={stopGrowing}
                    busy={v.busy}
                  />
                )}
                {tab === "agent" && <AgentScreen s={s} v={v} role={role} />}
                {tab === "family" && <FamilyScreen s={s} v={v} role={role} />}
                {tab === "rules" && <RulesScreen s={s} v={v} role={role} />}
              </motion.div>
            )}
          </main>

          {/* Tab bar */}
          <nav className="absolute inset-x-4 bottom-4 z-20 flex justify-around rounded-[26px] border border-line bg-paper/90 p-2 shadow-[0_10px_30px_-12px_rgba(0,0,0,.25)] backdrop-blur">
            {TABS.map(({ id, label: l, icon: I }) => (
              <button key={id} onClick={() => setTab(id)} className="relative flex flex-1 flex-col items-center gap-0.5 py-1.5">
                {tab === id && <motion.span layoutId="tab" className="absolute inset-0 rounded-2xl bg-washi" />}
                <I size={20} className={cn("relative", tab === id ? "text-shu" : "text-muted")} />
                <span className={cn("relative text-[11px] font-semibold", tab === id ? "text-ink" : "text-muted")}>{l}</span>
              </button>
            ))}
          </nav>

          {s && (
            <Sheet open={!!pay} onClose={() => setPay(null)} title={pay === "school" ? "Pay school fees" : "Pay from allowance"}>
              {pay && <PayForm mode={pay} s={s} busy={v.busy === "pay"} onSubmit={submitPay} />}
            </Sheet>
          )}
          {s && s.pots.find((p) => p.name === "school") && (
            <Sheet open={growOpen} onClose={() => setGrowOpen(false)} title="Grow while it waits">
              <GrowRisks pot={s.pots.find((p) => p.name === "school")!} busy={v.busy === "grow"} onConfirm={startGrowing} />
            </Sheet>
          )}
          <OutcomeOverlay outcome={v.outcome} onClose={() => v.setOutcome(null)} />
        </div>
      </div>

      {/* Guided demo (desktop only) */}
      <aside className="hidden lg:block max-w-[340px]">
        <div className="text-[12px] font-bold uppercase tracking-[.1em] text-muted">Try to break it</div>
        <ol className="mt-4 space-y-3">
          {TRY.map(([t, d], i) => (
            <li key={t} className="flex gap-3 rounded-2xl border border-line bg-paper p-3.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-white">{i + 1}</span>
              <div>
                <div className="text-[14px] font-bold">{t}</div>
                <div className="text-[12.5px] leading-snug text-muted">{d}</div>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-[12px] leading-relaxed text-muted">
          Each refusal is the same error the Soroban contract returns, and in live mode it's a real failed transaction on Stellar testnet.
        </p>
      </aside>
    </div>
  );
}
