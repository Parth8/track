import { applyParcel, parcelTrips, unpack } from "~/move.js";
import { ask } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { looks, passes, plans, trips } from "./store";

const count = (n: number) => `${n} trip${n === 1 ? "" : "s"}`;

/** Your trips and settings, arriving from the old address: in the link, or pasted. */
export async function takeParcel(text: string, { check = false } = {}) {
  const parcel = await unpack(text);
  if (!parcel) return void toast("That doesn't look like your trips from Track. Copy them again from the old Track.");
  // Anyone can make a link, so one that carries trips is opened only if you say so
  const bring = parcelTrips(parcel);
  if (check && !(await ask({ title: "Bring your trips here?", body: `This link adds ${bring ? `${count(bring)}, ` : ""}people and settings to Track on this phone. Add them only if you're moving from your old Track.`, action: "Add them" }))) return;
  try {
    const n = applyParcel(parcel);
    [trips, plans, passes, looks].forEach((s) => s.bump());
    toast(n ? `Your ${count(n)} moved with you, with your people and settings.` : "Your people and settings are here. Your trips were here already.");
  } catch {
    toast("This phone has no room for them, so nothing was added.");
  }
}
