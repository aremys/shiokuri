// Changing where a locked pot can pay: two people, then a 48-hour wait in which
// anyone in the family can cancel. Mirrors propose/approve/cancel/apply_recipient.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeftRight, Check, ShieldCheck, X } from "lucide-react";
import type { Pot, VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { CHANGE_HOUR, isLive } from "../lib/config";
import { label, NAMES, PEOPLE } from "../lib/people";
import { Button, Meter, Sheet, cn } from "../components/ui";

type V = ReturnType<typeof useVault>;
const WAIT_HOURS = 48;

const nameOf = (who: string) =>
  who === "mum" ? NAMES.mum : who === "sender" ? NAMES.sender : label(who);

function useNow() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Step({ done, active, title, sub }: { done: boolean; active?: boolean; title: string; sub?: string }) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold",
          done ? "bg-matcha text-white" : active ? "bg-ink text-white" : "bg-paper text-muted ring-1 ring-line",
        )}
      >
        {done ? <Check size={14} strokeWidth={3} /> : null}
      </span>
      <span className="pb-3">
        <span className={cn("block text-[14px] font-semibold leading-snug", !done && !active && "text-muted")}>{title}</span>
        {sub && <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{sub}</span>}
      </span>
    </li>
  );
}

export function ChangeAccount({ s, v, role, pot }: { s: VaultState; v: V; role: "mum" | "sender"; pot: Pot }) {
  const change = s.changes[pot.name];
  const [open, setOpen] = useState(false);
  const [addr, setAddr] = useState(isLive ? "" : "school_new");
  const now = useNow();
  const me = role;

  const propose = async () => {
    setOpen(false);
    await v.run(
      "propose",
      {
        kind: "change",
        title: "Asked to change the school's account",
        okTitle: "Change proposed",
        okSub: "Nothing changes yet. Someone else in the family has to approve, then there's a 48-hour wait.",
      },
      () => vault.proposeRecipient(me, pot.name, addr.trim()),
    );
  };
  const approve = (by: string) =>
    v.run(
      `approve-change-${by}`,
      { kind: "change", title: `${nameOf(by)} approved the account change`, okTitle: "Approved", okSub: "The 48-hour wait has started. Anyone in the family can still cancel." },
      () => vault.approveRecipient(by, pot.name, change!.newRecipient),
    );
  const cancel = () =>
    v.run(
      "cancel-change",
      { kind: "change", title: "Account change cancelled", okTitle: "Change cancelled", okSub: `School fees still only go to ${label(pot.recipient)}.` },
      () => vault.cancelRecipient(me, pot.name),
    );
  const apply = () =>
    v.run(
      "apply-change",
      { kind: "change", title: "School account changed", okTitle: "New account is active", okSub: `School fees now only go to ${label(change!.newRecipient)}.` },
      () => vault.applyRecipient(pot.name),
    );

  if (!change)
    return (
      <>
        <button onClick={() => setOpen(true)} className="mt-3 flex w-full items-center gap-2 rounded-[14px] px-1 py-2 text-left text-[13.5px] font-semibold text-muted">
          <ArrowLeftRight size={15} /> School changed its account?
        </button>
        <Sheet open={open} onClose={() => setOpen(false)} title="Change the school's account" sub="For when the school really has a new account.">
          <div className="rounded-[18px] bg-washi p-4">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <ShieldCheck size={17} className="text-matcha" /> How we keep this safe
            </div>
            <ol className="mt-3">
              <Step done={false} active title="You propose the new account" />
              <Step done={false} title="Someone else in the family approves" sub={`${NAMES.mum}, ${NAMES.sender} or a guardian. Not the person who proposed it.`} />
              <Step done={false} title="A 48-hour wait" sub="Everyone can see the change. Anyone can cancel it, for example after calling the school." />
              <Step done={false} title="The new account takes over" sub="Until then, fees can still only go to the old account." />
            </ol>
          </div>
          <p className="mt-4 rounded-[16px] bg-shu-soft p-3.5 text-[13px] leading-snug text-shu">
            Scammers often send messages saying "the school has a new account". Call the school on a number you already have before you propose or approve.
          </p>
          <h4 className="mb-2 mt-5 text-[15px] font-bold">New account</h4>
          {isLive ? (
            <input
              value={addr}
              onChange={(e) => setAddr(e.target.value)}
              placeholder="The school's new Stellar address, G…"
              className="h-12 w-full rounded-[14px] bg-paper px-4 font-mono text-[13px] ring-1 ring-line outline-none focus:ring-2 focus:ring-ink"
            />
          ) : (
            <div className="rounded-[14px] bg-paper p-3.5 text-[14px] font-semibold ring-1 ring-line">{label("school_new")}</div>
          )}
          <Button className="mt-5 w-full" disabled={!addr.trim()} loading={v.busy === "propose"} onClick={propose}>
            Propose the change
          </Button>
        </Sheet>
      </>
    );

  const approved = !!change.approvedBy;
  const left = Math.max(0, change.readyAt - now);
  const ready = approved && left === 0;
  const hoursLeft = Math.ceil(left / CHANGE_HOUR);
  const canApprove = !approved && change.proposedBy !== me;
  // Auntie Ngozi is both the sender and a guardian: she can't approve her own proposal.
  const samePerson = (g: string) => g === change.proposedBy || (change.proposedBy === "sender" && g === PEOPLE.sender.id);
  const guardianApprovers = !approved ? s.guardians.filter((g) => !samePerson(g)) : [];

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-[18px] bg-[#f6eedb] p-4">
      <p className="text-[14.5px] font-bold">Account change {ready ? "ready" : "waiting"}</p>
      <p className="mt-0.5 text-[13px] leading-snug text-[#6b5419]">
        From {label(pot.recipient)} to <span className="font-semibold">{label(change.newRecipient)}</span>
      </p>
      <ol className="mt-3">
        <Step done title={`Proposed by ${nameOf(change.proposedBy)}`} />
        <Step done={approved} active={!approved} title={approved ? `Approved by ${nameOf(change.approvedBy!)}` : "Waiting for a second person to approve"} />
        <Step
          done={ready}
          active={approved && !ready}
          title={approved ? (ready ? "48-hour wait is over" : `${hoursLeft} of ${WAIT_HOURS} hours left`) : "Then a 48-hour wait"}
          sub={approved && !ready ? (isLive ? "Anyone in the family can cancel until then." : "Demo: 1 second is 1 hour.") : undefined}
        />
        <Step done={false} active={ready} title="New account takes over" />
      </ol>
      {approved && !ready && (
        <div className="mb-3">
          <Meter value={WAIT_HOURS - hoursLeft} max={WAIT_HOURS} tone="kin" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {ready && (
          <Button size="md" variant="ink" className="flex-1" loading={v.busy === "apply-change"} onClick={apply}>
            Make it take effect
          </Button>
        )}
        {canApprove && (
          <Button size="md" variant="ink" icon={Check} className="flex-1" loading={v.busy === `approve-change-${me}`} onClick={() => approve(me)}>
            I approve
          </Button>
        )}
        <Button size="md" variant="outline" icon={X} className="flex-1" loading={v.busy === "cancel-change"} onClick={cancel}>
          Cancel the change
        </Button>
      </div>
      {guardianApprovers.length > 0 && (
        <div className="mt-3 border-t border-[#e6d6ac] pt-3">
          <p className="text-[12.5px] text-[#6b5419]">Or a guardian approves from their phone{isLive ? "" : " (tap for them here)"}:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {guardianApprovers.map((g) => (
              <Button key={g} size="sm" variant="white" loading={v.busy === `approve-change-${g}`} onClick={() => approve(g)}>
                {Object.values(PEOPLE).find((p) => p.id === g)?.name ?? label(g)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
