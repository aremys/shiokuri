import { useCallback, useEffect, useState } from "react";
import { vault } from "./vault";
import { isLive } from "./config";
import { FingerprintCancelled } from "./fingerprint";
import * as demo from "./demoVault";
import { VaultError, type Activity, type VaultState } from "./types";

export type Outcome =
  | { ok: true; title: string; sub?: string; hash?: string; fingerprint?: boolean }
  | { ok: false; title: string; code?: number; error: string; human: string; kind?: "contract" | "fingerprint" };

const seed: Activity[] = [
  { id: "s1", at: Date.now() - 1000 * 60 * 60 * 5, kind: "fund", title: "Auntie Ngozi sent money home", amount: 600, ok: true, note: "Split into allowance, school pot and emergency fund" },
];

export function useVault() {
  const [state, setState] = useState<VaultState | null>(null);
  const [activity, setActivity] = useState<Activity[]>(isLive ? [] : seed);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setState(await vault.state());
      setLoadError(null);
    } catch (e) {
      setLoadError(String((e as Error)?.message ?? e));
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  // While a pot is growing or an account change is counting down, keep it fresh
  // (demo: every second; live: every 15s).
  const growing = !!state?.pots.some((p) => p.supplied > 0) || Object.values(state?.changes ?? {}).some((c) => c.readyAt > 0);
  useEffect(() => {
    if (!growing) return;
    const id = setInterval(refresh, isLive ? 15000 : 1000);
    return () => clearInterval(id);
  }, [growing, refresh]);

  /** Run a vault call, log it, and show a clear approved/blocked result. */
  const run = useCallback(
    async (
      key: string,
      meta: { kind: Activity["kind"]; title: string; amount?: number; note?: string; okTitle: string; okSub?: string; quiet?: boolean },
      fn: () => Promise<{ hash?: string }>,
    ): Promise<boolean> => {
      setBusy(key);
      if (!isLive) demo.approval.last = null;
      try {
        const { hash } = await fn();
        setActivity((a) => [{ id: crypto.randomUUID(), at: Date.now(), kind: meta.kind, title: meta.title, amount: meta.amount, ok: true, hash, note: meta.note }, ...a]);
        const fingerprint = isLive ? undefined : demo.approval.last === "approved";
        if (!meta.quiet) setOutcome({ ok: true, title: meta.okTitle, sub: meta.okSub, hash, fingerprint });
        return true;
      } catch (e) {
        if (e instanceof FingerprintCancelled || (e as Error)?.name === "NotAllowedError") {
          setActivity((a) => [{ id: crypto.randomUUID(), at: Date.now(), kind: "blocked", title: meta.title, amount: meta.amount, ok: false, note: "Not approved" }, ...a]);
          if (!meta.quiet) setOutcome({ ok: false, title: "Not approved", error: "FingerprintCancelled", human: new FingerprintCancelled().message, kind: "fingerprint" });
          return false;
        }
        const err = e instanceof VaultError ? e : null;
        setActivity((a) => [
          { id: crypto.randomUUID(), at: Date.now(), kind: "blocked", title: meta.title, amount: meta.amount, ok: false, note: err ? err.name : String(e) },
          ...a,
        ]);
        if (!meta.quiet)
          setOutcome({
            ok: false,
            title: err ? "Blocked by the vault" : "Didn't go through",
            code: err?.code,
            error: err?.name ?? "Error",
            human: err?.message ?? String((e as Error)?.message ?? e),
          });
        return false;
      } finally {
        setBusy(null);
        await refresh();
      }
    },
    [refresh],
  );

  return { state, activity, busy, outcome, setOutcome, run, refresh, loadError };
}
