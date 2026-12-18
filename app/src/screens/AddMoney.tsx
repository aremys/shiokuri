// The sender adds money to one part of the vault, from their own wallet.
// Calls the contract's fund(from, target, amount).
import { useEffect, useState } from "react";
import { Check, ExternalLink, Wallet } from "lucide-react";
import type { VaultState } from "../lib/types";
import { vault } from "../lib/vault";
import { config, isLive } from "../lib/config";
import { ngn, usd } from "../lib/format";
import { label, NAMES } from "../lib/people";
import { Button, cn, haptic } from "../components/ui";
import { Seal, type SealKind } from "../components/Seal";
import { WalletReady } from "../components/WalletReady";
import { usdcContract } from "../lib/create";

const AMOUNTS = [50, 100, 200];

export function AddMoneyForm({ s, start, busy, onSubmit }: { s: VaultState; start: string; busy: boolean; onSubmit: (target: string, usdAmount: number, label: string) => void }) {
  const school = s.pots.find((p) => p.name === "school");
  const parts: { id: string; seal: SealKind; name: string; sub: string; now: number }[] = [
    { id: "allowance", seal: "daily", name: "Daily allowance", sub: `${NAMES.mum} spends it, up to ${ngn(s.dailyLimit)} a day`, now: s.allowance },
    ...(school ? [{ id: "school", seal: "school" as SealKind, name: "School fees", sub: `Locked. Only ${label(school.recipient)} can be paid`, now: school.balance }] : []),
    { id: "emergency", seal: "emergency", name: "Emergency fund", sub: `Opens when ${s.threshold} of ${s.guardians.length} relatives approve`, now: s.emergency },
  ];
  const [target, setTarget] = useState(parts.some((p) => p.id === start) ? start : parts[0].id);
  const [amt, setAmt] = useState(100);
  const [typed, setTyped] = useState("");
  const [balance, setBalance] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    vault.walletBalance().then(setBalance, () => setBalance(null));
  }, []);

  const value = typed ? Number(typed.replace(/[^\d]/g, "")) / config.ngnRate : amt;
  const tooMuch = balance != null && value > balance;
  const part = parts.find((p) => p.id === target)!;

  return (
    <div>
      <h4 className="mb-2.5 text-[15px] font-bold">Where should it go?</h4>
      <div className="space-y-2" role="radiogroup">
        {parts.map((p) => {
          const sel = target === p.id;
          return (
            <button
              key={p.id}
              role="radio"
              aria-checked={sel}
              onClick={() => (haptic(), setTarget(p.id))}
              className={cn("flex w-full items-center gap-3.5 rounded-[18px] bg-paper p-3 text-left ring-1 transition", sel ? "ring-2 ring-ink" : "ring-line")}
            >
              <Seal kind={p.seal} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[15px] font-semibold">{p.name}</span>
                  <span className="num text-[13px] text-muted">{ngn(p.now)} now</span>
                </span>
                <span className="block text-[13px] leading-snug text-muted">{p.sub}</span>
              </span>
              <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", sel ? "bg-ink text-white" : "ring-1 ring-line")}>{sel && <Check size={14} strokeWidth={3} />}</span>
            </button>
          );
        })}
      </div>

      <h4 className="mb-2.5 mt-6 text-[15px] font-bold">How much?</h4>
      <div className="grid grid-cols-3 gap-2">
        {AMOUNTS.map((a) => {
          const sel = !typed && amt === a;
          return (
            <button
              key={a}
              onClick={() => (haptic(), setTyped(""), setAmt(a))}
              className={cn("num rounded-[14px] py-3 text-[14px] font-semibold ring-1 transition", sel ? "bg-ink text-white ring-ink" : "bg-paper ring-line")}
            >
              {ngn(a)}
            </button>
          );
        })}
      </div>
      <label className="mt-2 flex items-center gap-2 rounded-[14px] bg-paper px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink">
        <span className="text-[16px] font-semibold text-muted">₦</span>
        <input
          inputMode="numeric"
          placeholder="Or type an amount"
          value={typed}
          onChange={(e) => setTyped(e.target.value.replace(/[^\d,]/g, ""))}
          className="num h-12 w-full bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
        />
      </label>

      <div className="mt-4 flex items-start gap-3 rounded-[18px] bg-washi p-3.5">
        <Wallet size={18} className="mt-0.5 shrink-0 text-muted" />
        <div className="text-[13px] leading-snug text-muted">
          <p className="num">
            Sends <span className="font-semibold text-ink">{usd(value)} USDC</span> from your Stellar wallet.
            {balance != null && <> You have {usd(balance)} USDC.</>}
            {balance === undefined && " Checking your balance…"}
          </p>
          {isLive && balance === 0 && (
            <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 font-semibold text-shu">
              Get free testnet USDC from Circle <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>
      {isLive && s.token === usdcContract() && <WalletReady onReady={(w) => setBalance(w.usdc)} />}
      {tooMuch && <p className="mt-2 px-1 text-[13px] text-shu">That's more than your wallet holds.</p>}

      <Button className="mt-5 w-full" loading={busy} disabled={!(value > 0) || tooMuch} onClick={() => onSubmit(target, value, part.name)}>
        {busy ? "Waiting for your wallet" : `Add ${ngn(value)} to ${part.name.toLowerCase()}`}
      </Button>
      <p className="mt-2.5 text-center text-[12.5px] text-muted">
        {target === "school" ? "Once it's in, it can only go to the school." : "Anyone can add money. Only the rules decide how it leaves."}
      </p>
    </div>
  );
}
