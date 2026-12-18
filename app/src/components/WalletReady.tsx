// A three-step checklist that gets a testnet wallet ready: XLM for fees, able
// to hold USDC, and some test USDC. Each step has its own button.
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { allowUsdc, getTestXlm, usdcFaucet, walletStatus, type WalletStatus } from "../lib/walletSetup";
import { Button, cn } from "./ui";

function Step({ done, title, sub, children }: { done: boolean; title: string; sub: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3 py-2.5">
      <span className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full", done ? "bg-matcha text-white" : "ring-1 ring-line")}>
        {done && <Check size={14} strokeWidth={3} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14px] font-semibold", done && "text-muted")}>{title}</p>
        {!done && <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{sub}</p>}
        {!done && children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

/** Shows nothing once the wallet has XLM, can hold USDC and holds some. */
export function WalletReady({ onReady, needUsdc = true }: { onReady?: (s: WalletStatus) => void; needUsdc?: boolean }) {
  const [st, setSt] = useState<WalletStatus | null>(null);
  const [busy, setBusy] = useState<"" | "xlm" | "trust" | "check">("check");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const check = useCallback(async () => {
    setBusy("check");
    setError("");
    try {
      const s = await walletStatus();
      setSt(s);
      if (s.funded && (!needUsdc || (s.canHoldUsdc && s.usdc > 0))) onReady?.(s);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy("");
    }
  }, [needUsdc, onReady]);

  useEffect(() => {
    check();
  }, [check]);

  const act = async (kind: "xlm" | "trust") => {
    if (!st) return;
    setBusy(kind);
    setError("");
    try {
      if (kind === "xlm") await getTestXlm(st.address);
      else await allowUsdc(st.address);
      await check();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
      setBusy("");
    }
  };

  if (!st) return error ? <p className="mt-3 text-[13px] text-shu">{error}</p> : null;
  const ready = st.funded && (!needUsdc || (st.canHoldUsdc && st.usdc > 0));
  if (ready) return null;

  return (
    <div className="mt-4 rounded-[18px] bg-paper p-4 ring-1 ring-line/80">
      <div className="flex items-center justify-between">
        <p className="text-[14.5px] font-bold">Get your wallet ready</p>
        <button onClick={check} aria-label="Check again" className="grid h-8 w-8 place-items-center rounded-full text-muted">
          <RefreshCw size={15} className={busy === "check" ? "animate-spin" : ""} />
        </button>
      </div>
      <p className="mt-0.5 text-[12.5px] leading-snug text-muted">Test money only, on Stellar testnet. Takes about a minute.</p>
      <ol className="mt-2 divide-y divide-line/70">
        <Step done={st.funded} title="Free test XLM for fees" sub="Stellar charges a tiny fee in XLM. On testnet it's free.">
          <Button size="sm" variant="ink" loading={busy === "xlm"} onClick={() => act("xlm")}>
            Get free test XLM
          </Button>
        </Step>
        {needUsdc && (
          <>
            <Step done={st.canHoldUsdc} title="Let your wallet hold USDC" sub="A one-time yes from your wallet so it can receive USDC.">
              <Button size="sm" variant="ink" disabled={!st.funded} loading={busy === "trust"} onClick={() => act("trust")}>
                Allow USDC
              </Button>
            </Step>
            <Step done={st.usdc > 0} title="Get free test USDC" sub="On Circle's faucet, pick Stellar, paste your address, then come back and check again.">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  icon={copied ? Check : Copy}
                  disabled={!st.canHoldUsdc}
                  onClick={() => {
                    navigator.clipboard?.writeText(st.address);
                    setCopied(true);
                  }}
                >
                  {copied ? "Address copied" : "Copy my address"}
                </Button>
                <a href={usdcFaucet} target="_blank" rel="noreferrer" className={cn(!st.canHoldUsdc && "pointer-events-none opacity-50")}>
                  <Button size="sm" variant="outline" icon={ExternalLink}>
                    Open Circle's faucet
                  </Button>
                </a>
              </div>
            </Step>
          </>
        )}
      </ol>
      {error && <p className="mt-2 break-words text-[12.5px] leading-snug text-shu">{error}</p>}
    </div>
  );
}
