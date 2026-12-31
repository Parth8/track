import { sortedJourneys } from "~/journeys.js";
import { toast } from "@/components/app/toast";

const mine = () => (sortedJourneys("past") as any[]).filter((j) => !j.for);
const lost = () => toast("That needs a connection the first time.");
let getting = false;
export const openYear = (year: string) => {
  if (getting) return; // one tap, one film
  getting = true;
  const at = location.search;
  const slow = setTimeout(() => toast("Getting your film ready…"), 700);
  void import("./year").then((m) => m.playYear(mine(), year, () => location.search === at)).catch(lost).finally(() => ((getting = false), clearTimeout(slow)));
};
/** A friend's year, after the # of their link: played beside yours. */
export const openFriendsYear = () => {
  const packed = location.hash.slice(1);
  history.replaceState(history.state, "", location.pathname + location.search);
  import("./year").then((m) => m.playFriend(packed, mine()), lost);
};
