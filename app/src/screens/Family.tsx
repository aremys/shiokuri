import { motion } from "motion/react";
import { Check, HeartPulse, Minus, Plus } from "lucide-react";
import { useState } from "react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn } from "../lib/format";
import { label, PEOPLE } from "../lib/people";
import { Badge, Button, Card, Meter, SectionTitle, cn } from "../components/ui";

const FAMILY = [PEOPLE.uncle, PEOPLE.sender, PEOPLE.brother];

/** Emergency fund: Mum asks, any 2 of 3 relatives approve, money moves. */
export function FamilyScreen({ s, v, role }: { s: VaultState; v: ReturnType<typeof useVault>; role: "mum" | "sender" }) {
  const req = s.request;
  const [amt, setAmt] = useState(150);

  const ask = () =>
    v.run(
      "sos",
      { kind: "sos", title: "Asked family for emergency money", amount: amt, okTitle: "Family notified", okSub: `${s.threshold} of ${s.guardians.length} relatives need to approve` },
      () => vault.requestEmergency("hospital", amt),
    );

  const approve = (id: string, name: string) =>
    v.run(
      `approve-${id}`,
      {
        kind: "sos",
        title: `${name} approved`,
        okTitle: req && req.approvals.length + 1 >= s.threshold ? "Money released 🎉" : `${name} approved`,
        okSub:
          req && req.approvals.length + 1 >= s.threshold
            ? `${ngn(req.amount)} sent to ${label(req.to)}`
            : `${(req?.approvals.length ?? 0) + 1} of ${s.threshold} approvals`,
      },
      () => vault.approveEmergency(id),
    );

  return (
    <div className="px-4 pb-28">
      <Card className="relative overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-shu-soft text-shu">
            <HeartPulse size={22} />
          </div>
          <div>
            <div className="text-[13px] text-muted">Emergency fund</div>
            <div className="text-2xl font-extrabold">{ngn(s.emergency)}</div>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-muted">
          Locked until <b className="text-ink">{s.threshold} of {s.guardians.length}</b> family members approve. No single person can take it, not even the sender.
        </p>
      </Card>

      {!req ? (
        <>
          <SectionTitle>Ask for help</SectionTitle>
          <Card>
            <div className="flex items-center gap-3">
              <span className="text-2xl">🏥</span>
              <div className="flex-1">
                <div className="font-semibold">Reddington Hospital</div>
                <div className="text-[12px] text-muted">Pay the hospital directly</div>
              </div>
            </div>
            <div className="my-5 flex items-center justify-between">
              <button onClick={() => setAmt((a) => Math.max(25, a - 25))} className="grid h-11 w-11 place-items-center rounded-full border border-line">
                <Minus size={18} />
              </button>
              <div className="text-center">
                <div className="text-3xl font-extrabold">{ngn(amt)}</div>
                <div className="text-[12px] text-muted">of {ngn(s.emergency)} available</div>
              </div>
              <button onClick={() => setAmt((a) => a + 25)} className="grid h-11 w-11 place-items-center rounded-full border border-line">
                <Plus size={18} />
              </button>
            </div>
            <Button className="w-full" onClick={ask} loading={v.busy === "sos"} disabled={role !== "mum"}>
              {role === "mum" ? "Ask family to approve" : "Only Mum can ask"}
            </Button>
          </Card>
        </>
      ) : (
        <>
          <SectionTitle>Open request</SectionTitle>
          <Card>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-extrabold">{ngn(req.amount)}</div>
                <div className="text-[12px] text-muted">to {label(req.to)}</div>
              </div>
              <Badge tone="kin">
                {req.approvals.length} / {s.threshold} approved
              </Badge>
            </div>
            <div className="mt-3">
              <Meter value={req.approvals.length} max={s.threshold} tone="kin" />
            </div>
          </Card>
        </>
      )}

      <SectionTitle>Guardians</SectionTitle>
      <Card className="divide-y divide-line p-2">
        {FAMILY.map((p) => {
          const approved = req?.approvals.includes(p.id);
          return (
            <div key={p.id} className="flex items-center gap-3 px-2 py-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-washi text-xl">{p.emoji}</div>
              <div className="flex-1">
                <div className="text-[14px] font-semibold">{p.name}</div>
                <div className="text-[12px] text-muted">{p.place}</div>
              </div>
              {req ? (
                approved ? (
                  <motion.span initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
                    <Badge tone="matcha">
                      <Check size={12} /> Approved
                    </Badge>
                  </motion.span>
                ) : (
                  <button
                    onClick={() => approve(p.id, p.name)}
                    className={cn("rounded-xl bg-ink px-3.5 py-2 text-[13px] font-semibold text-white", v.busy === `approve-${p.id}` && "opacity-60")}
                  >
                    Approve
                  </button>
                )
              ) : (
                <Badge>Guardian</Badge>
              )}
            </div>
          );
        })}
      </Card>
      {req && <p className="mt-3 text-center text-[11px] text-muted">Demo: tap as each relative, from their own phone</p>}
    </div>
  );
}
