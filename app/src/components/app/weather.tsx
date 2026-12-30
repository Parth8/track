import { CloudDrizzleIcon, CloudFogIcon, CloudIcon, CloudLightningIcon, CloudMoonIcon, CloudRainIcon, CloudSnowIcon, CloudSunIcon, MoonStarIcon, SunIcon, type LucideIcon } from "lucide-react";

/** A weather code in words and one icon. */
export function weatherLook(code: number | null, day = true): { label: string; Icon: LucideIcon } {
  if (code == null) return { label: "Weather unavailable", Icon: CloudIcon };
  if (code === 0) return { label: day ? "clear skies" : "a clear night", Icon: day ? SunIcon : MoonStarIcon };
  if (code <= 2) return { label: "a few clouds", Icon: day ? CloudSunIcon : CloudMoonIcon };
  if (code === 3) return { label: "overcast", Icon: CloudIcon };
  if (code <= 48) return { label: "fog", Icon: CloudFogIcon };
  if (code <= 57) return { label: "drizzle", Icon: CloudDrizzleIcon };
  if (code <= 67) return { label: "rain", Icon: CloudRainIcon };
  if (code <= 77) return { label: "snow", Icon: CloudSnowIcon };
  if (code <= 82) return { label: "showers", Icon: CloudRainIcon };
  if (code <= 86) return { label: "snow showers", Icon: CloudSnowIcon };
  return { label: "thunderstorms", Icon: CloudLightningIcon };
}
