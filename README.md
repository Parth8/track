# Track

**Your whole journey in one place: flights worldwide, live Indian trains, and everything between them.**

Type a train or flight number, pick a date, and see where it is, whether it's late, and what that means for you. No ads, no sign-ups, no tracking, and no wall of telemetry.

**Live:** https://trackapp.dev

---

## Why this exists

Most train trackers in India load hundreds of requests and megabytes of ads to answer one question: *where is my train?* Flight apps swing the other way and bury you in data you don't need.

Track is built on one idea: **show what matters to the traveller right now, and nothing else.**

- The hero is **your stop**, not the train's raw position.
- Flights reshape themselves by phase. Before takeoff the gate leads, in the air the map leads, and after landing your baggage belt leads.
- Data freshness is always visible. Stale or estimated information is labelled, never passed off as exact.
- A short "Good to know" section answers *so what?*: a long halt ahead, arriving before sunrise, a time-zone change, the weather where you're landing.

---

## Features

### Trains
- Find a train by number, or by **From and To**: pick two stations, the day you board and a time, and see every train between them. Tapping one opens its live status for the right run (worked out for you, even when it started the day before) with your stop already set.
- Station search runs on your device across 8,677 stations, by name, code, older name or nickname ("Mysore", "Bombay", "Trichy"), with each city's main station first
- Route results show departure and arrival, journey time, which days it runs, on-time record, the next one to leave and the fastest, nearby stations the train uses instead, and trains on the route that don't run that day
- **Seat availability** on every route result: tap a class (SL, 3A, 2A…) to see live IRCTC availability (available, RAC, waitlist or regret), the fare, the chance a waitlist confirms, and the next few runs. Tatkal is offered for tomorrow's trains.
- **My journeys**: keep your train trips (train, day, your stations, class, coach, seat, PNR, notes) on your device. Upcoming, Past and All, grouped by month; swipe left to delete, with Undo. Save a train straight from route search, or add one by stations and day. Upcoming trips open live status when it's ready, can be added to your calendar (with a reminder 3 hours before), and the next one this week sits on the home screen. Past trips keep how they actually ran: when you really left and arrived, the delay, time on board against the timetable, distance and average speed, plus totals ("1,813 km on rails · 1 of 2 on time")
- Live running status for the last 4 run dates
- "Your stop" countdown with delay, ETA and journey progress. Tap any station to make it your stop.
- Timeline with scheduled and actual or expected times, platforms, halts and day dividers for overnight runs
- Route map with the train placed from its last reported station
- Good to know: weather at your stop, arriving before sunrise or after dark, long halts ahead, overnight journeys, on-time record, coach order at the platform

### Flights
- Find a flight by number, or by **From and To**: pick two airports (city, airport name, code or older name like "Bombay"), a day and a time, and see every direct flight with local times at both ends, delays, cancellations, terminals and aircraft. Tapping one opens its live status. Codeshares are left out, so each flight shows once.
- Phase-aware layout: before takeoff, in the air, landed, cancelled, diverted
- Live position, altitude and speed from community ADS-B receivers, with an honest fallback when out of range
- Gate, terminal, check-in desks and baggage belt
- Good to know tiles: weather at both ends, aircraft type (narrow-body, wide-body, turboprop), flight time, distance, time-zone change, landing after dark
- **Boarding passes (wallet)**: add any airline's pass from the PDF the airline emails, a screenshot, a photo of a printout, an Apple Wallet file (.pkpass), the camera, or the code's text. Track reads the barcode (QR, Aztec or PDF417; IATA's BCBP format: name, booking reference, flight, day, cabin, seat, sequence), redraws it crisp, and files it with the flight in My trips (adding the flight, and filling in the seat and booking code). The pass opens full screen with the live gate and time, keeps the screen awake, holds a family's passes side by side, and works with no signal. Passes stay on the phone (IndexedDB) and are never uploaded.

### Journeys (plans with many legs)
- A Journeys tab for trips with more than one leg: the cab to the station, the train, the flight after it, the metro at the other end. Trains and flights come from Trips and stay linked (live status, platform, how it went); a bus, cab, metro, ferry, walk or anything else is what you type
- Saved trips that join up (the next leaves where, and soon after, the last got in) are offered as one journey
- Between legs it says the time you have, by the latest times known, a missing link with the distance ("From Yesvantpur Jn to Bengaluru, 26 km: how will you get there?", with Add it), or a night there
- A stay is a leg too: a hotel or a home, with check-in and check-out days (times optional). It sits after whatever brings you there, and its details never go into a shared link or a calendar file
- Every leg's times are in its own place's zone, and say which when the journey crosses zones
- Add to calendar makes one event for each leg and stay
- A street map (MapLibre, with OpenFreeMap's tiles). Airports come from `data/airport-geo.json`, stations from `data/station-geo.json` (8,244 of 8,677), and any other station from the train runs Track has read. Pills mark each leg; pan and pinch work inside the map only
- Show me on the map follows you while the screen is open, after saying that your location stays on the phone
- Someone shared one with you? Save it and tap Follow live: its trains and flights are saved as trips, yours or theirs, and the journey shows how they're running
- Share a whole journey as a `trackapp.dev/j/…` short link (or, when short links are off, a link that carries the journey itself). It holds places, times, and train and flight numbers only: never a PNR, booking code, seat, notes or whose trip it is. Whoever opens it sees it and can save it
- Today shows the journey you're on, or one starting within a day and a half, with its next leg
- Journeys are stored on the phone (`localStorage` "plans"), go into the backup file and come back on import

### Looking back, and looking out
- Arrived: Today stamps your pass with the place and the time you really got in, and the stamp joins your collection in You
- Replay a past trip: the train through its halts at the times it was there, or the plane along the path it flew. Only recorded times and places are used; a trip without enough of them has no replay
- Your year in travel: a film made of your own trips. One line writes the year and never lifts: it turns into a globe, a clock, your arrivals and a signature of your own. Any year with a trip in it has one, and so does your whole travel life. A new year takes over on Today once it has three trips. It leaves as a 1080 by 1920 video at 60 frames a second, every frame drawn and encoded on the phone
- Bring your trips from another app: any CSV (Flighty, myFlightradar24, OpenFlights, a spreadsheet you typed). Each column is read by what's in it, not its name; airports' own time zones are worked out; what it finds is shown first, and what it can't read is said. All on the phone
- Out of your window: the rivers your train or plane crosses, the cities, peaks and lakes on each side, sunrise, sunset and the moon, each with about when, on the 3D earth. "Where am I?" uses the phone's own GPS, in the air too. Works with no signal
- A globe in You with every past trip drawn on it, offline, and the same trips from space: the earth filling the screen, lines thicker where you go more, a flight along any of them, and day and night as they are now. A live train or flight, a past trip and a whole journey open there too, on the path they really took, and any of it can be shared as a picture. "Play every trip" flies through all of them in order, and makes a video of it on the phone
- Which side the sun is on: sunrise and sunset, left or right, worked out on the phone from the route and the sun's position (trains by the timetable, planes on the straight route)
- The pass on Today shows the light and weather at your destination now

### Everywhere
- Shareable URLs. The whole state lives in the address bar, for example `?m=train&no=12786&d=2026-09-29&s=KCG`
- Add to home screen. Opens full-screen like an app, with no app store. The button only appears where the browser can actually add it (iPhone, iPad, Android, Chrome and Edge, Safari on a Mac) and hides once it's added. Chrome and Edge get a one-tap install as soon as they allow it, even with the panel already open. Apple devices, which can't be added by a site, get a two-step picture guide matched to their browser and version
- A live island on every status screen: once the big status card scrolls away, a capsule settles at the top with a train or plane icon, a progress ring, the time that matters now (your stop, departure countdown or landing), how it's running, and a second line only when there's more to say (next stop and platform, gate, altitude and speed, baggage belt). It reshapes itself as the details change, and a tap takes you back to the top. **Pin it** (the pin on the status screen, or on the island) and it stays on top of every screen, keeps itself fresh in the background, and is still there when you close and reopen the app; tap it to open the journey, or tap its pin to let go
- Appearance and clock settings in You
- Light, dark or match-device appearance
- 12-hour or 24-hour clock (it follows your device until you pick). Times on a later day than the journey's start carry a "+1", as printed timetables do
- Auto-refresh while visible, paused in background tabs
- Friendly error screens with next steps, auto-retry countdowns and offline recovery
- Respects reduced motion. Keyboard and screen-reader friendly.

---

## Architecture

```
Browser (trackapp.dev: React and shadcn/ui, served as static files by Cloudflare)
   │
   │  GET /api/train | /api/between | /api/seats | /api/flight | /api/flights | /api/weather
   ▼
Cloudflare Worker ── validates input, checks origin, rate-limits, caches
   │
   ├── Trains:  crowd-sourced running feed (primary for today)
   │            official NTES enquiry (primary for past runs, fallback, coach order)
   │            published timetable (trains between two stations)
   │            IRCTC seat availability, via the same feed's seat enquiry
   ├── Flights: FlightAware AeroAPI on the day (estimates, inbound plane, history), AeroDataBox (schedule, gate, belt, airport departure boards)
   │            airports' own boards, free: HYD, DEL, HKG, TPE and Avinor's in Norway (times, cancellations, gate, belt)
   │            adsb.lol + adsb.fi (live position, raced in parallel)
   └── Weather: Open-Meteo
   │
   ▼
Normalised JSON, one shape per mode, whichever source answered
```

The frontend never talks to a data provider directly and never learns which one answered. Swapping or adding a source is a Worker change only.

**The app** is React, TypeScript, Tailwind and [shadcn/ui](https://ui.shadcn.com), built by Vite. What it knows about trains, flights and trips lives apart from the screens, in plain tested modules in `js/`.

> The Worker lives in `worker/worker.js` and is deployed separately to Cloudflare (see Deploying). Its contract is documented below.

---

## Design guide

How Track looks, moves and speaks, from first principles: tokens, type, colour, spacing, radius,
components, motion, words and flows. See [docs/DESIGN.md](docs/DESIGN.md). New screens follow it;
where the code doesn't yet, its last section is the check before a release.

## Project structure

```
app/
  index.html          Shell, security policy, the address of the data Worker
  src/main.tsx        Start: errors, updates, trips arriving from another address
  src/app.tsx         Which screen for which address
  src/screens/        today, trips, plans (Journeys), search, status (live train and flight), you, ask, tools
  src/components/ui/  shadcn/ui and shadcn.io pieces
  src/components/app/ Track's own pieces, built from those
  src/lib/            Routing, storage signals, the island, background work, sharing
  src/index.css       Colours, light and dark, and type
  public/             Icons, manifest, service worker, privacy page, self-hosted libraries
js/                   What Track knows: live copies, delays, saved trips, journeys, passes, places, sharing, Ask. No screens
data/                 Stations, airports, airlines, world outlines (built by tools/)
site/worker.js        trackapp.dev: share links and their previews
site/keep-last.mjs     a release carries the files of the one before, for a Track that is already open
worker/worker.js      The data service (journey-api)
tools/                Scripts that build the data lists, icons and preview pictures
tests/                Unit tests, and two browser runs: every screen, and what people do
index.html, 404.html, sw.js   The old address (parth8.github.io/track): moves people and their trips to trackapp.dev
docs/                 Design guide
```

---

## Worker API contract

All routes are `GET`, except `/api/short` and `/api/ride`, which also take `POST`. Responses are JSON. Errors look like `{ "error": "code", "message": "Human sentence." }`.

### `GET /api/train?no=12786&date=2026-09-29`
| Param | Rule |
|---|---|
| `no` | 5 digits |
| `date` | `YYYY-MM-DD`, today back to 4 days ago (IST). Defaults to today. |

Response shape (abridged):
```json
{
  "kind": "train", "number": "12786", "name": "...", "date": "2026-09-29",
  "origin": { "code": "AP", "name": "Ashokapuram" },
  "destination": { "code": "KCG", "name": "Kacheguda" },
  "status": { "phase": "not_started | running | arrived", "delayMin": 12, "lastUpdated": "ISO", "servedStale": false },
  "position": { "kmDone": 322, "kmTotal": 769, "stationCode": "BSPL", "stationName": "...", "state": "at | passed", "kmPast": 3 },
  "stops": [{
    "code": "MBNR", "name": "...", "km": 663, "lat": 16.75, "lon": 77.99, "halts": true,
    "platform": "4", "haltMin": 2, "onTimeRating": 6, "passed": false,
    "sched":    { "arr": "ISO", "dep": "ISO" },
    "actual":   { "arr": "ISO", "dep": "ISO" },
    "expected": { "arr": "ISO", "dep": "ISO" },
    "delay":    { "arr": 12, "dep": 12 }
  }],
  "coaches": [{ "code": "KCG", "list": [{ "id": "S1" }] }]
}
```
All times are ISO 8601 with a `+05:30` offset. `stops` includes non-halting stations (`halts: false`) so the map can draw the full line.

### `GET /api/flight?no=6E6252&date=2026-09-29`
| Param | Rule |
|---|---|
| `no` | Airline code plus number, spaces optional (`6E6252`, `AI 101`) |
| `date` | Departure date, local to the departure airport, 2 days back to 7 days ahead |

Response shape (abridged):
```json
{
  "kind": "flight", "number": "6E 6252", "airline": { "name": "IndiGo", "iata": "6E" },
  "status": { "phase": "pre | air | landed | cancelled | diverted", "raw": "EnRoute", "delayDep": 0, "delayArr": -24, "inferred": false },
  "departure": { "code": "HYD", "city": "...", "tz": "Asia/Kolkata", "lat": 17.24, "lon": 78.43,
                 "sched": "ISO", "revised": "ISO", "runway": "ISO", "actual": "ISO",
                 "terminal": "2", "gate": "17", "checkIn": "8-12" },
  "arrival":   { "...same fields...": "", "belt": "2" },
  "distanceKm": 1497,
  "aircraft": { "model": "Airbus A320neo", "reg": "VT-ISA", "hex": "800c5d" },
  "position": { "lat": 23.2, "lon": 77.4, "altFt": 36000, "speedKmh": 815, "trackDeg": 350,
                "at": "ISO", "ageSec": 20, "source": "live | reported", "via": "adsb.lol" }
}
```
`position` is `null` when no receiver has heard the aircraft in the last 10 minutes. The frontend then estimates the position from the schedule and labels it as an estimate. `status.inferred` is `true` when a plane was spotted airborne before the airline updated its status.

### `GET /api/between?from=MYS&to=KCG&date=2026-10-02`
| Param | Rule |
|---|---|
| `from`, `to` | Station codes, 1 to 5 letters, different from each other |
| `date` | The day you board at `from`, `YYYY-MM-DD`, 4 days back to 120 days ahead (IST) |

Response shape (abridged):
```json
{
  "kind": "between", "date": "2026-10-02",
  "from": { "code": "MYS", "name": "Mysore Jn" }, "to": { "code": "KCG", "name": "Kacheguda" },
  "trains": [{
    "number": "12786", "name": "Ashokapuram - Kacheguda SF Express",
    "from": { "code": "MYS", "name": "Mysore Jn" }, "to": { "code": "KCG", "name": "Kacheguda" },
    "startDate": "2026-10-02", "dep": "ISO", "arr": "ISO", "durationMin": 865,
    "runDays": ["Mon", "Tue"], "onTimeRating": 9, "distanceKm": 763, "pantry": false, "special": false
  }],
  "others": [{ "number": "12975", "name": "...", "depTime": "10:30", "arrTime": "01:30", "arrDay": 1, "runDays": ["Thu", "Sat"], "nextDate": "2026-10-03" }]
}
```
`trains` are sorted by departure. `startDate` is the day the train's run began, which is the date the live tracker needs (a train you board after midnight may have started the day before). A train's `from` or `to` can be a nearby station the timetable suggests, such as Delhi Jn for New Delhi. `others` are trains on the route that don't run that day, with the next date they do.

Each train also lists `classes`, the travel classes it carries on this route (`["SL", "3A", "2A"]`).

### `GET /api/seats?no=12306&from=NDLS&to=HWH&date=2026-10-09&cls=3A&quota=GN`
| Param | Rule |
|---|---|
| `no` | Train number, 5 digits |
| `from`, `to` | The train's own boarding and destination codes from `/api/between` |
| `date` | The day you board, today to 120 days ahead |
| `cls` | `1A 2A 3A 3E EA EC EV CC FC SL 2S` |
| `quota` | `GN` (General, default) or `TQ` (Tatkal) |

```json
{
  "kind": "seats", "number": "12306", "cls": "3A", "className": "AC 3 Tier", "quota": "GN", "quotaName": "General",
  "days": [{ "date": "2026-10-09", "kind": "waitlist", "count": 47, "label": "Waitlist 47", "raw": "GNWL119/WL47",
             "fare": 3225, "baseFare": 2825, "catering": 400, "chance": 38 }],
  "updatedAt": "ISO", "source": "IRCTC"
}
```
`kind` is `available`, `rac`, `waitlist`, `regret`, `closed` or `unknown`. `days` holds the asked-for day and the next few runs. `chance` is a confirmation estimate, for waitlist and RAC only.

### `GET /api/flight/past?no=6E6252&date=2026-09-29&from=BLR&to=DEL`

How a flight went on a day up to 360 days back: gates, terminals, belt, plane, and the gate and
runway times. `from` and `to` (optional, together) pick the leg. One AeroDataBox lookup, kept for 400
days for everyone who asks; "no record" is kept for 30. It has its own share of the month
(`FLIGHT_PAST_CAP`), so filling in old trips can't stop live tracking.

### `GET /api/flights?from=DEL&to=BLR&date=2026-10-02&after=17:00`
| Param | Rule |
|---|---|
| `from`, `to` | IATA airport codes, 3 letters, different from each other |
| `date` | Local departure date at `from`, yesterday to 7 days ahead |
| `after` | Optional `HH:MM`. From `12:00` on, only the afternoon half of the board is looked up |

```json
{
  "kind": "flights", "date": "2026-10-02", "from": { "code": "DEL" }, "to": { "code": "BLR", "name": "Bengaluru", "tz": "Asia/Kolkata" },
  "flights": [{
    "number": "6E 6814", "no": "6E6814", "date": "2026-10-02", "airline": { "name": "IndiGo", "iata": "6E" },
    "status": { "raw": "Expected", "phase": "pre", "delayMin": null },
    "dep": { "sched": "ISO", "local": "23:40", "localDate": "2026-10-02", "revisedLocal": null, "terminal": "1" },
    "arr": { "code": "BLR", "sched": "ISO", "local": "02:25", "localDate": "2026-10-03", "terminal": null },
    "durationMin": 165, "aircraft": "Airbus A321 NEO"
  }],
  "partial": false, "partialNote": null, "asOf": "ISO"
}
```
Built from the origin's departure board (AeroDataBox FIDS) in two 12-hour slots. Each slot is cached and shared by every search from that airport and day, whatever the destination, so a search costs at most two paid lookups and usually none. `partial` is `true` when one half of the day couldn't be loaded, and `partialNote` says why.

### `GET /api/weather?lat=17.39&lon=78.50`
Current conditions, hourly forecast and sunrise and sunset for the next few days, in the location's own time zone.

### `GET /api/place?q=vidhana%20soudha&near=12.97,77.60`
Places by name for a journey's legs (a street, a landmark, a metro station, a hotel), from Photon, which searches OpenStreetMap data (© OpenStreetMap contributors, ODbL). `near` puts places near there first; the Worker rounds it to about 10 km and doesn't keep it. Fewer than 3 letters is `400 invalid_place`. Cached a week per query. When Photon can't be reached, towns and areas come from Open-Meteo's place names instead, with `townsOnly: true` (kept a minute); if that has none either, it's `502 upstream_unavailable`.
```json
{ "places": [{ "name": "Vidhana Soudha", "label": "Vidhana Soudha, Bengaluru, Karnataka", "lat": 12.9797, "lon": 77.5913, "kind": "station" }] }
```

### `POST /api/short` and `GET /api/short?id=<id>` (short links for journeys and trips)
Makes `https://trackapp.dev/j/<id>` links. `POST` needs an allowed `Origin`, and `OPTIONS` preflight answers `GET, POST, OPTIONS` with `Content-Type` allowed for allowed origins only. Needs the `QUOTA` KV binding.

`POST` body (JSON, at most 8 KB): `{ "kind": "journey" | "trip", "data": { ... } }`. The Worker refuses, and never silently strips:
- more than 20 items in any array, a string over 300 characters, nesting deeper than 6 levels, over 50 keys in an object: `400 bad_request`
- any key named `pnr`, `bookingCode`, `booking`, `passengers` or `notes` anywhere in `data` (any letter case): `400 bad_request`. The client must remove personal data first.
- a body over 8 KB: `413 too_large`
- more than 30 links a day per visitor (hashed address and day, as for flight lookups): `429 short_limit`
- no `QUOTA` binding: `503 short_links_off`. The client falls back to a link that carries the data itself (`https://trackapp.dev/j#trackj1.g.<gzip>`).

Success is `201`:
```json
{ "id": "Ab3xY9Z", "url": "https://trackapp.dev/j/Ab3xY9Z", "expires": "ISO, 400 days out" }
```
The answer also carries a `key`, kept only on the phone that made the link (the Worker keeps its hash). `POST { "id", "key", "end": true }` deletes the link: You, **Delete shared links** does it for every link this phone made.

`id` is 7 base62 characters from crypto random (retried on a clash). It is stored as `short/<id>` with a 400 day `expirationTtl`; `url` uses `SITE_URL`.

`GET /api/short?id=Ab3xY9Z` answers `200 { "kind": "journey", "data": { ... }, "created": "ISO" }` with `Cache-Control: public, max-age=300`. A malformed, unknown or expired id is `404 { "error": "not_found", "message": "This link has expired or never existed." }`. Without `QUOTA` it is `503 short_links_off`.

The site's 404 page turns `/j/<id>` into `./?v=journey&s=<id>` and `/j#<fragment>` into `./?v=journey#<fragment>`.

### `GET /api/health`
For an uptime monitor (also `HEAD`, no `Origin` needed): `200` when all is well, `503` when the `QUOTA` store isn't answering. Says whether flight keys are set and how the last flight page read went.

### Error codes
| Code | Status | Meaning |
|---|---|---|
| `invalid_train`, `invalid_flight`, `invalid_station`, `same_station`, `invalid_airport`, `same_airport`, `invalid_class`, `invalid_quota`, `invalid_date`, `date_out_of_range` | 400 | Input failed validation |
| `forbidden` | 403 | Request came from a site not in `ALLOWED_ORIGINS` |
| `not_found` | 404 | No run or flight for that number and date |
| `class_not_found`, `not_running`, `tatkal_closed` | 404 | That class isn't on the train, the train doesn't run that day, or Tatkal isn't open yet |
| `rate_limited` | 429 | More than 40 requests a minute from one visitor |
| `upstream_unavailable` | 502 | Every source failed or timed out |
| `flights_not_configured` | 503 | No AeroDataBox key set |
| `quota_exhausted` | 503 | Monthly flight lookups used up |
| `search_not_configured` | 503 | Flight search needs the `QUOTA` KV binding (tracking by number still works) |
| `search_paused` | 503 | Today's flight-data share is nearly used; search pauses first so tracking keeps working |
| `flights_resting` | 503 | Today's share is used up and there's no saved copy of that flight |
| `visitor_limit` | 429 | This visitor has caused `FLIGHT_VISITOR_DAILY` paid calls today |

### Freshness and caching
| Data | Fresh for | Notes |
|---|---|---|
| Train status | 15 s at the Worker | The page (and the pinned island) checks every 30 min while your stop is over 2 h away, every 10 min at 1 to 2 h, every 8 min in the last hour, and stops once it arrives or passes your stop. Not reported 30 min after it was expected: every 10 min for an hour, then no more (Track asks you how it ended). A future day shows the timetable, unchecked. The refresh button always fetches the latest |
| Flight details (paid, and FlightAware's free page before take-off) | 12 h when over 12 h away, 3 h at 6 to 12 h, 1 h at 2 to 6 h, 30 min from 2 h to 30 min, 10 min in the last 30 min (never past the start of the next stage); in the air only free live positions; one check about 15 min after landing (for the belt), then kept for a day. The app checks on the same pattern | Before take-off, a refresh re-reads the airport's whole departure board, updating every flight from there for everyone. At most 8 paid refreshes per flight a day |
| Flight position and landing estimate | live, every 30 s on screen | Free community receivers; the landing time in the air comes from live speed and distance left |
| Live aircraft position | 20 s | Free, so looked up on every refresh |
| Weather | 15 min | |
| Trains between stations | 6 h | Timetables rarely change, so one lookup serves everyone |
| Seat availability | 10 min | Moves through the day, but one lookup serves everyone checking that train |
| Airport departure boards (flight search) | 15 min for today, 6 h for later days | Paid lookups, shared by every search from that airport |
| Backup copy of any result | 6 h | Served, and flagged, if every source is down |

**In the app, one copy per run** (`js/live.js`). Today, the island, the trip page, the full status page, the boarding pass, Know before you go and Ask all read the same copy of a train's or flight's day. Screens asking at the same moment share one request; a timer reuses a copy another screen fetched in the last 15 s. A reply older than the copy already held (a server's fallback copy) never replaces it, and each accepted copy repaints every screen showing that run. The last copy of the six most recent runs is kept on the phone, so a reopened app can't step back in time either.

---

## Deploying

### 1. The Worker (Cloudflare dashboard, no CLI needed)
1. Workers & Pages → Create → Hello World → name it `journey-api` → Deploy.
2. Edit code → paste `worker/worker.js` → Deploy. Do this again whenever `worker/worker.js` changes.
3. Settings → Variables and Secrets:

| Name | Type | Value |
|---|---|---|
| `ALLOWED_ORIGINS` | Text | Your site, such as `https://trackapp.dev` (the domain only, no path) |
| `ADB_KEY` | **Secret** | AeroDataBox key from RapidAPI (optional; flights stay off without it) |
| `FA_PAGE` | Text | Optional. `off` stops reading FlightAware's public flight page, which is otherwise the first source for flights from two days back to two days ahead: free, read when someone asks, one copy a minute shared by everyone, and Refresh can ask again after 15 seconds. |
| `FA_KEY` | **Secret** | Optional. FlightAware AeroAPI key. From 12 hours before departure to 2 hours after landing, flights come from FlightAware: the airline's estimates for leaving the gate, take-off, landing and reaching the gate; the plane flying in and whether it can make the turnaround; gates, belts; and the last two weeks of the flight. AeroDataBox stays the fallback. |
| `FA_MONTHLY_CAP` | Text | Optional. AeroAPI calls a month (default `300`). A flight check is one call, two while the inbound plane matters. |
| `FA_PER_FLIGHT_DAILY` / `FA_VISITOR_DAILY` | Text | Optional. AeroAPI calls one flight can use a day (default `16`), and new flights one visitor can bring onto it a day (default `4`). |
| `ADB_HOST` | Text | Optional. Defaults to `aerodatabox.p.rapidapi.com` |
| `REQUIRE_ORIGIN` | Text | `false` only while testing in a browser tab. Remove afterwards. |
| `FLIGHT_LOOKUP_CAP` | Text | Optional. Paid AeroDataBox calls a month for tracking and search together (default `180`, which is 360 of the free plan's 400 units). Released day by day; unused days roll over. |
| `FLIGHT_VISITOR_DAILY` | Text | Optional. New flights or searches one visitor can bring in a day (default `3`). Refreshing ones they follow, or ones anyone already looked up, doesn't count. |
| `FLIGHT_VISITOR_CALLS` | Text | Optional. Every paid call one visitor can set off in a day, refreshes included (default `30`; following one flight to landing takes about 13). |
| `FLIGHT_PAST_CAP` | Text | Optional. How many of the month's lookups may fill in past flights (default `60`). Each past flight is looked up once and kept. |
| `FLIGHT_PER_FLIGHT_DAILY` | Text | Optional. Paid refreshes one flight can use a day (default `8`). |

4. **The flight-data budget** (needed for flight search, strongly recommended for tracking) lives in a KV store:
   - Storage & Databases → KV → Create namespace → name it `track-quota`.
   - Back in the Worker: Settings → Bindings → Add → KV namespace → Variable name `QUOTA`, namespace `track-quota` → Deploy.

   Without it, flight search shows "almost ready" and flight tracking runs unguarded.

   **How the budget stretches.** Each AeroDataBox call costs 2 units; the free plan has 400 a month. Paid calls are the last resort:
   1. A copy already fetched (paid, or free from FlightAware's page) is reused, by every Cloudflare location (paid copies are shared through KV, for 36 hours), for as long as the flight's stage allows: 12 hours when it's over 12 hours away, 3 hours at 6 to 12 hours, 1 hour at 2 to 6 hours, 30 minutes from 2 hours to 30 minutes, 10 minutes in the last 30 minutes. The app checks on the same pattern.
   2. A flight known to be in the air is kept current on free live positions (adsb.lol, adsb.fi) instead of a paid refresh.
   3. A departure board fetched for a search (hundreds of flights in one call) answers tracking for any flight on it.
   4. The airports' own boards (`AIRPORT_BOARDS` in the Worker) bring the last copy up to date when they can settle it: cancelled, left, landed, unmoved, or both ends' new times. Read whole, at most every 3 minutes, shared by everyone; one that fails is left alone for 10 minutes. `/api/health` shows how each last answered.
   5. Otherwise a paid call, if today's share of the month and the visitor's daily share allow it.
   6. If not, the last known copy is shown with its age, or a clear "resting for today" message. Trains are never affected.

Optionally, add a Rate Limiting binding named `LIMITER` for platform-level rate limits. Without it, the Worker uses a simpler limiter that runs separately in each Cloudflare data center.

### 2. The site
Cloudflare builds it from `main` on every push (Workers Builds, `wrangler.jsonc`): `npm ci`, `npm run build`, then `dist/` is served. To run it on your machine: `npm ci && npm run dev`.

GitHub Pages still serves the root of `main` at the old address, only to send people and their trips on.

### 3. Pointing the site at a different Worker
The Worker address appears twice at the top of `app/index.html`: in `<meta name="api-base">` and in the `connect-src` part of the security policy. Change both, and add your site to the Worker's `ALLOWED_ORIGINS`.

---

## Security and privacy

- **Strict Content Security Policy.** Scripts load only from this site. The page can connect only to its own Worker and the map tile server.
- **No untrusted HTML.** The screens are React, which writes all data as text; nothing sets HTML from data.
- **Secrets stay server-side.** The AeroDataBox key lives in the Worker as a secret and never reaches the browser or this repository.
- **The Worker validates everything.** It checks each request's origin against an allowlist, rate-limits per visitor, and validates every input before calling a source.
- **Nothing about visitors is stored.** No accounts, cookies, analytics or history. Everything you save (trips, journeys, PNRs, people, photos, settings, the latest live copies) is kept on the device, in `localStorage` and IndexedDB. A PNR leaves it when you ask for its booking status, and again as Track rechecks that booking until the chart is out: the Worker passes it to RailYatri, keeps the answer 5 minutes under a hash of the PNR (no longer backup copy), and its code never logs it. The Worker's KV store holds the month's count of paid flight lookups, airport details, and, for 2 days, which flights and routes a visitor looked up and how many links they made, keyed by a one-way hash of the address and day (never the address itself).
- **Boarding passes never leave the phone.** Reading the barcode happens in the browser (the phone's own reader, or zxing); passes are kept in IndexedDB on the device and aren't sent to the Worker or anywhere else. Adding a pass for a flight that isn't saved makes one flight lookup, by flight number and day only.
- **Works offline.** A service worker (`sw.js`) keeps copies of the site's own files, network first: online it changes nothing, offline (or on a very slow network) the kept copies answer, so passes and saved trips open at the gate.
- **Security headers** on every page (`_headers`, and `site/worker.js` for what it answers): HSTS, `nosniff`, no framing, a strict referrer policy, and only the camera (passes) and location (follow-me) allowed.
- **Delete everything.** You → Delete everything on this phone clears every store, the boarding passes and the offline copies. There's no account and no other copy, so that is the whole of deleting your data. The privacy page (`privacy.html`) says what's sent where.
- **Checked on every push.** GitHub Actions runs the unit tests (`.github/workflows/tests.yml`); the browser suite runs locally (see Testing).
- **No referrers are sent.** Referrers are suppressed and credentials are omitted from API calls.

---

## Testing

```
npm ci
npm run types && npm test      # types; the Worker, live data, trips and search, offline
npm run build                  # then, with Playwright installed:
node tests/screens.e2e.mjs     # every screen on 11 sizes
node tests/flows.e2e.mjs       # adding, changing, deleting, backing up, sharing, no signal
```
Worker tests answer upstream calls from recorded responses in `tests/fixtures`, so they run offline and give the same result every time. Flight search is tested against a departure board in AeroDataBox's published format (`tests/fids.mjs`).

To refresh the airport list, download `airports.csv` and `countries.csv` from [OurAirports](https://ourairports.com/data/) and run `node tools/build-airports.mjs airports.csv countries.csv > data/airports.json`. To redraw the app icons, run `node tools/build-icons.mjs`.

To refresh the station list, save NTES's station list (the `arrStationList` array) as JSON and run `node tools/build-stations.mjs ntes.json datameet-stations.json > data/stations.json`.

---

## Known limitations

- **Train data is crowd-sourced first.** It usually matches the official feed within a minute, but it can shift. The timeline says so.
- **Train positions come from station reports.** The train is placed along the line from its last report, not from GPS.
- **ADS-B coverage over India is patchy.** Altitude and speed appear only when a community receiver can hear the aircraft. Otherwise the app shows time in the air and distance left.
- **The official railway feed may block some cloud regions.** Visitors outside India may only get the crowd-sourced source.
- **Flight data runs on a free plan.** Its monthly lookup quota is shared by everyone using this deployment.
- **Unofficial access.** Railway data is fetched from public pages without an official API. Keep usage personal and cached.
- **Route search shows direct trains and flights only.** Journeys that need a change aren't suggested.
- **Flight data has a daily budget.** The month's AeroDataBox calls are shared out day by day (`FLIGHT_LOOKUP_CAP`). Search pauses first, then new lookups rest until tomorrow, while flights already checked keep showing. Departure boards for today are up to 15 minutes old; tap a flight for its live status.
- **Seat availability is a snapshot.** It's up to 10 minutes old and can change before you book. Book on IRCTC.

---

## Data sources and attribution

| Data | Source | Licence or terms |
|---|---|---|
| Train running status | Crowd-sourced running feed and Indian Railways NTES public enquiry | Public pages, unofficial use |
| Trains between stations | Published timetable, via the crowd-sourced feed's timetable search | Public pages, unofficial use |
| Station names and codes | Indian Railways NTES station list | Public data |
| Older station names (search only) | [datameet/railways](https://github.com/datameet/railways) | CC0 |
| Seat availability and fares | IRCTC, via the crowd-sourced feed's seat enquiry | Public pages, unofficial use |
| Airport names and codes | [OurAirports](https://ourairports.com/data/) | Public domain |
| Rivers, cities, peaks and lakes | [Natural Earth](https://www.naturalearthdata.com) 1:10m (`tools/build-window.py`) | Public domain |
| Airports' time zones, airline and airport codes for imports | timezonefinder ([OpenStreetMap](https://www.openstreetmap.org/copyright) borders); [Wikidata](https://www.wikidata.org) | ODbL; CC0 |
| Where stations are | [Wikidata](https://www.wikidata.org) | CC0 |
| Flight schedules, gates, belts | [AeroDataBox](https://aerodatabox.com) | Attribution required (shown on every flight screen) |
| Gates, belts, times, cancellations | [Hyderabad](https://www.hyderabad.aero), [Delhi](https://www.newdelhiairport.in), [Hong Kong](https://data.gov.hk/en-data/dataset/aahk-team1-flight-info) and [Taoyuan](https://www.taoyuan-airport.com) airports; [Avinor](https://partner.avinor.no/en/services/flight-data/) | Public boards; Avinor asks for "Flight data from Avinor" linked beside the data, and a read at most every 3 minutes |
| Live aircraft positions | [adsb.lol](https://adsb.lol), [adsb.fi](https://adsb.fi) | ODbL (adsb.lol); non-commercial with credit (adsb.fi) |
| Map tiles | [OpenFreeMap](https://openfreemap.org), [OpenMapTiles](https://openmaptiles.org) | Free, attribution required |
| Map data | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL |
| Weather, and town names when place search is down | [Open-Meteo](https://open-meteo.com) | CC BY 4.0 |

### Bundled third-party code and fonts
| Component | Version | Licence |
|---|---|---|
| Geist | variable | SIL OFL 1.1 (`app/public/licenses/geist-OFL.txt`) |
| Comfortaa | variable | SIL OFL 1.1 (`app/public/licenses/comfortaa-OFL.txt`) |
| React, shadcn/ui, Radix, Motion, Tailwind, Recharts, Embla, Vaul, Sonner, cmdk | `package.json` | MIT |
| shadcn.io pieces | copied into `app/src/components/ui` | Free pieces, open source |
| mp4-muxer | `package.json` | MIT |
| Lucide icons | `package.json` | ISC |
| Earth pictures | n/a | NASA Earth Observatory's Blue Marble (August, topography and bathymetry; close up, from NASA GIBS) and Black Marble (2016), free to use with credit. Drawn by `js/space.js` and `js/earth.js`, no map engine |
| MapLibre GL JS | 6.11.2 | BSD-3-Clause (`app/public/vendor/maplibre/LICENSE.txt`) |
| @zxing/library | 0.23.0 | Apache-2.0 (`app/public/vendor/zxing/LICENSE`) |
| bwip-js | 4.11.4 | MIT (`app/public/vendor/bwip-js/LICENSE`) |
| pdf.js (pdfjs-dist) | 5.4.624 | Apache-2.0 (`app/public/vendor/pdfjs/LICENSE`) |

Track is not affiliated with Indian Railways, any airline, or any provider above. Always confirm times at the station or with your airline.

---

## Licence

Track's own code is [MIT](LICENSE): use it, change it and share it, for anything, keeping the notice.

That covers the code only. The data, airline logos, plane photos, fonts and bundled libraries belong to others and keep their own terms, listed above. Some of the data is for personal, non-commercial use only, so check those terms before you run your own copy.

---

## Roadmap

Deliberately short. Depth over breadth.

- [x] Find a train by stations, date and time
- [x] Seat availability on route results
- [x] Find a flight by airports, date and time
- [ ] "Should I leave for the station now?" nudge
- [ ] Clearer disruption explanations (diversions, reschedules, cancellations)
- [ ] Screenshots in this README

---

Built with ♥ (and coffee and Claude) by [Parth](https://parth8.github.io/portfolio/), because life's too short for trackers that fire 266 requests to show you one train.

[LinkedIn](https://linkedin.com/in/aggarwalparth) · [Portfolio](https://parth8.github.io/portfolio/)
