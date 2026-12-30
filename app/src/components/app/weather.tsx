import { CloudDrizzleIcon, CloudFogIcon, CloudIcon, CloudLightningIcon, CloudMoonIcon, CloudRainIcon, CloudSnowIcon, CloudSunIcon, MoonStarIcon, SunIcon, type LucideIcon } from "lucide-react";
import { skyLabel } from "~/util.js";

/** A weather code in words and one icon. */
export function weatherLook(code: number | null, day = true): { label: string; Icon: LucideIcon } {
  const Icon = code == null || code === 3 ? CloudIcon
    : code === 0 ? (day ? SunIcon : MoonStarIcon)
    : code <= 2 ? (day ? CloudSunIcon : CloudMoonIcon)
    : code <= 48 ? CloudFogIcon
    : code <= 57 ? CloudDrizzleIcon
    : code <= 67 || (code > 77 && code <= 82) ? CloudRainIcon
    : code <= 86 ? CloudSnowIcon
    : CloudLightningIcon;
  return { label: skyLabel(code, day), Icon };
}
