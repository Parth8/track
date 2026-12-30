import { sortedJourneys } from "~/journeys.js";
import { toast } from "@/components/app/toast";

const mine = () => (sortedJourneys("past") as any[]).filter((j) => !j.for);
const lost = () => toast("That needs a connection the first time.");
export const openYear = (year: string) => void import("./year").then((m) => m.playYear(mine(), year), lost);
/** A friend's year, after the # of their link: played beside yours. */
export const openFriendsYear = () => {
  const packed = location.hash.slice(1);
  history.replaceState(history.state, "", location.pathname + location.search);
  import("./year").then((m) => m.playFriend(packed, mine()), lost);
};
