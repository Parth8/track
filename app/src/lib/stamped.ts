import { keep } from "./store";

const KEY = "stamped"; // ids of the trips whose arrival card you've put away
const read = (): string[] => {
  try {
    const v = JSON.parse(keep.get(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
export const putAway = (id: string) => keep.set(KEY, JSON.stringify([id, ...read()].slice(0, 50)));

/** The trip to stamp: your newest reported arrival in the last two days, unless you've put its card away. */
export function justArrived(past: any[], now = Date.now()) {
  const away = read();
  return past.find((j) => !j.for && j.result?.arrActual && now - Date.parse(j.result.arrActual) < 2 * 86400000 && now >= Date.parse(j.result.arrActual) && !away.includes(j.id)) || null;
}
