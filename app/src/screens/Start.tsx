// "Start a vault": the sender sets up a real vault on Stellar testnet from the
// app, then shares a link with the family. Each step asks one thing.
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Copy, ExternalLink, Fingerprint, Plus, Trash2, Wallet, X } from "lucide-react";
import { config, openVault } from "../lib/config";
import { createVault, validAddress, type NewVault } from "../lib/create";
import { encodeBook, saveBook, type Book } from "../lib/people";
import { walletAddress } from "../lib/wallet";
import { ngn } from "../lib/format";
import { Button, Group, Row, cn, haptic } from "../components/ui";
import { Seal } from "../components/Seal";
import { WalletReady } from "../components/WalletReady";

const STEPS = ["You", "Who receives", "Rules", "Family", "Create"];
const inDays = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a);
export const receiveLink = () => `${location.origin}${location.pathname}?receive`;

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | false; children: React.ReactNode }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block text-[14px] font-semibold">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12.5px] text-shu">{error}</span> : hint && <span className="mt-1 block text-[12.5px] leading-snug text-muted">{hint}</span>}
    </label>
  );
}
const input = "h-12 w-full rounded-[14px] bg-paper px-4 text-[15px] ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-ink";
const addrInput = `${input} font-mono text-[12.5px]`;

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="md"
      variant="outline"
      icon={done ? Check : Copy}
      className="w-full"
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? "Copied" : label}
    </Button>
  );
}

export function StartVault({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [me, setMe] = useState({ name: "", address: "" });
  const [mum, setMum] = useState({ name: "", address: "" });
  const [limit, setLimit] = useState("15000");
  const [school, setSchool] = useState({ on: true, name: "", address: "", due: inDays(90) });
  const [family, setFamily] = useState([
    { name: "", address: "" },
    { name: "", address: "" },
    { name: "", address: "" },
  ]);
  const [threshold, setThreshold] = useState(2);
  const [progress, setProgress] = useState<null | "deploy" | "school" | "done">(null);
  const [error, setError] = useState("");
  const [vaultId, setVaultId] = useState("");
  const [connecting, setConnecting] = useState(false);

  const limitUsd = Number(limit.replace(/[^\d]/g, "")) / config.ngnRate;
  const people = family.filter((f) => f.name.trim() || f.address.trim());
  const addrs = people.map((f) => f.address.trim());
  const dupes = addrs.some((a, i) => addrs.indexOf(a) !== i);
  const dueUnix = Math.floor(new Date(school.due).getTime() / 1000);
  // The school lock means nothing if fees can be paid to the receiver or the sender.
  const schoolClash = school.on && !!school.address.trim() && [mum.address.trim(), me.address].includes(school.address.trim());
  const mumIsGuardian = addrs.includes(mum.address.trim());
  const mumIsSender = !!mum.address.trim() && mum.address.trim() === me.address;

  const ok = [
    !!me.address && !!me.name.trim(),
    !!mum.name.trim() && validAddress(mum.address) && !mumIsSender,
    limitUsd > 0 && (!school.on || (!!school.name.trim() && validAddress(school.address) && !schoolClash && dueUnix > Date.now() / 1000 + 8 * 86400)),
    people.length >= 1 && people.every((f) => f.name.trim() && validAddress(f.address)) && !dupes && !mumIsGuardian && threshold >= 1 && threshold <= people.length,
    true,
  ];

  const book = (id: string): Book => {
    const names: Record<string, string> = { [me.address]: me.name.trim(), [mum.address.trim()]: mum.name.trim() };
    people.forEach((f) => (names[f.address.trim()] ??= f.name.trim()));
    const keys: Record<string, string> = { mum: mum.address.trim(), sender: me.address };
    const roles: Book["roles"] = { mum: mum.name.trim(), sender: me.name.trim() };
    if (school.on) {
      names[school.address.trim()] ??= school.name.trim();
      keys.school = school.address.trim();
      roles.school = school.name.trim();
    }
    void id;
    return { keys, names, roles };
  };
  const shareLink = (id: string) => `${location.origin}${location.pathname}?vault=${id}&book=${encodeBook(book(id))}`;

  async function connect() {
    setConnecting(true);
    setError("");
    try {
      setMe((m) => ({ ...m, address: "" }));
      const a = await walletAddress();
      setMe((m) => ({ ...m, address: a }));
    } catch (e) {
      setError(`Couldn't connect a wallet: ${(e as Error)?.message ?? e}`);
    } finally {
      setConnecting(false);
    }
  }

  async function create() {
    setError("");
    const v: NewVault = {
      mum: mum.address,
      dailyLimitUsd: limitUsd,
      guardians: people.map((f) => f.address),
      threshold,
      school: school.on ? { address: school.address, due: dueUnix } : undefined,
    };
    try {
      const id = await createVault(v, (s, info) => {
        setProgress(s);
        if (info) setVaultId(info);
      });
      saveBook(id, book(id));
      setVaultId(id);
      haptic([20, 40, 20]);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
      setProgress(null);
    }
  }

  const next = () => {
    haptic();
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  return (
    <motion.div className="absolute inset-0 z-[55] flex flex-col bg-washi" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}>
      <header className="flex items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),16px)] lg:pt-6">
        <button
          onClick={() => (step === 0 || progress === "done" ? onClose() : setStep(step - 1))}
          aria-label={step === 0 ? "Close" : "Back"}
          className="grid h-11 w-11 place-items-center rounded-full bg-paper ring-1 ring-line"
          disabled={!!progress && progress !== "done"}
        >
          {step === 0 || progress === "done" ? <X size={19} /> : <ArrowLeft size={19} />}
        </button>
        <div className="flex gap-1.5">
          {STEPS.map((s, i) => (
            <span key={s} className={cn("h-1.5 rounded-full transition-all", i === step ? "w-6 bg-shu" : i < step ? "w-1.5 bg-ink" : "w-1.5 bg-line")} />
          ))}
        </div>
        <span className="w-11" />
      </header>

      <div className="no-scrollbar flex-1 overflow-y-auto px-5 pb-8">
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.2 }}>
            <p className="mt-3 text-[13px] font-semibold text-muted">
              Step {step + 1} of {STEPS.length}
            </p>

            {step === 0 && (
              <>
                <h2 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Start a vault</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">
                  You'll create your own vault on Stellar testnet, with your family's rules. It's yours: nobody else, us included, can change the rules or move the money.
                </p>
                <div className="mt-5 rounded-[18px] bg-paper p-4 ring-1 ring-line/80">
                  <p className="text-[14px] font-semibold">You'll need</p>
                  <ul className="mt-2 space-y-1.5 text-[13.5px] leading-snug text-muted">
                    <li>A Stellar wallet set to testnet, like Freighter, with some free test XLM for fees</li>
                    <li>The address of the person receiving. They can make one with their fingerprint</li>
                    <li>The addresses of 1 to 3 relatives who'll guard the emergency fund</li>
                  </ul>
                </div>
                <Field label="Your name" hint="How the family will see you in the app.">
                  <input className={input} value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} placeholder="e.g. Auntie Ngozi" />
                </Field>
                <Field label="Your wallet" hint={me.address ? undefined : "You'll sign to create the vault, then add money from this wallet."}>
                  {me.address ? (
                    <div className="flex items-center gap-3 rounded-[14px] bg-matcha-soft px-4 py-3">
                      <Check size={18} className="text-matcha" />
                      <span className="flex-1 font-mono text-[13px]">{short(me.address)}</span>
                      <button onClick={connect} className="text-[13px] font-semibold text-muted">
                        Change
                      </button>
                    </div>
                  ) : (
                    <Button variant="ink" icon={Wallet} className="w-full" loading={connecting} onClick={connect}>
                      Connect your wallet
                    </Button>
                  )}
                </Field>
                {me.address && <WalletReady key={me.address} />}
              </>
            )}

            {step === 1 && (
              <>
                <h2 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Who receives the money?</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">They'll spend it under the rules, approving each payment with their fingerprint.</p>
                <Field label="Their name">
                  <input className={input} value={mum.name} onChange={(e) => setMum({ ...mum, name: e.target.value })} placeholder="e.g. Mama Ada" />
                </Field>
                <Field label="Their Stellar address" error={
                    (!!mum.address && !validAddress(mum.address) && "That isn't a Stellar address. It starts with G or C.") ||
                    (mumIsSender && "That's your own wallet. Use the receiver's address, so only they can spend.")
                  }>
                  <input className={addrInput} value={mum.address} onChange={(e) => setMum({ ...mum, address: e.target.value })} placeholder="C… or G…" />
                </Field>
                <div className="mt-4 rounded-[18px] bg-paper p-4 ring-1 ring-line/80">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-ink text-white">
                      <Fingerprint size={19} />
                    </span>
                    <div>
                      <p className="text-[14px] font-semibold">No wallet? Send them this link</p>
                      <p className="mt-0.5 text-[13px] leading-snug text-muted">On their phone, it makes a wallet secured by their fingerprint and shows the address to send back to you. No app, no seed phrase.</p>
                    </div>
                  </div>
                  <div className="mt-3">
                    <CopyButton text={receiveLink()} label="Copy the link" />
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h2 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Set the rules</h2>
                <div className="mt-4 flex items-center gap-3">
                  <Seal kind="daily" size={40} />
                  <p className="text-[15px] font-bold">Daily allowance</p>
                </div>
                <Field label="Most they can spend in a day" hint={limitUsd > 0 ? `${ngn(limitUsd)} a day. You can change it later.` : undefined}>
                  <span className="flex items-center gap-2 rounded-[14px] bg-paper px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink">
                    <span className="text-[16px] font-semibold text-muted">₦</span>
                    <input inputMode="numeric" className="num h-12 w-full bg-transparent text-[16px] font-semibold outline-none" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d,]/g, ""))} />
                  </span>
                </Field>

                <div className="mt-7 flex items-center gap-3">
                  <Seal kind="school" size={40} />
                  <p className="flex-1 text-[15px] font-bold">Locked school fees</p>
                  <button
                    role="switch"
                    aria-checked={school.on}
                    aria-label="Lock school fees"
                    onClick={() => setSchool({ ...school, on: !school.on })}
                    className={cn("relative h-7 w-12 rounded-full transition", school.on ? "bg-ink" : "bg-line")}
                  >
                    <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", school.on ? "left-6" : "left-1")} />
                  </button>
                </div>
                {school.on ? (
                  <>
                    <Field label="School's name">
                      <input className={input} value={school.name} onChange={(e) => setSchool({ ...school, name: e.target.value })} placeholder="e.g. Greenfield College" />
                    </Field>
                    <Field label="School's Stellar address" hint="School fees can only ever be paid here. Changing it later needs two people and 48 hours." error={
                        (!!school.address && !validAddress(school.address) && "That isn't a Stellar address.") ||
                        (schoolClash && "Use the school's own address. If it's the receiver's or yours, the fees aren't locked to the school.")
                      }>
                      <input className={addrInput} value={school.address} onChange={(e) => setSchool({ ...school, address: e.target.value })} placeholder="G…" />
                    </Field>
                    <Field label="When are fees due?" error={dueUnix <= Date.now() / 1000 + 8 * 86400 && "Pick a date more than a week away."}>
                      <input type="date" className={input} value={school.due} min={inDays(8)} onChange={(e) => setSchool({ ...school, due: e.target.value })} />
                    </Field>
                  </>
                ) : (
                  <p className="mt-2 text-[13px] text-muted">You can still use the allowance and emergency fund.</p>
                )}
              </>
            )}

            {step === 3 && (
              <>
                <h2 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Who guards the emergency fund?</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">
                  Relatives who approve emergency money, and changes to the school's account. Pick people other than you if you can.
                </p>
                {family.map((f, i) => (
                  <div key={i} className="mt-4 rounded-[18px] bg-paper p-3.5 ring-1 ring-line/80">
                    <div className="flex items-center gap-2">
                      <input className={cn(input, "h-11 flex-1")} value={f.name} onChange={(e) => setFamily(family.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`Relative ${i + 1}'s name`} />
                      {family.length > 1 && (
                        <button aria-label="Remove" onClick={() => setFamily(family.filter((_, j) => j !== i))} className="grid h-11 w-11 place-items-center rounded-full text-muted">
                          <Trash2 size={17} />
                        </button>
                      )}
                    </div>
                    <input className={cn(addrInput, "mt-2 h-11")} value={f.address} onChange={(e) => setFamily(family.map((x, j) => (j === i ? { ...x, address: e.target.value } : x)))} placeholder="Their Stellar address, G… or C…" />
                    {!!f.address && !validAddress(f.address) && <p className="mt-1 text-[12.5px] text-shu">That isn't a Stellar address.</p>}
                  </div>
                ))}
                {dupes && <p className="mt-2 text-[13px] text-shu">Each relative needs their own address.</p>}
                {mumIsGuardian && <p className="mt-2 text-[13px] text-shu">{mum.name || "The receiver"} can't guard their own emergency fund. Pick other relatives.</p>}
                {family.length < 5 && (
                  <button onClick={() => setFamily([...family, { name: "", address: "" }])} className="mt-3 flex items-center gap-2 px-1 text-[14px] font-semibold text-shu">
                    <Plus size={16} /> Add a relative
                  </button>
                )}
                <p className="mb-2 mt-6 text-[14px] font-semibold">How many must approve?</p>
                <div className="flex gap-2">
                  {Array.from({ length: Math.max(1, people.length) }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      onClick={() => setThreshold(n)}
                      className={cn("num h-11 flex-1 rounded-[14px] text-[15px] font-semibold ring-1", threshold === n ? "bg-ink text-white ring-ink" : "bg-paper ring-line")}
                    >
                      {n} of {Math.max(1, people.length)}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 4 && !vaultId && (
              <>
                <h2 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">Check and create</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">These rules are written into the contract. Read them once more.</p>
                <div className="mt-4">
                  <Group>
                    <Row leading={<Seal kind="approved" size={36} />} title={`${mum.name} receives`} sub={short(mum.address.trim())} />
                    <Row leading={<Seal kind="daily" size={36} />} title={`Up to ${ngn(limitUsd)} a day`} sub="Spend anywhere, every payment on record" />
                    {school.on && <Row leading={<Seal kind="school" size={36} />} title={`School fees only to ${school.name}`} sub={`Due ${new Date(school.due).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}`} />}
                    <Row leading={<Seal kind="emergency" size={36} />} title={`Emergency: ${threshold} of ${people.length} approve`} sub={people.map((f) => f.name).join(", ")} />
                  </Group>
                </div>
                <p className="mt-4 px-1 text-[13px] leading-snug text-muted">
                  The vault holds Circle's testnet USDC. Your wallet will ask you to sign {school.on ? "twice: once to create the vault, once to lock the school fees" : "once"}.
                </p>
              </>
            )}

            {step === 4 && (progress || vaultId) && (
              <div className="mt-4 space-y-2">
                {[
                  ["deploy", "Creating your vault on Stellar"],
                  ...(school.on ? [["school", `Locking school fees to ${school.name}`]] : []),
                ].map(([k, t]) => {
                  const order = ["deploy", "school", "done"];
                  const done = order.indexOf(progress ?? "done") > order.indexOf(k);
                  const active = progress === k;
                  return (
                    <div key={k} className="flex items-center gap-3 rounded-[16px] bg-paper p-3.5 ring-1 ring-line/80">
                      <span className={cn("grid h-7 w-7 place-items-center rounded-full", done ? "bg-matcha text-white" : active ? "bg-ink text-white" : "ring-1 ring-line")}>
                        {done ? <Check size={15} strokeWidth={3} /> : active ? <motion.span className="h-2 w-2 rounded-full bg-white" animate={{ scale: [1, 1.6, 1] }} transition={{ repeat: Infinity, duration: 0.8 }} /> : null}
                      </span>
                      <span className="flex-1 text-[14px] font-semibold">{t}</span>
                      {active && <span className="text-[12.5px] text-muted">Sign in your wallet</span>}
                    </div>
                  );
                })}
              </div>
            )}

            {progress === "done" && vaultId && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <div className="mt-6 flex justify-center">
                  <motion.span initial={{ scale: 2.4, rotate: -25, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 16 }}>
                    <Seal kind="approved" size={96} />
                  </motion.span>
                </div>
                <h2 className="mt-4 text-center text-[26px] font-extrabold tracking-[-0.03em]">Your vault is live</h2>
                <a href={`${config.explorer}/contract/${vaultId}`} target="_blank" rel="noreferrer" className="mt-1 flex items-center justify-center gap-1 font-mono text-[12.5px] text-muted">
                  {short(vaultId)} <ExternalLink size={12} />
                </a>
                <p className="mt-5 text-[14px] font-semibold">Send this link to {mum.name} and the family</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">It opens this vault with everyone's names. Each person signs with their own wallet or fingerprint.</p>
                <div className="mt-3">
                  <CopyButton text={shareLink(vaultId)} label="Copy the family link" />
                </div>
                <Button className="mt-3 w-full" onClick={() => openVault(vaultId, encodeBook(book(vaultId)))}>
                  Open my vault and add money
                </Button>
              </motion.div>
            )}

            {error && <p className="mt-4 break-words rounded-[16px] bg-shu-soft p-3.5 text-[13px] leading-snug text-shu">{error}</p>}
          </motion.div>
        </AnimatePresence>
      </div>

      {!vaultId && (
        <div className="border-t border-line/70 bg-washi px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          {step < 4 ? (
            <Button className="w-full" disabled={!ok[step]} onClick={next}>
              Continue
            </Button>
          ) : (
            <Button className="w-full" loading={!!progress} onClick={create}>
              {progress ? "Creating" : "Create the vault"}
            </Button>
          )}
        </div>
      )}
    </motion.div>
  );
}
