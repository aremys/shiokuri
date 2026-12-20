import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Seal, type SealKind } from "../components/Seal";
import { Button, Group, Row, cn } from "../components/ui";
import { config, isLive, openVault } from "../lib/config";
import { useState as useStateW } from "react";
import { Copy, Check } from "lucide-react";
import { bookParam, currentBook, currentVaultId, customVault, NAMES, saveBook } from "../lib/people";

const STEPS: { seals: SealKind[]; title: string; body: string }[] = [
  {
    seals: ["approved"],
    title: "Money from family, with rules attached",
    body: "仕送り, shiokuri, is money sent home to support family. Auntie Ngozi sends it from London. Mama Ada spends it in Lagos.",
  },
  {
    seals: ["daily", "school", "emergency", "agent"],
    title: "Every part has a rule",
    body: "A daily allowance. School fees that only reach the school. An emergency fund the family unlocks together. Bills paid by an agent on a short leash.",
  },
  {
    seals: ["refused"],
    title: "The rule decides, on Stellar",
    body: "Each payment is stamped approved or refused by a contract on Stellar. When it's refused, no money moves, and you see exactly which rule said no.",
  },
];

const KEY = "shk-welcome-seen";
export const welcomeSeen = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export function Welcome({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const last = i === STEPS.length - 1;
  const done = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode */
    }
    setI(0);
    onClose();
  };
  const step = STEPS[i];

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="absolute inset-0 z-[60] flex flex-col bg-washi px-6 pb-8 pt-[max(env(safe-area-inset-top),28px)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="flex justify-end">
            <button onClick={done} className="rounded-full px-3 py-1.5 text-[14px] font-semibold text-muted">
              Skip
            </button>
          </div>
          <div className="flex flex-1 flex-col justify-center">
            <AnimatePresence mode="wait">
              <motion.div key={i} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.28 }}>
                <div className="mb-8 flex h-[92px] items-center">
                  {step.seals.map((k, j) => (
                    <motion.div
                      key={k}
                      className={cn("rounded-full bg-washi", j > 0 && "-ml-3")}
                      initial={{ scale: 2.4, opacity: 0, rotate: -30 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      transition={{ delay: 0.15 + j * 0.12, type: "spring", stiffness: 380, damping: 16 }}
                    >
                      <Seal kind={k} size={step.seals.length > 1 ? 72 : 92} tilt={-10 + j * 6} />
                    </motion.div>
                  ))}
                </div>
                <h2 className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em]">{step.title}</h2>
                <p className="mt-4 text-[16px] leading-relaxed text-muted">{step.body}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mb-6 flex gap-1.5">
            {STEPS.map((_, j) => (
              <span key={j} className={cn("h-1.5 rounded-full transition-all", j === i ? "w-7 bg-shu" : "w-1.5 bg-line")} />
            ))}
          </div>
          <Button className="w-full" onClick={() => (last ? done() : setI(i + 1))}>
            {last ? "Open the vault" : "Next"}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The "?" sheet: what each part of the app is for. */
/** Fix the names shown for a vault made in the app (stored on this device and in its share link). */
function EditNames() {
  const book = currentBook();
  const [open, setOpen] = useStateW(false);
  const [mum, setMum] = useStateW(book?.roles?.mum ?? NAMES.mum);
  const [sender, setSender] = useStateW(book?.roles?.sender ?? NAMES.sender);
  const [school, setSchool] = useStateW(book?.roles?.school ?? (book?.keys.school ? book.names[book.keys.school] ?? "" : ""));
  if (!book) return null;
  const field = "h-11 w-full rounded-[12px] bg-paper px-3.5 text-[15px] ring-1 ring-line outline-none focus:ring-2 focus:ring-ink";
  const save = () => {
    const next = { ...book, roles: { mum: mum.trim(), sender: sender.trim(), ...(book.keys.school ? { school: school.trim() } : {}) } };
    saveBook(currentVaultId, next);
    openVault(currentVaultId);
  };
  if (!open) return <Row onClick={() => setOpen(true)} title="Edit names" sub="Fix how people and the school are named in this vault." />;
  return (
    <div className="space-y-2.5 p-4">
      <p className="text-[14px] font-semibold">Edit names</p>
      <label className="block text-[13px] text-muted">
        Receives the money
        <input className={`${field} mt-1 text-ink`} value={mum} onChange={(e) => setMum(e.target.value)} />
      </label>
      <label className="block text-[13px] text-muted">
        Sends the money
        <input className={`${field} mt-1 text-ink`} value={sender} onChange={(e) => setSender(e.target.value)} />
      </label>
      {book.keys.school && (
        <label className="block text-[13px] text-muted">
          School
          <input className={`${field} mt-1 text-ink`} value={school} onChange={(e) => setSchool(e.target.value)} />
        </label>
      )}
      <Button size="md" className="w-full" disabled={!mum.trim() || !sender.trim()} onClick={save}>
        Save names
      </Button>
      <p className="text-[12px] leading-snug text-muted">Names live on this phone and in the share link, not on Stellar. Share the vault again so others see them.</p>
    </div>
  );
}

export function HelpContent({ onReplay, onStart, onReceive }: { onReplay: () => void; onStart: () => void; onReceive: () => void }) {
  const [copied, setCopied] = useStateW(false);
  return (
    <div>
      <Group>
        <Row leading={<Seal kind="daily" size={36} />} title="Home" sub="What you can spend today, and quick actions." />
        <Row leading={<Seal kind="school" size={36} />} title="Money" sub="Every part of the vault and its rule. The sender changes rules here." />
        <Row leading={<Seal kind="agent" size={36} />} title="Bills" sub="The agent that pays data and electricity, and how to turn it off." />
        <Row leading={<Seal kind="emergency" size={36} />} title="Family" sub="Ask for emergency money. Relatives approve here." />
      </Group>
      <div className="mt-4 rounded-[18px] bg-washi p-4 text-[13.5px] leading-relaxed text-muted">
        <p className="font-semibold text-ink">Switch between people</p>
        <p className="mt-1">Use the name at the top to see the app as Mama Ada, who receives, or Auntie Ngozi, who sends.</p>
        <p className="mt-3 font-semibold text-ink">{isLive ? "This is the live vault" : "This is the demo"}</p>
        <p className="mt-1">
          {isLive
            ? "Every action is a real transaction on Stellar testnet."
            : "Same rules as the contract on Stellar testnet, running in your browser. Try to break them: spend too much, send school fees elsewhere."}
        </p>
      </div>
      <h4 className="mb-2 mt-6 text-[15px] font-bold">Use it for real</h4>
      <Group>
        <Row onClick={onStart} title="Start a vault" sub="Set up your own family's vault on Stellar testnet, from your wallet." />
        <Row onClick={onReceive} title="Get an address to receive" sub="For the person receiving: a wallet secured by your fingerprint." />
        {isLive ? (
          <>
            <Row
              onClick={() => {
                const u = new URL(location.href);
                u.search = `?vault=${config.vaultId}${bookParam ? `&book=${bookParam}` : ""}`;
                navigator.clipboard?.writeText(u.toString());
                setCopied(true);
              }}
              title={copied ? "Link copied" : "Share this vault"}
              sub="Copy a link that opens this vault on another phone."
              trailing={copied ? <Check size={17} className="text-matcha" /> : <Copy size={17} className="text-muted" />}
            />
            {customVault && <EditNames />}
            <Row onClick={() => openVault("")} title="Back to the demo" sub="Leave this vault. You can open it again from its link." />
          </>
        ) : null}
      </Group>
      <Button variant="outline" className="mt-4 w-full" onClick={onReplay}>
        Show the welcome again
      </Button>
    </div>
  );
}
