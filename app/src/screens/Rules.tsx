import { useState } from "react";
import { Globe2, Minus, Plus } from "lucide-react";
import type { VaultState } from "../lib/types";
import type { useVault } from "../lib/useVault";
import { vault } from "../lib/vault";
import { ngn, usd } from "../lib/format";
import { label } from "../lib/people";
import { Badge, Button, Card, SectionTitle } from "../components/ui";

/** The sender's side: set the rules that travel with the money. */
export function RulesScreen({ s, v, role }: { s: VaultState; v: ReturnType<typeof useVault>; role: "mum" | "sender" }) {
  const [limit, setLimit] = useState(s.dailyLimit);
  const isSender = role === "sender";

  const save = () =>
    v.run(
      "limit",
      { kind: "fund", title: `Daily allowance set to ${ngn(limit)}`, okTitle: "Rule updated", okSub: `Mum can now spend up to ${ngn(limit)} a day` },
      () => vault.setDailyLimit(limit),
    );

  return (
    <div className="px-4 pb-28">
      <Card className="bg-[#f7efdb] border-[#eedfb8]">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-xl">👩🏾‍💼</div>
          <div className="flex-1">
            <div className="font-bold">Auntie Ngozi · London</div>
            <div className="text-[12px] text-[#8a6a1f]">Sends USDC · sets the rules</div>
          </div>
          <Globe2 size={18} className="text-[#8a6a1f]" />
        </div>
        <p className="mt-3 text-[12.5px] text-[#6b5419]">
          Sends USDC on Stellar into the vault, which holds it under these rules. Funding from other chains via Circle CCTP is next on the roadmap.
        </p>
      </Card>

      <SectionTitle>Daily allowance</SectionTitle>
      <Card>
        <div className="flex items-center justify-between">
          <button disabled={!isSender} onClick={() => setLimit((l) => Math.max(1, l - 1))} className="grid h-11 w-11 place-items-center rounded-full border border-line disabled:opacity-40">
            <Minus size={18} />
          </button>
          <div className="text-center">
            <div className="text-3xl font-extrabold">{ngn(limit)}</div>
            <div className="text-[12px] text-muted">{usd(limit)} USDC per day</div>
          </div>
          <button disabled={!isSender} onClick={() => setLimit((l) => l + 1)} className="grid h-11 w-11 place-items-center rounded-full border border-line disabled:opacity-40">
            <Plus size={18} />
          </button>
        </div>
        <Button className="mt-4 w-full" variant="ink" onClick={save} loading={v.busy === "limit"} disabled={!isSender || limit === s.dailyLimit}>
          {isSender ? "Save rule" : "Only the sender can change this"}
        </Button>
      </Card>

      <SectionTitle>Locked pots</SectionTitle>
      <Card className="divide-y divide-line p-2">
        {s.pots.map((p) => (
          <div key={p.name} className="flex items-center gap-3 px-2 py-3">
            <span className="text-xl">🎓</span>
            <div className="flex-1">
              <div className="text-[14px] font-semibold capitalize">{p.name} fees</div>
              <div className="text-[12px] text-muted">Only to {label(p.recipient)}</div>
            </div>
            <div className="text-right">
              <div className="font-bold">{ngn(p.balance)}</div>
              <Badge tone="kin">Locked</Badge>
            </div>
          </div>
        ))}
      </Card>

      <SectionTitle>Who's in the vault</SectionTitle>
      <Card className="space-y-2.5 text-[14px]">
        <Row k="Beneficiary" v={label(s.beneficiary)} />
        <Row k="Sender" v={label(s.sender)} />
        <Row k="Guardians" v={s.guardians.map(label).join(", ")} />
        <Row k="Emergency unlock" v={`${s.threshold} of ${s.guardians.length}`} />
        <Row k="Agent" v={s.agent ? `${ngn(s.agent.dailyLimit)}/day, ${s.agent.merchants.length} merchants` : "None"} />
        <Row k="Grow while it waits" v={s.yieldPool ? "Mum's choice · off by default" : "Not available"} />
      </Card>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted">{k}</span>
      <span className="text-right font-semibold">{v}</span>
    </div>
  );
}
