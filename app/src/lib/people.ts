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
  if (saved?.roles?.school && addr === BOOK.school) return saved.roles.school;
  if (saved?.names[addr]) return saved.names[addr];
  const k = keyOf(addr);
  if (ALL[k]) return ALL[k];
  if (addr.length > 12) return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
  return addr;
}

// Live mode: map the demo keys above to real testnet addresses.
// VITE_ADDRESS_BOOK='{"mum":"C...","ngozi":"G...","school":"G...", ...}'
// A vault made in the app carries its own book (names + keys) in its share
// link (?book=), saved here per vault.
export interface Book {
  keys: Record<string, string>; // e.g. mum -> C..., school -> G...
  names: Record<string, string>; // address -> name
  /** Names by role, so two roles sharing an address can't overwrite each other. */
  roles?: { mum?: string; sender?: string; school?: string };
}
const vaultId = (() => {
  try {
    return new URLSearchParams(location.search).get("vault") || localStorage.getItem("shk-vault") || "";
  } catch {
    return "";
  }
})();
export const encodeBook = (b: Book) => btoa(unescape(encodeURIComponent(JSON.stringify(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decodeBook = (s: string): Book => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))));
const saved: Book | null = (() => {
  try {
    const fromUrl = new URLSearchParams(location.search).get("book");
    if (fromUrl && vaultId) localStorage.setItem(`shk-book:${vaultId}`, JSON.stringify(decodeBook(fromUrl)));
    const raw = vaultId && localStorage.getItem(`shk-book:${vaultId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
})();
export const saveBook = (id: string, b: Book) => {
  try {
    localStorage.setItem(`shk-book:${id}`, JSON.stringify(b));
  } catch {
    /* private mode */
  }
};
/** This vault's names, for share links (empty for the demo or a .env vault). */
export const bookParam = saved ? encodeBook(saved) : "";
/** True when this vault was made in the app (its own people, not the demo family). */
export const customVault = Boolean(saved);
const BOOK: Record<string, string> = (() => {
  if (saved) return saved.keys;
  try {
    return JSON.parse(import.meta.env.VITE_ADDRESS_BOOK || "{}");
  } catch {
    return {};
  }
})();

const shortName = (n: string) => {
  const w = n.trim().split(/\s+/);
  return w.length > 1 && /^(auntie|aunty|uncle|mama|mummy|papa|daddy|mr|mrs|ms|dr)\.?$/i.test(w[0]) ? w[1] : w[0];
};
const mumName = saved?.roles?.mum || (saved && BOOK.mum && saved.names[BOOK.mum]) || PEOPLE.mum.name;
const senderName = saved?.roles?.sender || (saved && BOOK.sender && saved.names[BOOK.sender]) || PEOPLE.sender.name;
/** The two main people, by role. */
export const NAMES = { mum: mumName, sender: senderName, senderShort: shortName(senderName), mumShort: shortName(mumName) };
export const hasKey = (k: string) => Boolean(BOOK[k]);
/** The saved book of this vault, for editing names. */
export const currentBook = (): Book | null => saved;
export const currentVaultId = vaultId;
const REVERSE = Object.fromEntries(Object.entries(BOOK).map(([k, v]) => [v, k]));

/** Demo key -> real address (live mode). Real addresses pass through. */
export function addressOf(key: string): string {
  return BOOK[key] ?? key;
}

/** Real address -> demo key, so labels and icons work in live mode too. */
export function keyOf(addr: string): string {
  return REVERSE[addr] ?? addr;
}
