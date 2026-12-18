// Demo address book. In live mode, real addresses come from .env and the chain;
// these labels just make addresses readable.

export const PEOPLE = {
  mum: { id: "mum", name: "Mama Ada", place: "Lagos", emoji: "👩🏾" },
  sender: { id: "ngozi", name: "Auntie Ngozi", place: "London", emoji: "👩🏾‍💼" },
  uncle: { id: "tunde", name: "Uncle Tunde", place: "Houston", emoji: "👨🏾" },
  brother: { id: "chidi", name: "Chidi", place: "Abuja", emoji: "🧑🏾" },
  agent: { id: "agent", name: "Shiokuri Agent", place: "on-chain leash", emoji: "🤖" },
} as const;

export const GUARDIANS = ["tunde", "ngozi", "chidi"];

export const PLACES: Record<string, { name: string; icon: string; tag?: string }> = {
  school: { name: "Greenfield College", icon: "🎓", tag: "School wallet" },
  school_new: { name: "Greenfield College (new account)", icon: "🎓", tag: "School wallet" },
  market: { name: "Oja Market Stall", icon: "🛒" },
  pharmacy: { name: "HealthPlus Pharmacy", icon: "💊" },
  transport: { name: "Danfo Pass", icon: "🚌" },
  dataplug: { name: "DataPlug", icon: "📶", tag: "Data bundles · x402" },
  powerhub: { name: "PowerHub", icon: "⚡", tag: "Electricity · x402" },
  hospital: { name: "Reddington Hospital", icon: "🏥" },
  unknown: { name: "Unknown wallet", icon: "❓" },
};

const ALL: Record<string, string> = {
  ...Object.fromEntries(Object.values(PEOPLE).map((p) => [p.id, p.name])),
  ...Object.fromEntries(Object.entries(PLACES).map(([k, v]) => [k, v.name])),
};

export function label(addr: string): string {
  const k = keyOf(addr);
  if (ALL[k]) return ALL[k];
  if (addr.length > 12) return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
  return addr;
}

// Live mode: map the demo keys above to real testnet addresses.
// VITE_ADDRESS_BOOK='{"mum":"C...","ngozi":"G...","school":"G...", ...}'
const BOOK: Record<string, string> = (() => {
  try {
    return JSON.parse(import.meta.env.VITE_ADDRESS_BOOK || "{}");
  } catch {
    return {};
  }
})();
const REVERSE = Object.fromEntries(Object.entries(BOOK).map(([k, v]) => [v, k]));

/** Demo key -> real address (live mode). Real addresses pass through. */
export function addressOf(key: string): string {
  return BOOK[key] ?? key;
}

/** Real address -> demo key, so labels and icons work in live mode too. */
export function keyOf(addr: string): string {
  return REVERSE[addr] ?? addr;
}
