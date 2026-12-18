// Hanko seals: in Japan a red name-seal is how you approve something.
// In Shiokuri every rule has its own seal, and decisions are stamped.
import { useId } from "react";
import { cn } from "./ui";

export type SealKind = "daily" | "school" | "emergency" | "agent" | "grow" | "approved" | "refused" | "finger";

export const SEALS: Record<SealKind, { char: string; name: string; tone: "shu" | "matcha" | "muted" }> = {
  daily: { char: "日", name: "Daily allowance", tone: "shu" },
  school: { char: "学", name: "School fees", tone: "shu" },
  emergency: { char: "急", name: "Emergency fund", tone: "shu" },
  agent: { char: "機", name: "Bills agent", tone: "shu" },
  grow: { char: "育", name: "Grow while it waits", tone: "matcha" },
  approved: { char: "可", name: "Approved", tone: "matcha" },
  refused: { char: "否", name: "Refused", tone: "shu" },
  finger: { char: "指", name: "Fingerprint", tone: "muted" },
};

/** Which seal refused a payment, by vault error code. */
export function sealForError(code?: number): SealKind {
  if (code === 3) return "daily";
  if (code === 4 || code === 5 || code === 14) return "school";
  if (code === 6 || code === 7 || code === 8) return "agent";
  if (code !== undefined && code >= 9 && code <= 12) return "emergency";
  if (code !== undefined && code >= 15 && code <= 19) return "grow";
  return "refused";
}

const COLORS = { shu: "#e5482f", matcha: "#2f8a57", muted: "#7a736a" };

export function Seal({ kind, size = 44, className, tilt = -8 }: { kind: SealKind; size?: number; className?: string; tilt?: number }) {
  const id = useId().replace(/:/g, "");
  const s = SEALS[kind];
  const c = COLORS[s.tone];
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      style={{ transform: `rotate(${tilt}deg)` }}
      role="img"
      aria-label={`${s.name} seal`}
    >
      <defs>
        {/* uneven ink, like a real stamp */}
        <filter id={`ink${id}`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="speckle" />
          <feComposite in="SourceGraphic" in2="speckle" operator="in" result="inked" />
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="3" result="w" />
          <feDisplacementMap in="inked" in2="w" scale="2.2" />
        </filter>
      </defs>
      <g filter={`url(#ink${id})`} fill="none" stroke={c}>
        <circle cx="50" cy="50" r="45" strokeWidth="5" />
        <circle cx="50" cy="50" r="38.5" strokeWidth="1.6" />
        <text
          x="50"
          y="51"
          textAnchor="middle"
          dominantBaseline="central"
          fill={c}
          stroke="none"
          fontFamily="'Noto Serif JP', serif"
          fontWeight={800}
          fontSize="46"
        >
          {s.char}
        </text>
      </g>
    </svg>
  );
}
