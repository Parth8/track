import * as React from "react";
import { GlobeIcon, LinkIcon, ShareIcon, SmartphoneIcon } from "lucide-react";
import { guideArt } from "~/guide.js";
import { appleGuide, canOpenSafari, installPlace, installWay, promptInstall } from "~/install.js";
import { sortedJourneys } from "~/journeys.js";
import { Button } from "@/components/ui/button";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";

const Steps = ({ list }: { list: React.ReactNode[] }) => <ol className="flex list-decimal flex-col gap-2 pl-5 marker:font-semibold marker:text-primary">{list.map((s, i) => <li key={i} className="pl-1">{s}</li>)}</ol>;
const here = () => location.origin + location.pathname;
const add = <>Scroll down and choose <b>Add to Home Screen</b>.</>;

/** Another iPhone browser: its own menu, or Safari, which always can. */
const Safari = ({ first }: { first?: boolean }) => (
  <div className="flex flex-col gap-2">
    {canOpenSafari ? <Button asChild size="lg" variant={first ? "default" : "secondary"}><a href={`x-safari-${here()}`} rel="noopener"><GlobeIcon />Open in Safari</a></Button> : null}
    {first ? <Button size="lg" variant="secondary" onClick={() => navigator.clipboard.writeText(here()).then(() => toast("Link copied. Now open Safari and paste it in."), () => toast("Couldn't copy. Long-press the address bar instead."))}><LinkIcon />Copy link</Button> : null}
  </div>
);

function How({ close, done }: { close: () => void; done: () => void }) {
  const way = installWay();
  const guide = appleGuide as string | null;
  if (way === "prompt")
    return <Button size="lg" onClick={async () => { close(); if (await promptInstall()) toast(installPlace === "home" ? "Track is on your home screen" : "Track is installed"); done(); }}><SmartphoneIcon />{installPlace === "home" ? "Add to home screen" : "Install Track"}</Button>;
  if ((way === "ios" || way === "mac") && guide) {
    if (guide === "open-safari") return <><p>{canOpenSafari ? "Apps' built-in browsers can't add to the home screen. Open Track in Safari, then add it from there in two taps." : "Only Safari can add Track to your home screen from here. Copy the link, open Safari, and paste it in."}</p><Safari first /></>;
    const words: Record<string, React.ReactNode[]> = {
      firefox: [<>Tap the menu <b>☰</b> at the bottom right.</>, <>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</>],
      edge: [<>Tap <b>•••</b> at the bottom of the screen.</>, <>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</>],
      other: [<>Open your browser's <b>Share</b> menu.</>, <>Choose <b>Add to Home Screen</b>.</>],
    };
    if (words[guide]) return <><Steps list={words[guide]} />{canOpenSafari ? <><p className="text-sm text-muted-foreground">Don't see it? Safari always can:</p><Safari /></> : null}</>;
    const said: Record<string, React.ReactNode[]> = {
      safari: [<>Tap <b>Share</b> in the toolbar.</>, add],
      safari26: [<>Tap <b>•••</b>, then <b>Share</b>.</>, add],
      ipad: [<>Tap <b>Share</b> at the top right.</>, add],
      chrome: [<>Tap <b>Share</b> in the address bar.</>, add],
      mac: [<>In the menu bar, open <b>File</b>.</>, <>Choose <b>Add to Dock</b>.</>],
    };
    return (
      <ol className="grid grid-cols-2 gap-3">
        {(guideArt as any)[guide].map((art: string, i: number) => (
          <li key={i} className="flex flex-col gap-3 rounded-2xl bg-secondary/70 p-3 text-sm">
            <span aria-hidden className="guide-art" dangerouslySetInnerHTML={{ __html: art }} />{/* js/guide.js: our own fixed drawings */}
            <span>{said[guide][i]}</span>
          </li>
        ))}
      </ol>
    );
  }
  const list =
    way === "ios" ? [<>Open your browser's <b>Share</b> menu <ShareIcon className="inline size-4" />.</>, <>Choose <b>Add to Home Screen</b>.</>]
    : way === "android" ? [<>Open your browser's menu <b>⋮</b>.</>, <>Choose <b>Add to Home screen</b> or <b>Install app</b>.</>]
    : way === "chrome" ? [<>Open Chrome's menu <b>⋮</b> and choose <b>Cast, save, and share</b>.</>, <>Choose <b>Install page as app</b>.</>]
    : [<>Open Edge's menu <b>…</b> and choose <b>Apps</b>.</>, <>Choose <b>Install this site as an app</b>.</>];
  return <Steps list={list} />;
}

/** How this very browser puts Track on the home screen, the Dock or the desktop. */
export function openInstall(done: () => void) {
  const home = installPlace === "home";
  present({
    title: home ? "Keep Track one tap away" : "Keep Track one click away",
    body: (close) => (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground">{home ? "It opens full-screen from your home screen, just like an app. No app store, it updates itself, and still no ads." : "It opens in its own window, just like an app. No app store, it updates itself, and still no ads."}</p>
        <How close={close} done={done} />
        {/* An iPhone keeps the home-screen app's storage apart from Safari's: say so before it surprises anyone */}
        {installWay() === "ios" && sortedJourneys("all").length ? <p className="rounded-2xl bg-warning-soft p-4 text-sm text-warning-foreground">On iPhone the home-screen Track keeps its own storage: trips saved here stay here. To bring them, use Export your data in You, then Import from a file in the new app.</p> : null}
      </div>
    ),
  });
}
