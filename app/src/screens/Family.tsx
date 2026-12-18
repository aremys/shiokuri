import { useState } from "react";
import { motion } from "motion/react";
import { Check, Hospital, Minus, Plus } from "lucide-react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn } from "../lib/format";
import { NAMES, PEOPLE, keyOf, label } from "../lib/people";
import { Badge, Button, Group, Meter, Section, cn } from "../components/ui";
import { IconTile } from "../components/icons";
import { Seal } from "../components/Seal";

const initials = (n: string) =>
  n
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

/** Emergency fund: Mum asks, any 2 of 3 relatives approve, money moves. */
export function FamilyScreen({ s, v, role }: { s: VaultState; v: ReturnType<typeof useVault>; role: "mum" | "sender" }) {
  const req = s.request;
  // The vault's own guardians, named from the address book.
  const family = s.guardians.map((g) => {
    const known = Object.values(PEOPLE).find((p) => p.id === keyOf(g));
    return { id: g, name: label(g), place: known?.place ?? "Guardian" };
  });
  const [amt, setAmt] = useState(150);

  const ask = () =>
    v.run(
      "sos",
      { kind: "sos", title: "Asked family for emergency money", amount: amt, okTitle: "Family has been asked", okSub: `The money moves once ${s.threshold} of ${s.guardians.length} relatives approve.` },
      () => vault.requestEmergency("hospital", amt),
    );

  const approve = (id: string, name: string) => {
    const releases = !!req && req.approvals.length + 1 >= s.threshold;
    return v.run(
      `approve-${id}`,
      {
        kind: "sos",
        title: `${name} approved`,
        okTitle: releases ? "Money released" : `${name} approved`,
        okSub: releases ? `${ngn(req!.amount)} sent to ${label(req!.to)}.` : `${(req?.approvals.length ?? 0) + 1} of ${s.threshold} approvals so far.`,
      },
      () => vault.approveEmergency(id, req!.to, req!.amount),
    );
  };

  return (
    <div className="px-4 pb-32">
      <div className="rounded-[26px] bg-paper p-5 ring-1 ring-line/80">
        <div className="flex items-start gap-3.5">
          <Seal kind="emergency" size={50} />
          <div className="flex-1">
            <p className="text-[14px] text-muted">Emergency fund</p>
            <p className="num text-[32px] font-extrabold leading-tight">{ngn(s.emergency)}</p>
          </div>
        </div>
        <p className="mt-3 text-[14px] leading-snug text-muted">
          Opens only when <span className="font-semibold text-ink">{s.threshold} of {s.guardians.length} relatives</span> approve. No one person can take it, not even the sender.
        </p>
      </div>

      {!req ? (
        <Section title={role === "mum" ? "Ask for help" : "No open requests"}>
          {role === "mum" ? (
            <div className="rounded-[22px] bg-paper p-4 ring-1 ring-line/80">
              <div className="flex items-center gap-3">
                <IconTile icon={Hospital} tone="shu" size={42} />
                <div>
                  <p className="text-[15px] font-semibold">Reddington Hospital</p>
                  <p className="text-[13px] text-muted">Paid straight to the hospital</p>
                </div>
              </div>
              <div className="my-5 flex items-center justify-between">
                <button aria-label="Less" onClick={() => setAmt((a) => Math.max(25, a - 25))} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-line">
                  <Minus size={18} />
                </button>
                <div className="text-center">
                  <p className="num text-[30px] font-extrabold">{ngn(amt)}</p>
                  <p className="num text-[12.5px] text-muted">of {ngn(s.emergency)} in the fund</p>
                </div>
                <button aria-label="More" onClick={() => setAmt((a) => a + 25)} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-line">
                  <Plus size={18} />
                </button>
              </div>
              <Button className="w-full" loading={v.busy === "sos"} onClick={ask}>
                Ask family to approve
              </Button>
            </div>
          ) : (
            <p className="px-1 text-[14px] text-muted">When {NAMES.mum} asks for emergency money, the request shows up here for the family to approve.</p>
          )}
        </Section>
      ) : (
        <Section title="Waiting for approval">
          <div className="rounded-[22px] bg-paper p-4 ring-1 ring-line/80">
            <div className="flex items-center justify-between">
              <div>
                <p className="num text-[26px] font-extrabold">{ngn(req.amount)}</p>
                <p className="text-[13px] text-muted">to {label(req.to)}</p>
              </div>
              <Badge tone="kin">
                {req.approvals.length} of {s.threshold} approved
              </Badge>
            </div>
            <div className="mt-3">
              <Meter value={req.approvals.length} max={s.threshold} tone="kin" />
            </div>
          </div>
        </Section>
      )}

      <Section title="Family guardians">
        <Group>
          {family.map((p) => {
            const approved = req?.approvals.includes(p.id);
            return (
              <div key={p.id} className="flex items-center gap-3.5 px-4 py-3.5">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-washi text-[14px] font-bold">{initials(p.name)}</span>
                <div className="flex-1">
                  <p className="text-[15px] font-semibold">{p.name}</p>
                  <p className="text-[13px] text-muted">{p.place}</p>
                </div>
                {req ? (
                  approved ? (
                    <motion.span initial={{ scale: 2, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
                      <Seal kind="approved" size={38} />
                    </motion.span>
                  ) : (
                    <Button size="sm" variant="ink" icon={Check} loading={v.busy === `approve-${p.id}`} onClick={() => approve(p.id, p.name)}>
                      Approve
                    </Button>
                  )
                ) : (
                  <Badge>Guardian</Badge>
                )}
              </div>
            );
          })}
        </Group>
        {req && <p className={cn("mt-2 px-1 text-[12.5px] text-muted")}>In real life each relative approves from their own phone. Here you can tap for them.</p>}
      </Section>
    </div>
  );
}
