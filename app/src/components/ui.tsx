// Shiokuri UI kit. Quiet by default: one primary action per screen, every
// action labelled in words, numbers in tabular figures.
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { ChevronRight, X, type LucideIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Phone vibration, where supported. */
export const haptic = (pattern: number | number[] = 8) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
};

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ink" | "quiet" | "outline" | "white" | "danger";
  size?: "md" | "lg" | "sm";
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
};

export function Button({ children, onClick, variant = "primary", size = "lg", className, disabled, loading, icon: Icon }: BtnProps) {
  const styles = {
    primary: "bg-shu text-white shadow-[0_10px_24px_-10px_rgba(229,72,47,.7)]",
    ink: "bg-ink text-white",
    quiet: "bg-washi text-ink",
    outline: "bg-paper text-ink ring-1 ring-inset ring-line",
    white: "bg-white text-ink",
    danger: "bg-shu-soft text-shu",
  }[variant];
  const sizes = { lg: "h-[54px] px-6 text-[16px] rounded-[18px]", md: "h-11 px-4 text-[14px] rounded-[14px]", sm: "h-9 px-3.5 text-[13px] rounded-[12px]" }[size];
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={() => {
        haptic();
        onClick?.();
      }}
      disabled={disabled || loading}
      className={cn("relative inline-flex items-center justify-center gap-2 overflow-hidden font-semibold transition-opacity disabled:opacity-40", styles, sizes, loading && "shimmer", className)}
    >
      {Icon && <Icon size={size === "lg" ? 19 : 16} strokeWidth={2.2} />}
      {children}
    </motion.button>
  );
}

/** A tappable row: icon, title, one line of explanation, and a value or chevron. */
export function Row({
  leading,
  title,
  sub,
  trailing,
  onClick,
  className,
  tone,
}: {
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
  tone?: "danger";
}) {
  const inner = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[15px] font-semibold leading-snug", tone === "danger" && "text-shu")}>{title}</span>
        {sub && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{sub}</span>}
      </span>
      {trailing ?? (onClick && <ChevronRight size={18} className="shrink-0 text-[#b9b1a6]" />)}
    </>
  );
  const cls = cn("flex w-full items-center gap-3.5 px-4 py-3.5 text-left", className);
  return onClick ? (
    <motion.button whileTap={{ scale: 0.985 }} onClick={() => (haptic(), onClick())} className={cn(cls, "active:bg-washi/70")}>
      {inner}
    </motion.button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** A group of rows on one surface, separated by hairlines. */
export function Group({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-[22px] bg-paper ring-1 ring-line/80 [&>*+*]:border-t [&>*+*]:border-line/70", className)}>{children}</div>;
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mt-7", className)}>
      <div className="mb-2.5 flex items-end justify-between px-1">
        <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "shu" | "matcha" | "kin" | "ink" }) {
  const t = {
    muted: "bg-washi text-muted",
    shu: "bg-shu-soft text-shu",
    matcha: "bg-matcha-soft text-matcha",
    kin: "bg-[#f6eedb] text-[#8a6a1f]",
    ink: "bg-ink text-white",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold", t)}>{children}</span>;
}

/** Animated number. */
export function Ticker({ value, format }: { value: number; format: (n: number) => string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return c.stop;
  }, [value, mv]);
  return <motion.span className="num">{text}</motion.span>;
}

export function Meter({ value, max, tone = "shu", track = "light" }: { value: number; max: number; tone?: "shu" | "matcha" | "kin" | "white"; track?: "light" | "dark" }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const c = { shu: "bg-shu", matcha: "bg-matcha", kin: "bg-kin", white: "bg-white" }[tone];
  return (
    <div className={cn("h-[6px] w-full overflow-hidden rounded-full", track === "dark" ? "bg-white/15" : "bg-[#ece6dc]")}>
      <motion.div className={cn("h-full rounded-full", c)} initial={false} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
    </div>
  );
}

/** Bottom sheet with a title, an optional explanation, and a labelled close button. */
export function Sheet({ open, onClose, title, sub, children }: { open: boolean; onClose: () => void; title: string; sub?: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="absolute inset-0 z-30 bg-[#141414]/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-label={title}
            className="absolute inset-x-0 bottom-0 z-40 max-h-[90%] overflow-y-auto rounded-t-[30px] bg-paper px-5 pb-8 pt-3 no-scrollbar"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-[21px] font-bold tracking-tight">{title}</h3>
                {sub && <p className="mt-1 text-[14px] leading-snug text-muted">{sub}</p>}
              </div>
              <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-washi text-muted">
                <X size={18} />
              </button>
            </div>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="grid h-9 w-9 place-items-center rounded-[11px] bg-shu font-jp text-[19px] font-extrabold text-white">仕</div>
      <div className="leading-none">
        <div className={cn("text-[16px] font-extrabold tracking-tight", light && "text-white")}>Shiokuri</div>
        <div className="mt-0.5 font-jp text-[10.5px] text-muted">仕送り</div>
      </div>
    </div>
  );
}

// kept for older screens during the move
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[22px] bg-paper p-4 ring-1 ring-line/80", className)}>{children}</div>;
}
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2.5 mt-7 flex items-end justify-between px-1">
      <h2 className="text-[17px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}
