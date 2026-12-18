import {
  ArrowLeftRight,
  Bot,
  Bus,
  CircleHelp,
  Dices,
  Fingerprint,
  GraduationCap,
  HandCoins,
  HeartHandshake,
  Hospital,
  Leaf,
  Pill,
  Scissors,
  ShoppingBasket,
  ShieldX,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { keyOf } from "../lib/people";
import type { Activity } from "../lib/types";
import { cn } from "./ui";

/** Icons for the people and places money can go to. */
export const PLACE_ICONS: Record<string, LucideIcon> = {
  school: GraduationCap,
  school_new: GraduationCap,
  market: ShoppingBasket,
  pharmacy: Pill,
  transport: Bus,
  dataplug: Wifi,
  powerhub: Zap,
  hospital: Hospital,
  betsite: Dices,
  unknown: CircleHelp,
};

export function placeIcon(addr: string): LucideIcon {
  return PLACE_ICONS[keyOf(addr)] ?? CircleHelp;
}

export const ACTIVITY_ICONS: Record<Activity["kind"], LucideIcon> = {
  spend: ShoppingBasket,
  pot: GraduationCap,
  agent: Bot,
  fund: HandCoins,
  sos: HeartHandshake,
  revoke: Scissors,
  blocked: ShieldX,
  grow: Leaf,
  change: ArrowLeftRight,
};

const TONES = {
  ink: "bg-ink text-white",
  shu: "bg-shu-soft text-shu",
  matcha: "bg-matcha-soft text-matcha",
  kin: "bg-[#f6eedb] text-[#8a6a1f]",
  plain: "bg-washi text-ink",
};

export function IconTile({ icon: Icon, tone = "plain", size = 44 }: { icon: LucideIcon; tone?: keyof typeof TONES; size?: number }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-[14px]", TONES[tone])} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.45)} strokeWidth={2} />
    </span>
  );
}

export { Fingerprint };
