import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeftRight, Bot, CircleHelp, House, Users, Wallet, type LucideIcon } from "lucide-react";
import { useVault } from "./lib/useVault";
import { vault } from "./lib/vault";
import { isLive } from "./lib/config";
import { ngn } from "./lib/format";
import { NAMES, label, PLACES } from "./lib/people";
import { Home, ActivityList, PaymentRecord } from "./screens/Home";
import { MoneyScreen } from "./screens/Money";
import { BillsScreen } from "./screens/Bills";
import { FamilyScreen } from "./screens/Family";
import { PayForm } from "./screens/Pay";
import { GrowRisks } from "./screens/Grow";
import { AddMoneyForm } from "./screens/AddMoney";
import { StartVault } from "./screens/Start";
import { Receive } from "./screens/Receive";
import { Welcome, HelpContent, welcomeSeen } from "./screens/Welcome";
import { OutcomeOverlay } from "./components/OutcomeOverlay";
import { Seal, type SealKind } from "./components/Seal";
import { Button, Logo, Sheet, cn, haptic } from "./components/ui";

type Tab = "home" | "money" | "bills" | "family";
type Role = "mum" | "sender";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "money", label: "Money", icon: Wallet },
  { id: "bills", label: "Bills", icon: Bot },
  { id: "family", label: "Family", icon: Users },
];

const TITLES: Record<Tab, string> = { home: "", money: "Your money and its rules", bills: "Bills", family: "Family" };

const TRY: { seal: SealKind; t: string; d: string }[] = [
  { seal: "daily", t: "Spend too much", d: "Send money, pick the market, type ₦18,000. The daily allowance rule refuses it." },
  { seal: "school", t: "Send school fees elsewhere", d: "Pay school fees to \"A different account\". The school fees rule refuses it." },
  { seal: "approved", t: "Pay the school", d: "Same money, the right school. It goes through." },
  { seal: "agent", t: "Watch the agent", d: isLive ? "Run npm run demo in the agent folder. Two bills pass, the third hits the limit, the bet is refused." : "Bills, then Run today's bills. Two pass, the third hits the limit, the bet is refused." },
  { seal: "emergency", t: "Unlock the emergency fund", d: "Family, ask for help, then approve as two relatives. The money moves." },
  { seal: "grow", t: "Grow it while it waits", d: "Money, school fees, Grow it while it waits. Read the risks, then watch it earn." },
];

const initials = (n: string) =>
  n
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default function App() {
  const v = useVault();
  const [tab, setTab] = useState<Tab>("home");
  const [role, setRole] = useState<Role>("mum");
  const [pay, setPay] = useState<null | "spend" | "school">(null);
  const [growOpen, setGrowOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [addTo, setAddTo] = useState<string | null>(null);
  // ?start opens "Start a vault", ?receive opens "Get your address".
  const [flow, setFlowState] = useState<null | "start" | "receive">(() => {
    const q = new URLSearchParams(location.search);
    return q.has("start") ? "start" : q.has("receive") ? "receive" : null;
  });
  const setFlow = (f: null | "start" | "receive") => {
    setFlowState(f);
    const url = new URL(location.href);
    url.searchParams.delete("start");
    url.searchParams.delete("receive");
    if (f) url.searchParams.set(f, "");
    history.replaceState(null, "", url.toString().replace(/=(&|$)/, "$1"));
  };
  const [welcome, setWelcome] = useState(() => !welcomeSeen());
  const s = v.state;
  const mainRef = useRef<HTMLElement>(null);
  // A new tab or person always starts at the top.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [tab, role]);

  async function submitPay(to: string, amount: number, note: string) {
    const place = PLACES[to]?.name ?? label(to);
    const isSchool = pay === "school";
    setPay(null);
    await v.run(
      "pay",
      { kind: isSchool ? "pot" : "spend", title: isSchool ? `School fees to ${place}` : `Paid ${place}`, amount, note: note || undefined, okTitle: `${ngn(amount)} sent`, okSub: note ? `to ${place}, for ${note.toLowerCase()}` : `to ${place}` },
      () => (isSchool ? vault.payPot("school", to, amount) : vault.spend(to, amount, note)),
    );
  }
  async function addMoney(target: string, amount: number, partName: string) {
    setAddTo(null);
    await v.run(
      "fund",
      {
        kind: "fund",
        title: `Added to ${partName.toLowerCase()}`,
        amount,
        okTitle: `${ngn(amount)} added`,
        okSub: target === "school" ? `to school fees. It can only be paid to the school.` : `to the ${partName.toLowerCase()}.`,
      },
      () => vault.fund(target, amount),
    );
  }
  async function startGrowing() {
    setGrowOpen(false);
    await v.run(
      "grow",
      { kind: "grow", title: "School fees started growing", okTitle: "Your school fees are growing", okSub: "They come home by themselves 7 days before fees are due. Bring them home any time." },
      () => vault.growPot("school"),
    );
  }
  async function stopGrowing() {
    await v.run(
      "stopgrow",
      { kind: "grow", title: "School fees brought home", okTitle: "School fees are home", okSub: "Back in the school fees pot. Interest went to the daily allowance." },
      () => vault.stopGrowing("school"),
    );
  }
  const switchRole = () => {
    haptic();
    setRole((r) => (r === "mum" ? "sender" : "mum"));
    setTab("home");
  };
  const go = (t: Tab) => {
    haptic();
    setTab(t);
  };

  return (
    <div className="min-h-full w-full lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-12 lg:px-10">
      {/* About (desktop) */}
      <aside className="hidden max-w-[390px] justify-self-end lg:block">
        <Logo className="mb-10" />
        <h1 className="text-[46px] font-extrabold leading-[1.02] tracking-[-0.035em]">
          Money sent home, with rules that can't be broken.
        </h1>
        <p className="mt-5 text-[16px] leading-relaxed text-muted">
          <span className="font-jp text-ink">仕送り</span>, shiokuri, is money sent home to support family. Here the sender splits it into parts, and each part keeps its own rule in a Soroban contract on Stellar.
        </p>
        <div className="mt-7 flex items-center">
          {(["daily", "school", "emergency", "agent", "grow"] as SealKind[]).map((k, i) => (
            <span key={k} className={cn("rounded-full bg-washi", i > 0 && "-ml-2")}>
              <Seal kind={k} size={48} tilt={-8 + i * 4} />
            </span>
          ))}
        </div>
        <p className="mt-4 text-[13.5px] text-muted">{isLive ? "Live on Stellar testnet." : "Demo mode, with the same rules as the testnet contract."}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button size="md" variant="ink" onClick={() => setFlow("start")}>
            Start a real vault on testnet
          </Button>
          <Button size="md" variant="outline" onClick={() => setFlow("receive")}>
            Get an address to receive
          </Button>
        </div>
      </aside>

      {/* Phone */}
      <div className="mx-auto h-[100dvh] w-full lg:h-[880px] lg:w-[410px] lg:rounded-[54px] lg:border-[10px] lg:border-ink lg:shadow-[0_50px_90px_-30px_rgba(0,0,0,.5)]">
        <div className="relative flex h-full flex-col overflow-hidden bg-washi lg:rounded-[44px]">
          <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-[max(env(safe-area-inset-top),16px)] lg:pt-6">
            <motion.button whileTap={{ scale: 0.96 }} onClick={switchRole} aria-label="Switch person" className="flex items-center gap-2.5 rounded-full bg-paper py-1.5 pl-1.5 pr-3.5 ring-1 ring-line">
              <span className={cn("grid h-8 w-8 place-items-center rounded-full text-[12px] font-bold text-white", role === "mum" ? "bg-shu" : "bg-ink")}>{initials(role === "mum" ? NAMES.mum : NAMES.sender)}</span>
              <span className="text-left leading-tight">
                <span className="block text-[13.5px] font-semibold">{role === "mum" ? NAMES.mum : NAMES.sender}</span>
                <span className="block text-[11.5px] text-muted">{role === "mum" ? "Receives" : "Sends"}</span>
              </span>
              <ArrowLeftRight size={14} className="ml-1 text-muted" />
            </motion.button>
            <button onClick={() => setHelpOpen(true)} aria-label="How this works" className="flex items-center gap-1.5 rounded-full bg-paper px-3.5 py-2.5 text-[13.5px] font-semibold ring-1 ring-line">
              <CircleHelp size={17} /> Help
            </button>
          </header>

          <div className="px-5 pb-4 pt-3">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em]">
              {tab === "home" ? `${greeting()}, ${role === "mum" ? NAMES.mum : NAMES.senderShort}` : TITLES[tab]}
            </h1>
          </div>

          <main ref={mainRef} className="no-scrollbar flex-1 overflow-y-auto">
            {!s ? (
              v.loadError ? (
                <div className="m-4 rounded-[22px] bg-shu-soft p-5 text-[14px] text-shu">
                  <p className="font-bold">Couldn't read the vault</p>
                  <p className="mt-1 break-words">{v.loadError}</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={v.refresh}>
                    Try again
                  </Button>
                </div>
              ) : (
                <div className="grid h-60 place-items-center">
                  <motion.span animate={{ rotate: [0, -12, 0], scale: [1, 0.92, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                    <Seal kind="approved" size={56} />
                  </motion.span>
                </div>
              )
            ) : (
              <AnimatePresence mode="wait">
                <motion.div key={tab + role} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  {tab === "home" && (
                    <Home
                      s={s}
                      role={role}
                      activity={v.activity}
                      onSend={() => setPay("spend")}
                      onSchool={() => (role === "mum" ? setPay("school") : go("money"))}
                      onEmergency={() => go("family")}
                      onBills={() => go("bills")}
                      onMoney={() => go("money")}
                      onActivity={() => setActivityOpen(true)}
                      onAddMoney={() => setAddTo("allowance")}
                    />
                  )}
                  {tab === "money" && (
                    <MoneyScreen
                      s={s}
                      v={v}
                      role={role}
                      onPaySchool={() => setPay("school")}
                      onGrow={() => setGrowOpen(true)}
                      onStopGrow={stopGrowing}
                      onFamily={() => go("family")}
                      onBills={() => go("bills")}
                      onAdd={(t) => setAddTo(t)}
                    />
                  )}
                  {tab === "bills" && <BillsScreen s={s} v={v} role={role} />}
                  {tab === "family" && <FamilyScreen s={s} v={v} role={role} />}
                </motion.div>
              </AnimatePresence>
            )}
          </main>

          <nav aria-label="Sections" className="absolute inset-x-3 bottom-[max(env(safe-area-inset-bottom),12px)] z-20 flex rounded-[26px] bg-paper/92 p-1.5 shadow-[0_14px_34px_-14px_rgba(0,0,0,.3)] ring-1 ring-line backdrop-blur-md">
            {TABS.map(({ id, label: l, icon: I }) => (
              <button key={id} onClick={() => go(id)} aria-current={tab === id ? "page" : undefined} className="relative flex flex-1 flex-col items-center gap-0.5 py-2">
                {tab === id && <motion.span layoutId="tab" className="absolute inset-0 rounded-[20px] bg-ink" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <I size={20} strokeWidth={2.1} className={cn("relative", tab === id ? "text-white" : "text-muted")} />
                <span className={cn("relative text-[11.5px] font-semibold", tab === id ? "text-white" : "text-muted")}>{l}</span>
              </button>
            ))}
          </nav>

          {s && (
            <Sheet
              open={!!pay}
              onClose={() => setPay(null)}
              title={pay === "school" ? "Pay school fees" : "Send money"}
              sub={pay === "school" ? "From the school fees pot." : "From today's allowance."}
            >
              {pay && <PayForm mode={pay} s={s} busy={v.busy === "pay"} onSubmit={submitPay} />}
            </Sheet>
          )}
          {s?.pots.find((p) => p.name === "school") && (
            <Sheet open={growOpen} onClose={() => setGrowOpen(false)} title="Grow it while it waits" sub="School fees can earn interest until they're needed. It's your choice.">
              <GrowRisks pot={s.pots.find((p) => p.name === "school")!} busy={v.busy === "grow"} onConfirm={startGrowing} />
            </Sheet>
          )}
          {s && (
            <Sheet open={!!addTo} onClose={() => setAddTo(null)} title="Add money" sub="From your Stellar wallet into the vault. Each part keeps its rule.">
              {addTo && <AddMoneyForm s={s} start={addTo} busy={v.busy === "fund"} onSubmit={addMoney} />}
            </Sheet>
          )}
          <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} title="How Shiokuri works" sub="Money sent home, split into parts. Each part has one rule.">
            <HelpContent
              onReplay={() => {
                setHelpOpen(false);
                setWelcome(true);
              }}
              onStart={() => {
                setHelpOpen(false);
                setFlow("start");
              }}
              onReceive={() => {
                setHelpOpen(false);
                setFlow("receive");
              }}
            />
          </Sheet>
          <Sheet open={activityOpen} onClose={() => setActivityOpen(false)} title="All activity" sub={isLive ? "Every payment out of the vault, from Stellar." : "Everything paid or refused, newest first."}>
            {isLive && s ? <PaymentRecord payments={s.payments} /> : <ActivityList items={v.activity} />}
          </Sheet>

          <OutcomeOverlay outcome={v.outcome} onClose={() => v.setOutcome(null)} />
          <Welcome open={welcome && !flow} onClose={() => setWelcome(false)} />
          <AnimatePresence>
            {flow === "start" && <StartVault key="start" onClose={() => setFlow(null)} />}
            {flow === "receive" && <Receive key="receive" onClose={() => setFlow(null)} />}
          </AnimatePresence>
        </div>
      </div>

      {/* Guided demo (desktop) */}
      <aside className="hidden max-w-[350px] lg:block">
        <h2 className="text-[20px] font-bold tracking-tight">Try to break it</h2>
        <p className="mt-1 text-[14px] text-muted">Every refusal is the contract's own error.</p>
        <ul className="mt-5 space-y-2.5">
          {TRY.map(({ seal, t, d }) => (
            <li key={t} className="flex gap-3.5 rounded-[20px] bg-paper p-3.5 ring-1 ring-line/80">
              <Seal kind={seal} size={36} />
              <div>
                <p className="text-[14.5px] font-semibold">{t}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{d}</p>
              </div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
