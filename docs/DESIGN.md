# Track design guide

How Track looks, moves and speaks, and why. Every rule here starts from one question: what does a
person in the middle of a journey need from this screen, right now? Values are the ones in the code
(the tokens in `app/src/index.css` and the components in `app/src/components`). If code and guide disagree, fix one of them, then
say so in the commit.

---

## 1. First principles

Track is used on a platform, at a gate, in a cab, and by someone at home following a trip. That
person is often in a hurry, standing up, holding one thing and the phone in one hand. They might be
on a bad network, and may be anxious. Eight rules follow from that.

1. **True, or silent.** Show only what a source reported or what the traveller told Track. Never a
   guess presented as a fact, never advice built on an assumption (no "leave by", no "you'll make
   the connection", no "it will catch up"). When something isn't known, say so in plain words
   ("Not reported", "No live update yet") or show nothing at all. A wrong "On time" is worse than
   no chip.
2. **One answer everywhere.** A train is late by the same minutes, in the same words and the same
   colour, on Today, the island, the trip, the full page, the share card and Ask. Every screen reads
   one shared copy of a run (`js/live.js`). An older copy never replaces a newer one.
3. **Glance first, detail on demand.** The top of every screen answers "where is it and when do I
   get there?" in one look. Everything else folds below or opens in a sheet.
4. **Alive around the facts, still on them.** Every tab is a place, with a sky, a land and a train
   crossing it. Times, codes, gates and delays sit on plain paper in plain ink, so a late chip still
   stands out. Scenery never carries information, and never moves a fact.
5. **Thumb first.** Every action can be reached and hit with a thumb: 44px or more, in the lower
   two thirds where it matters, no precise taps, no hover-only controls.
6. **Works with no signal.** Saved trips, passes and the last live copy open offline. When data is
   old, the screen says how old.
7. **Private by default.** Everything lives on the phone. A PNR leaves it only to look up its
   booking. Nothing personal goes into a share link.
8. **Consistency is a feature.** A person learns Track once. The same thing always looks the same,
   sits in the same place, and is called the same name.

---

### Knowing what to do without being told

Two books settle most arguments about a screen: Don Norman's *The Design of Everyday Things* and Steve
Krug's *Don't Make Me Think*. What they mean in Track:

| Idea | In Track |
|---|---|
| **Signifiers** (Norman): what you can do should be visible | Anything you can tap or type in has the darker line, a filled colour, or an arrow. Anything you only read has none of them |
| **Mapping**: a control sits by what it changes | The zone pill is beside its time. Coaches are drawn in the order they stand on the platform |
| **Feedback**: every action answers at once | A press tints, a button says "Checking…", a toast says what happened |
| **Constraints**: make the wrong thing impossible | Days with no data can't be picked. A main button waits until it can work, and says why |
| **Errors are the design's fault** | Undo rather than "Are you sure?". A mistyped number is looked up both ways first |
| **Self-evident** (Krug): no thinking needed | One name per thing. If a control needs a sentence to explain it, change the control |
| **People scan, they don't read** | The answer is the biggest thing on the screen. Related things sit 12px apart, sections 24px |
| **Conventions beat cleverness** | A search box is a capsule with a magnifier. Selected is filled. A dashed box is an empty place |
| **Omit needless words** | Halve the sentence, then look again |

---

## 2. Information architecture

### Tabs (bottom bar, always five)

| Tab | Job | First thing on screen |
|---|---|---|
| **Today** | What's next, right now | The pass for your next trip (up to 30 days ahead), then search |
| **Trips** | Everything saved, trains and flights | Upcoming, Past, All · whose trips · the list (Past: the summary card first) |
| **Journeys** | Trips with more than one leg | Journeys still to come, soonest first; finished ones after |
| **Search** | Find a train or flight, by number or between places | The number box, or From and To |
| **You** | You, the people you follow, your travel added up, settings | Your card, then your numbers |

### Where things open

- **A page** for anything you might come back to or share: a live train or flight, a plane, a
  journey. It has its own address, so Back and links work.
- **A sheet** for a task or a detail that belongs to the screen behind it: add a trip, a trip's
  details, a boarding pass, sources. On touch a sheet closes with a swipe down, or with Back. There
  is no close cross on touch.
- **The island** for the one trip that matters today, while you're anywhere else in the app.
  On Today it waits until the pass has scrolled off: the pass says the same.
- **A toast** for the result of something you just did ("Deleted 12786 on Thu 10 Dec · Undo").
  Never for news you didn't cause.

### Order inside a screen (top to bottom)

1. **Where you are:** title, then whose trip it is when it isn't yours ("Mum's trip").
2. **The answer:** the live status, or the result for a past trip.
3. **The two ends:** where from and where to, times, platform or gate.
4. **The picture:** a map, a chart or a timeline.
5. **The numbers:** tiles.
6. **Your booking and passes.**
7. **What changed.**
8. **Actions:** Share, Edit, then Delete, always last and always red.

**Each fact, and each way in, once.** Before adding something, look for it on the same screen and in the
tab bar. If it's there, don't add it again:

- A tab is reached from the tab bar, so a screen has no card that only opens a tab. (Today's "All my
  trips", beside the pass it belongs to, is the one exception.)
- A length, a distance or a terminal shown between the two airports isn't shown again as a tile.
- Totals live on You. A list says its own in one line, so the trips come first.
- When a whole card opens something, one arrow says so. No "Track live" on every card.

Why: every extra unit of information competes with the ones that matter and makes them harder to see
([Nielsen Norman Group, heuristic 8](https://www.nngroup.com/articles/aesthetic-minimalist-design/)).

A section that would be empty isn't drawn. Never show an empty heading, "null", or a lone "Not
added" where nothing could be added.

---

## 3. Layout and spacing

Tailwind's 4px scale, and few steps from it.

| Where | Value |
|---|---|
| Page gutter | 16px |
| Inside a card | 16 to 20px |
| Between cards on a page, and the coloured tiles on You | 16px (`gap-4`) |
| Inside one card: small tiles, rows of a list | 12px (`gap-3`) |
| Between groups | 24px (`gap-6`), or a `SectionTitle` |
| A label and its field | 8px |
| An icon and its words | 6 to 8px |

- Safe areas are respected everywhere (`env(safe-area-inset-*)`).
- **No sideways scroll and no pinch zoom.** Words wrap. Fields are 16px or more, so iOS never zooms.
- From 1024px the tab bar becomes a rail and a page can use two columns.
- Sizes are in rem and follow the phone's text size. Look at a new screen at 320px and at 360px with
  150% text: big times use `min(rem, vw)`, and padding inside a tight control stays in px.

---

## 4. Shape

`--radius` is 14px and the rest follow from it.

| Shape | Use |
|---|---|
| `rounded-3xl` | A card on a page, a sheet's corners |
| `rounded-2xl` | A field, a row or a tile inside a card or sheet |
| `rounded-xl` | A small thing inside one of those: a logo, a swatch |
| `rounded-full` | Anything to tap that isn't a row: buttons, pills, the tab bar, the island. Badges too |

An inner corner is never rounder than the one around it. Buttons are 48px in sheets, 44px on pages and
36px in a row, where `tap` grows the target to 44px without growing the drawing.

Cards are white on a cool grey page with a soft shadow and no outline; in the dark they're lighter than
the page. A hairline (`divide-y`, `Separator`) only separates rows in one card.

---

## 5. Type

Two variable fonts, bundled with the app, and one rule between them:

- **Comfortaa** (`poster`) is Track's voice: tab titles, section names, posters, totals you've earned.
  It's one round stroke, like the rails.
- **Geist** is for facts: times, codes, gates, names of trains, every control. Numbers that change or
  line up use tabular figures (`.tn`). A fact is never set in Comfortaa.

| Use | Style |
|---|---|
| A tab's title | `poster`, 16vw up to 4.8rem, its feet behind the land |
| The one number to see first | 32 to 56px, bold, tight |
| A card's title | `text-lg` or `text-xl`, bold |
| A section's title | `poster text-2xl` (`SectionTitle`) |
| Words and rows | 16px, or 15px semibold for a row's name |
| Notes | 13px, muted |
| The smallest there is | 11px: a tab's name, AM or PM |

Sentence case everywhere.

---

## 6. Colour

shadcn/ui's tokens, in Track's colours. They're written once, in `app/src/index.css`, for light and dark.
Screens use the names (`bg-card`, `text-muted-foreground`, `bg-train-soft`), never a raw colour.

| Token | Colour | Means |
|---|---|---|
| `primary` | Midnight ink; cream in the dark | Act here. A main button also has the six rails along its foot (`rails`), and they swell as you press |
| `link` | The ink of the tab you're in | Words and icons you can press |
| `world`, `world-soft`, `world-ink` | Sky, coral, mint, indigo or violet | The tab you're in: set once, on the page, by the screen |
| `train` | Tangerine | A train |
| `flight` | Open sky | A flight |
| `journey` | Mint | A whole journey, many legs |
| `success` | Green | On time, done |
| `warning` | Amber | Late by 5 minutes or more |
| `danger`, `destructive` | Red | Late by 30 or more, cancelled, delete |
| `band-1` to `band-6` | Midnight blue to coral | The six tracks |

Each meaning has three parts: the strong colour, a pastel (`-soft`) to put things on, and an ink
(`-foreground`) that reads on the pastel. Pastel surface, dark ink, one strong accent: that's the look.

**The mark** (`js/mark.js`) is the six tracks: they come in level like a train and lift off like a plane, edge to edge
on one ground, deep violet with a violet, a magenta and a blue cloud. No letter on it. The name, where it's needed, is
"track" on its own in Comfortaa. The same drawing makes the icon, the startup screen, a link's picture and the picture
of a trip; none of them carries a slogan. Run `tools/build-icons.mjs` and `tools/build-previews.mjs` after a change.
The startup screen (`app/index.html`, `lib/splash.ts`) shows once each time Track is opened, never on a reload, plays
once the app behind it is ready, takes two seconds, and leaves as it came: the tracks sweep left to right and uncover
the app. A tap skips it. The name is in `DAWN`, gold into rose, never white.

**The six tracks** are Track's own mark: six bands of colour, the sky from noon to sunset. They're the
logo, the line a trip runs along, the tracks across every scene, the foot of a main button, the globe's
arcs and the year film.

The picture that goes with a shared trip (js/share-card.js) is a poster of that trip and no other: its grainy ground is the
sky where and when it leaves melting into the sky where and when it gets in, and the six tracks lift off the real Earth at
one place, weave through the two codes and land at the other. The dots stand where the places are; one Track can't place
gets none.

The phone's own bar (clock, notch, camera hole) always has the colour of what is right under it, on every screen and while
scrolling (lib/bar.ts): the sky goes on up behind it. It is never a strip of its own.

Motion runs at the screen's full frame rate, always. It is never slowed or stopped to save work while any of it can be
seen, behind a sheet included; only what is wholly out of sight rests.

**The year film** (`js/film.js`) is the same place at its loudest. Every card stands on a ground: at night the
sky with a slow aurora and stars, by day one of four meshes (sun, mint, coral, cobalt): clouds of neighbouring
hues melting into each other under the grain of film. It is one shot, never a run of slides:
each picture becomes the next (through the 0 of the year to the earth in it, the longest delay's label into the sun, the
sun into the first stamp, the stamps into the petals of your signature) while one colour melts into the other. Each
number arrives in a way its own picture gives it (`enter`, js/film-punch.js), no two alike in a row, and only the opening
slams. After it lands, about two seconds to read it. One thing moves per card and it is
always the thing being counted: a clock's hand sweeps the hours on board, the months are a hill the sun stands
over, places are stamps, and the last card is your own earth with the year's routes on it. Words are Comfortaa,
drawn a touch heavier; numbers that are facts stay in Geist. Ink is night (`#0d1033`) on every daylight ground.

**Worlds.** Each tab is one place and one colour: Today the hills (sky blue, and the hour's light), Trips
the coast (coral), Journeys the road (mint), Search the city (indigo), You the mountains (violet). A page
runs from its sky (`Backdrop`), through a wash of its colour, down to its ground (`Ground`). The title
stands between the sky and the land, so the land hides its feet, and it sets behind it as you scroll.

**Things you hold** (a ticket, a tile, a tool) wear a `hue-*`: light coming through deep colour. Four soft
clouds over a dark ground melt into each other, brightest at the top and away from the words, under the grain
of film. Nothing in a tile moves: an iPhone lets a moving layer out of its card's round corners. Never rings, never a flat two-colour fade. Words on them are white in both themes and
at least 4.5:1 where they sit; where the title is at the top, add `hue-low` and the light comes from below.
One deep card to an area: the tiles, tools and rows beside it add `hue-soft`, the same colours as a light tint of
the card, with the page's own ink. Their icon is a `sticker`: a crooked piece of glass, or the hue itself on a quiet one. Train and flight keep one hue each; a journey has a colour
of its own (`hueOf`), the same wherever it's shown.

**Stamps** (`Postmark`) are round from a flight and square from a train, in their country's ink (`js/countries.js`): one
hue a country, near its flag's where that's free. You shows one page of eight; the whole passport is a sheet by
country, with flags.

What a delay's colour means is decided once, in `js/util.js` (`delayTone`), for every screen.

---

### The 3D earth

The earth fills the screen, its curve near the top. Each route is one of the six tracks: a solid line
with a thin dark edge, no glow, no outlines on the coasts. A line is 2.6, 3.6 or 4.8px for 1, 2 to 9,
or 10 and more trips, and its places grow with it. A card for each route swipes along the foot. It opens
in daylight; "Day and night now" is a choice. Something on its way is where it really is, with what's ahead
dotted. Every live map has a "3D" button in its top right corner that opens it.
 The earth is drawn again only when it moves.

## 7. Depth

Page, card, then what floats: the tab bar and the island (glass), sheets, toasts. Only what floats has
blur or a strong shadow.

---

## 8. Components

Everything is [shadcn/ui](https://ui.shadcn.com), copied into `app/src/components/ui` as shadcn intends,
with a few animated pieces from [shadcn.io](https://www.shadcn.io/ui). Look there before making anything.
What those don't have is built from them in `app/src/components/app`:

| Piece | What it's for |
|---|---|
| `Page`, `Pushed` | A tab's screen; a screen opened from another, with Back |
| `present()`, `ask()` | A sheet: a Vaul drawer on a phone, a dialog on a computer. A question before something that can't be undone |
| `toast()` | What just happened, with Undo where there is one |
| `Panel`, `SectionTitle`, `Row`, `Tiles` | A card, a heading, a line in a list, a grid of numbers |
| `Segments`, `Pills` | One of a few; filters |
| `PlacePair`, `PlaceField`, `DayField` | From and To; a date |
| `Trouble` | What went wrong and what to do now |
| `Way`, `Bend`, `TrackMark` | The six tracks as a progress line, as a sweep across a card, and the icon |
| `Scene`, `Poster`, `Blank` | A place to look at; a card that is one; an empty screen that shows somewhere to go |
| `Sky`, `Passing` | The real light over a place, on passes and live pages; the land or clouds going by, only while the trip moves |

Icons are [Lucide](https://lucide.dev), one meaning each. The phone's own icons appear only in the
install guide, where they have to match what's on the phone.

---

## 9. Motion

[Motion](https://motion.dev) springs, and the browser's View Transitions between screens. Things move
from where they were: a pass flips, a sheet follows the finger, a number rolls to its new value.

- Motion says what changed or where something went. An entrance plays once, never again on a refresh.
- Moving backgrounds stop when they're off screen, and work that has to happen never waits for the
  phone to be idle: a moving background can keep it from ever being so.
- Tabs slide the way they sit in the bar. A card you tap grows into its page, and Back shrinks it again
  (`data-morph` on the card, `data-hero` on the page).
- With Reduce Motion on, everything still works and nothing travels.

---

## 10. Words and data

- **Delays:** "37m late", "8m early", "On time" (under 5 min either way). A long one reads "1h 7m
  late".
- **Estimates:** "~4:10 PM". A moved time shows the plan struck through beside it.
- **Unknown:** "Not reported", "No live update yet", "Its landing wasn't reported", or nothing.
  Never "Climbing" or "Out of range" for missing data.
- **Times:** the place's own clock, with its zone named when the two ends differ, and "+1" on a
  later day than you board.
- **Distances:** "834 km". **Durations:** "1h 55m", "2d 4h". Use Indian digit grouping
  ("1,858 km").
- **Whose:** "Your trip", "Mum's trip", "Did Mum reach it?". Never "the user".
- **Sources:** every number can be traced. The Sources sheet says where each one comes from and how
  fresh it is.
- **Actions:** say what happens ("Save to My trips", "Add boarding pass", "Delete trip"), never "OK"
  or "Submit".
- **Asking:** one question at a time ("Did you reach Kacheguda?"), with "Don't ask again" when it
  won't come back.

---

## 11. Flows

- **Add a trip:** by PNR, by train number and date, or by flight number and date, or from a
  boarding pass. Any day can be added. The sheet says what can be shown for that day (live, the
  timetable, or how it went).
- **Follow a trip:** Today's pass, then the trip sheet, then live status. The island pins itself on
  travel day. Refresh checks the source; timers follow the agreed cadence.
- **The trip ends:**
  - when the railway or airline reports the arrival;
  - when you tell Track ("Did you reach it?");
  - or, if the source goes quiet, Track asks you and shows "Not reported" until someone answers.
- **Share:** a link that opens live status at your stop, never with personal details. The preview
  in the chat app shows the live line.
- **Boarding pass:** camera, a photo, the airline's PDF, or a pasted code. It's read on the phone,
  kept on the phone, and opens with no signal, full screen, with the live gate.
- **Change of mind:** a result belongs to the search that found it. Change the number, day or place
  and it goes, so it can't be saved by mistake. What's found below a button is scrolled into view.
  A tap beside a form you've typed in asks before closing it.
- **Forms:** a label sits 8px above its own box and 16px below the field before it, in every sheet.
- **Couldn't save:** never say a thing was added, changed or removed unless storage took it.
- **Delete:** Undo in the toast, always. "Delete everything on this phone" is the only step that
  can't be undone, and it says so first.

---

## 12. Accessibility

- Hit areas are 44px or more. A smaller drawing grows its target invisibly (a pseudo-element),
  never its looks. WCAG 2.5.8 asks for 24px; Track keeps Apple's 44. A dense grid of equal targets
  (the date picker's days) is the one allowed exception.
- Visible focus follows the keyboard only (`:focus-visible`). A sheet title that takes focus for
  screen readers shows no ring.
- Every icon button has a label. Charts and maps carry a text summary (`aria-label`). Live changes
  are announced politely (`role="status"`).
- Contrast is 4.5:1 or more for words, 3:1 for large ones. `tests/screens.e2e.mjs` measures it.
- Colour is never the only signal.
- Pinch zoom is off by the owner's choice. In return, text follows the phone's text size, inputs are 16px, and
  words that matter wrap instead of being cut.
- Reduced motion is honoured everywhere.

---

## 13. Before you ship a change

1. Is every number on screen from a source or the traveller? Remove anything guessed.
2. Does it read the shared copy (`js/live.js`) and say the same as every other screen?
3. Is it a shadcn piece, with colours from the tokens?
4. Light and dark, 320px wide, 150% text, no signal, a long station name, no data?
5. Is a section still drawn when it's empty? It shouldn't be.
6. Is each fact, and each way in, on the screen once (section 2)?
7. Do these pass?

```
npm run types && npm test && npm run build
NODE_PATH=$(npm root -g) node tests/screens.e2e.mjs   # every screen on 11 sizes, light and dark, big text
NODE_PATH=$(npm root -g) node tests/flows.e2e.mjs     # what people do, tapped through
```

`screens.e2e.mjs` fails on a sideways scroll, cut or tiny words, low contrast, a target that's too small, a
button with no name, a stray "null" and any error. Rules don't catch ugly: look at the screen too.
