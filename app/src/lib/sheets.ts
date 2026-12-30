import { toast } from "@/components/app/toast";

/** Sheets opened from anywhere, each fetched the first time it's asked for. */
const lost = () => void toast("That needs a connection the first time.");
export type AddOpts = { kind?: "train" | "flight"; pnr?: string; then?: (j: any) => void; pre?: { from?: string; to?: string; date?: string } };

export const openDetail = (id: string) => void import("@/screens/trips/detail").then((m) => m.openDetail(id)).catch(lost);
export const openAdd = (from?: any, opts?: AddOpts) => void import("@/screens/trips/add").then((m) => m.openAdd(from, opts)).catch(lost);
export const openWallet = (o: { flight: string; date: string; startId?: string }) => void import("@/screens/trips/wallet").then((m) => m.openWallet(o)).catch(lost);
export const openAddPass = (o: { trip?: any; old?: boolean } = {}) => void import("@/screens/trips/add-pass").then((m) => m.openAddPass(o)).catch(lost);
export const openReplay = (j: any) => void import("@/screens/trips/replay").then((m) => m.openReplay(j)).catch(lost);
export const openSources = () => void import("@/screens/you/sources").then((m) => m.openSources()).catch(lost);
export const openEdit = (id: string) => void import("@/screens/trips/add").then((m) => m.openEdit(id)).catch(lost);
export const openZones = (o: { iso?: string; tz: string; city?: string; places?: { tz: string; city: string; role?: string }[] }) => void import("@/screens/tools/zones").then((m) => m.openZones(o)).catch(lost);
