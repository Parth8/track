import * as React from "react";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemSeparator, ItemTitle } from "@/components/ui/item";
import { Out, Panel, SectionTitle } from "@/components/app/bits";
import { present } from "@/components/app/present";

const DATA: [string, React.ReactNode][] = [
  ["Train running status", "Crowd-sourced and public railway data"],
  ["Seat availability and fares", "IRCTC, via public railway data"],
  ["PNR booking status", "RailYatri's public PNR status"],
  ["Coach order", "erail.in, ConfirmTkt and etrain.info, cross-checked"],
  ["Times and platforms at stations", "RailYatri's and ConfirmTkt's timetables, cross-checked"],
  ["Flights: airline estimates, gate and runway times, the plane flying in, recent days (read on demand)", <Out href="https://www.flightaware.com">FlightAware</Out>],
  ["Flight schedules, and gates and belts when nothing free has them (at most twice per flight)", <Out href="https://aerodatabox.com">AeroDataBox</Out>],
  ["Gates, belts, latest times and cancellations, from the airports themselves", <>Hyderabad, Delhi, Hong Kong, Taoyuan (Taipei) and Norway's airports. <Out href="https://www.avinor.no">Flight data from Avinor</Out></>],
  ["Where the plane is, its registration and type", <><Out href="https://adsb.lol">adsb.lol</Out> (ODbL), <Out href="https://adsb.fi">adsb.fi</Out></>],
  ["A plane's exact model and owner", "hexdb.io"],
  ["Photos of the actual plane, credited to their photographers", "Planespotters.net"],
  ["Airport weather: what the airport reports now, and its forecast for your take-off and landing", "NOAA Aviation Weather Center"],
  ["Weather", <><Out href="https://open-meteo.com">Open-Meteo</Out>, CC BY 4.0</>],
  ["Airport names and codes", "OurAirports, public domain"],
  ["Airports' time zones, for trips from other apps", <>timezonefinder, from <Out href="https://www.openstreetmap.org/copyright">OpenStreetMap</Out> borders (ODbL)</>],
  ["What passes out of your window", <><Out href="https://www.naturalearthdata.com">Natural Earth</Out>, public domain</>],
  ["Where stations are", <><Out href="https://www.wikidata.org">Wikidata</Out>, CC0</>],
  ["Maps", <>OpenFreeMap, OpenMapTiles. Map data © <Out href="https://www.openstreetmap.org/copyright">OpenStreetMap</Out> contributors</>],
  ["Places in Journeys", <><Out href="https://photon.komoot.io">Photon</Out>, in OpenStreetMap data; Open-Meteo (GeoNames) when that's down</>],
];
const MADE: [string, React.ReactNode][] = [
  ["Components", <><Out href="https://ui.shadcn.com">shadcn/ui</Out> (MIT) and <Out href="https://www.shadcn.io">shadcn.io</Out>'s free components, on Radix UI, Base UI and Ark UI (MIT)</>],
  ["The 3D earth", <>NASA Earth Observatory: <Out href="https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/">Blue Marble</Out> by day, <Out href="https://science.nasa.gov/earth/earth-observatory/earth-at-night/">Black Marble</Out> by night; close up, from <Out href="https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api">NASA GIBS</Out></>],
  ["Making videos", <><Out href="https://github.com/Vanilagy/mp4-muxer">mp4-muxer</Out>, MIT</>],
  ["Icons", <><Out href="https://lucide.dev">Lucide</Out>, ISC</>],
  ["Typefaces", <><Out href="https://vercel.com/font">Geist</Out> (<a className="underline underline-offset-4" href="/licenses/geist-OFL.txt">licence</a>) and <Out href="https://github.com/googlefonts/comfortaa">Comfortaa</Out> (<a className="underline underline-offset-4" href="/licenses/comfortaa-OFL.txt">licence</a>), both under the Open Font License</>],
  ["Map drawing", <>MapLibre, <a className="underline underline-offset-4" href="/vendor/maplibre/LICENSE.txt">BSD 3-Clause</a></>],
  ["Reading and drawing boarding passes", <>ZXing, <a className="underline underline-offset-4" href="/vendor/zxing/LICENSE">Apache 2.0</a>; PDF.js, <a className="underline underline-offset-4" href="/vendor/pdfjs/LICENSE">Apache 2.0</a>; bwip-js, <a className="underline underline-offset-4" href="/vendor/bwip-js/LICENSE">MIT</a></>],
  ["The app itself", "React, Tailwind CSS, Motion, Recharts, Embla, Vaul, Sonner and cmdk (MIT)"],
];

const Rows = ({ list }: { list: [string, React.ReactNode][] }) => (
  <Panel className="p-0"><ItemGroup>{list.map(([what, who], i) => <React.Fragment key={what}>{i ? <ItemSeparator className="my-0" /> : null}<Item className="px-5 py-3.5"><ItemContent><ItemTitle className="w-auto">{what}</ItemTitle><ItemDescription className="line-clamp-none">{who}</ItemDescription></ItemContent></Item></React.Fragment>)}</ItemGroup></Panel>
);

/** Every source Track reads and every library it's built with, and how fresh it all is. */
export const openSources = () =>
  void present({
    title: "Sources and credits",
    body: (
      <div className="flex flex-col gap-4 text-[0.9375rem]">
        <SectionTitle className="pt-0">Where the data comes from</SectionTitle>
        <Rows list={DATA} />
        <p className="px-1 text-sm text-muted-foreground">Airline logos belong to their airlines.</p>
        <SectionTitle>What it's made with</SectionTitle>
        <Rows list={MADE} />
        <SectionTitle>How fresh is it?</SectionTitle>
        <Panel>
          <p>Live data costs us a little every time we check, so Track checks at a calm pace and speeds up when it matters: as a train nears your stop, and in the hours before a flight leaves. A plane in the air is followed live for free. Keeping it gentle is how Track stays free, with no ads, for everyone.</p>
          <p>Not affiliated with Indian Railways, any airline, or the providers above. Times can be wrong, so confirm at the station or with your airline.</p>
        </Panel>
        <SectionTitle>What stays with you</SectionTitle>
        <Panel>
          <p>What Track saves stays on your device: your trips, journeys, boarding passes, people, photo and settings, how runs you looked at went, and your last 40 messages in Ask Track (with any PNR you typed there) until you clear them. A PNR leaves your device when you ask for its booking status, and again as Track rechecks that booking until the seat chart is out. It goes through Track's server, which doesn't log it and keeps the answer for 5 minutes. Public PNR status shows seats, not names. No accounts, no cookies, no analytics.</p>
          <p>Track is free and has no ads. If you'd like to help with running costs, you can <Out href="https://buymeacoffee.com/parth8">chip in for a chai</Out>.</p>
        </Panel>
      </div>
    ),
  });
