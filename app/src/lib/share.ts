import { flightNo } from "~/util.js";
import { isFlight, stopOf } from "~/journeys.js";
import { tripLink } from "~/links.js";
import { copyLater, shortPlace, tripMessage, tripPass } from "~/trips.js";
import { toast } from "@/components/app/toast";

/** Send a picture, words and a link where the phone can; else the words and link; else a copy. */
export async function send({ picture, name, title, text, url, copied }: { picture?: () => Promise<Blob | null>; name?: string; title: string; text: string; url?: string; copied: string }) {
  const words = url ? `${text} ${url}` : text;
  // Started now, while the tap still counts: some apps keep only the picture when a share has one
  const onClipboard = copyLater(Promise.resolve(words));
  let file: File | null = null;
  try {
    const blob = await picture?.();
    if (blob) file = new File([blob], `${name || "track"}.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type });
  } catch {
    /* the words and link still go */
  }
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text: words });
      if (await onClipboard) toast("Sent. The message is on your clipboard too, if the app only took the picture.");
      return;
    }
    if (navigator.share) return void (await navigator.share({ title, text, url }));
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(words);
    toast(copied);
  } catch {
    toast("Couldn't share it from here");
  }
}

/** Share a trip: a link that opens its live status at your stop, so whoever's picking you up sees when you'll arrive. */
export function shareTrip(j: any) {
  const fl = isFlight(j);
  const stop: any = fl ? j.to : stopOf(j);
  return send({
    picture: () => import("~/share-card.js").then((m: any) => m.renderShareImage(tripPass(j))),
    name: `${fl ? "flight" : "train"}-${j.no}`,
    title: `${fl ? `Flight ${flightNo(j.no)}` : `Train ${j.no}`} to ${shortPlace(stop.name)}`,
    text: tripMessage(j),
    url: tripLink({ mode: fl ? "flight" : "train", no: j.no, date: j.startDate, stop: fl ? null : stop.code, board: fl ? null : j.from.code } as any),
    copied: fl ? "Trip link copied. It opens the flight's live status." : "Trip link copied. It opens live status at your stop.",
  });
}

/** Hand a file to the share sheet, or download it. */
export function saveFile(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** A picture or a film: to the share sheet, or saved where there isn't one. */
export async function sendFile(blob: Blob | null, name: string, text: string) {
  if (!blob) return toast("Couldn't make that picture here.");
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], text }));
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
  }
  saveFile(blob, name);
  toast(blob.type.startsWith("image/") ? "Picture saved" : "Video saved");
}
