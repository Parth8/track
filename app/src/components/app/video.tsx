import * as React from "react";
import { ClapperboardIcon } from "lucide-react";
import { stayAwake } from "~/awake.js";
import { Button } from "@/components/ui/button";
import { sendFile } from "@/lib/share";
import { cn } from "@/lib/utils";

// The last one made is kept while the app is open: a tap elsewhere and back doesn't cost it
let last: { id: string; blob: Blob } | null = null;

/** Makes a video, says how far it has got, then waits for the tap that shares it. */
export function Video({ make, name, text, hold, className, id = name }: { make: (o: { on: (k: number) => void; signal: AbortSignal }) => Promise<Blob | null>; name: string; text: string; hold: (v: boolean) => void; className?: string; /** What it shows, so another isn't taken for it */ id?: string }) {
  const [say, set] = React.useState(last?.id === id ? "Share the video" : "Make a video");
  const [busy, setBusy] = React.useState(false);
  const made = React.useRef<Blob | null>(last?.id === id ? last.blob : null);
  const failed = React.useRef(0);
  const stop = React.useRef(new AbortController());
  React.useEffect(() => () => stop.current.abort(), []);
  const go = async () => {
    // Phones only open their share sheet straight from a tap, so the finished video waits for one
    if (made.current) return sendFile(made.current, `${name}.${made.current.type.includes("mp4") ? "mp4" : "webm"}`, text);
    setBusy(true);
    hold(true);
    const sleep = stayAwake(); // a phone that locks part-way stops the video
    try {
      made.current = await make({ on: (k) => set(`Making your video, ${Math.round(k * 100)}%`), signal: stop.current.signal });
      if (made.current) last = { id, blob: made.current };
      set(made.current ? "Share the video" : "Make a video");
      setBusy(false);
    } catch {
      // Once more can work (another app had the encoder); twice, it can't here
      failed.current++;
      set(failed.current > 1 ? "A video can't be made here" : "Didn't work. Try again");
      setBusy(failed.current > 1);
    } finally {
      sleep();
      hold(false);
    }
  };
  return <Button size="lg" disabled={busy} onClick={go} className={cn("tn bg-white text-[#0d1033] hover:bg-white/90", className)}><ClapperboardIcon />{say}</Button>;
}
