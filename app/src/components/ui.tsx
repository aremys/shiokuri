// Small shadcn-style building blocks + Magic UI-style motion pieces.
import { animate, motion, useMotionValue, useTransform, AnimatePresence } from "motion/react";
import { useEffect, type ReactNode } from "react";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-3xl border p-4 shadow-[0_1px_0_rgba(0,0,0,.03)]",
        // Let a custom background/border replace the defaults instead of fighting them.
        !className?.includes("bg-") && "bg-paper",
        !className?.includes("border-") && "border-line",
        className,
      )}
    >
      {children}
    </div>
  );
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ink" | "ghost" | "danger" | "soft";
  className?: string;
  disabled?: boolean;
  loading?: boolean;
};

export function Button({ children, onClick, variant = "primary", className, disabled, loading }: BtnProps) {
  const styles = {
    primary: "bg-shu text-white shadow-[0_6px_20px_-6px_rgba(229,72,47,.6)]",
    ink: "bg-ink text-white",
    ghost: "bg-transparent text-ink border border-line",
    danger: "bg-shu-soft text-shu",
    soft: "bg-washi text-ink",
  }[variant];
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        "relative inline-flex h-12 items-center justify-center gap-2 overflow-hidden rounded-2xl px-5 text-[15px] font-semibold transition-opacity disabled:opacity-50",
        styles,
        loading && "shimmer",
        className,
      )}
    >
      {children}
    </motion.button>
  );
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "shu" | "matcha" | "kin" | "ink" }) {
  const t = {
    muted: "bg-washi text-muted",
    shu: "bg-shu-soft text-shu",
    matcha: "bg-matcha-soft text-matcha",
    kin: "bg-[#f7efdb] text-[#8a6a1f]",
    ink: "bg-ink text-white",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", t)}>{children}</span>;
}

/** Animated number (Magic UI "number ticker" style). */
export function Ticker({ value, format }: { value: number; format: (n: number) => string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return c.stop;
  }, [value, mv]);
  return <motion.span>{text}</motion.span>;
}

/** Thin progress bar. */
export function Meter({ value, max, tone = "shu" }: { value: number; max: number; tone?: "shu" | "matcha" | "kin" | "white" }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const c = { shu: "bg-shu", matcha: "bg-matcha", kin: "bg-kin", white: "bg-white" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full", tone === "white" ? "bg-white/15" : "bg-washi")}>
      <motion.div className={cn("h-full rounded-full", c)} initial={false} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
    </div>
  );
}

/** Bottom sheet. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="absolute inset-0 z-30 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="absolute inset-x-0 bottom-0 z-40 max-h-[88%] overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-8 no-scrollbar"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" />
            <h3 className="mb-4 text-lg font-bold">{title}</h3>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-bold uppercase tracking-[.08em] text-muted">{children}</h2>
      {action}
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="grid h-8 w-8 place-items-center rounded-[10px] bg-shu font-jp text-[17px] font-extrabold text-white">仕</div>
      <div className="leading-none">
        <div className="text-[15px] font-extrabold tracking-tight">Shiokuri</div>
        <div className="font-jp text-[10px] text-muted">仕送り</div>
      </div>
    </div>
  );
}
