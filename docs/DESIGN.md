# Track design guide

How Track looks, moves and speaks, and why. Every rule here starts from one question: what does a
person in the middle of a journey need from this screen, right now? Values are the ones in the code
(`theme.css` tokens and the components in `js/`). If code and guide disagree, fix one of them, then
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
4. **Calm.** Motion confirms what happened. It never decorates while you wait. Colour is a signal,
   not decoration: most of the screen is paper, ink and one card colour, so a late chip stands out.
5. **Thumb first.** Every action can be reached and hit with a thumb: 44px or more, in the lower
   two thirds where it matters, no precise taps, no hover-only controls.
6. **Works with no signal.** Saved trips, passes and the last live copy open offline. When data is
   old, the screen says how old.
7. **Private by default.** Everything lives on the phone. A PNR leaves it only to look up its
   booking. Nothing personal goes into a share link.
8. **Consistency is a feature.** A person learns Track once. The same thing always looks the same,
   sits in the same place, and is called the same name.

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

A section that would be empty isn't drawn. Never show an empty heading, "null", or a lone "Not
added" where nothing could be added.

---

## 3. Layout and spacing

Everything sits on a **4px grid**, using a few fixed steps.

| Token | Value | Use |
|---|---|---|
| side gutter | 20px | Page titles and content on phone widths |
| `--pad-card` | 16px | Inside every card and tile |
| `--gap-card` | 12px | Between cards in a group, between tiles |
| section gap | 24px | Between sections (a label and its content belong to the section below) |
| label to content | 12px | Under a section or sheet label |
| tight | 4px / 8px | Inside a row: an icon and its text, a value and its unit |

Rules:

- Respect the safe areas (`env(safe-area-inset-*)`). The tab bar and island never sit under the
  home indicator or the notch.
- **No sideways scroll and no pinch zoom.** Content wraps; long names balance onto two lines.
  Inputs are never under 16px text, so iOS never zooms.
- Grids are two columns of equal width (`repeat(2, minmax(0, 1fr))`). When a grid has an odd
  number of tiles, the last one spans both columns.
- Lists line up on the same left edge as the title above them.

---

## 4. Shape: radius and height

| Token | Value | Use |
|---|---|---|
| `--r-card` | 24px | Every card on a page, the stats card, the map card |
| `--r-nest` | 16px | A card inside a card (tiles, rows, the boarding pass list, primary buttons) |
| pill | 999px | Chips, pills, the segmented control's thumb, the island |
| icon box | 8–12px | A square behind an icon (mode icons, tile icons) |

The nesting rule: **an inner radius is the outer radius minus the padding between them.** That is
why a 16px tile sits in a 24px card with roughly 8px between them.

| Token | Value | Use |
|---|---|---|
| `--h-chip` | 24px | Status chips ("37m late", "Boarding") |
| `--h-pill` | 36px | Filter pills, small actions in a row ("Paste", "Why?") |
| `--h-icon` | 44px | Round icon buttons (back, add, refresh); the minimum hit area for anything |
| `--h-cta` | 52px | Main buttons (`.cta` and `.cta.secondary`), full width in sheets |

---

## 5. Type

**Manrope only**, on every screen, sheet, page and error page. Numbers that change or line up use
tabular figures (`.tn`), so "4:22" doesn't jiggle into "4:21".

| Role | Size / weight | Example |
|---|---|---|
| Display | `clamp(34px, 9vw, 44px)` / 800, tight tracking | "Mumbai to Bengaluru", the big time |
| Title | 26px / 800 | Page and sheet titles |
| Headline | 19px / 800 | A card's one line ("Lands in 56 min") |
| Body | 15.5px / 600 | Sentences, rows |
| Callout | 13.5px / 600–700 | Secondary lines, tile labels, notes |
| Label | 12px / 700–800 | Chips; section labels in UPPERCASE with 0.14em tracking |
| Button | 17px / 700 | `.cta` text |

Rules:

- **Nothing under 12px.** That includes AM/PM, "+1" and map labels.
- Three weights carry the hierarchy: 600 to read, 700 to label, 800 for the one thing to see first.
  Don't add a fourth.
- Sentence case everywhere ("Your booking", not "Your Booking"). Section labels on the You screen
  are the one uppercase style.
- AM/PM sits smaller beside the time, and "+1" marks a later day. Both come from the shared
  `timeNode`, never typed by hand.

---

## 6. Colour

### The palette (nothing outside it)

| Name | Hex | Role |
|---|---|---|
| Mercury | `#eee8dc` | Paper: the page background |
| Card | `#fbfbf9` | Cards, sheets, text on dark fills |
| Ink | `#302e2d` | Text, the island, toasts |
| Lunar Green | `#3c4d3a` | The brand; primary buttons; on time; "yours" |
| Brown | `#675547` | Secondary text (`--muted`); flight passes |
| Sand | `#e3bd90` | The one accent: highlights, the selected tab, "Boarding" |
| Neutral | `#ded3b5` | Hairlines (`--hair`), quiet fills, info chips |
| Coffee | `#a57956` | Late (5–29 min) |
| Nutmeg | `#743b30` | Badly late (30 min and over), cancelled, delete |

Never mint, sky blue, violet, cobalt or navy, and never the cream-and-terracotta look.

### What colour means (one rule, `util.js delayTone`)

| State | Rule | Colour |
|---|---|---|
| On time | under 5 min either way | Lunar Green |
| Early | 5 min or more early | Lunar Green |
| Late | 5 to 29 min | Coffee |
| Badly late | 30 min or more | Nutmeg |
| Cancelled, diverted | — | Nutmeg |
| Not reported, scheduled, info | — | Neutral |
| Boarding, the thing to act on | — | Sand |

Colour never carries meaning alone: the words always say it too ("37m late").

Small text never uses Coffee itself: as text it's 3.7:1 on the card colour. Late text and the late
chip use the darker late ink (`--apricot-ink`, 7.5:1). Coffee stays for fills, dots and lines.

### Dark mode

The page becomes Ink (`#302e2d`) and cards become a raised grey (`#3b3b3b`). Text becomes Card
(`#fbfbf9`). Signals keep their meaning but are lifted with `color-mix()` from the palette, so they
read on dark. Never pick a new hue for dark.

---

### Surface budget (60–30–10)

About 60% of any screen is paper (Mercury) and 30% is cards (Card). At most 10% carries colour:
Lunar Green for the one main action and the selected filter, Sand for the one highlight, and the
status colours where something is late. If a screen feels busy, the 10% has spread. Take colour
off something.

## 7. Depth

Depth is barely there. A card is separated from the paper by a 1px hairline ring and, where it
lifts (the pass, the island, sheets), a soft shadow. Inside a card, separate with space or a
Neutral hairline, never with a second shadow.

---

## 8. Components

**Pass (Today).** A ticket for your next trip: from and to (code, city, time), the live chip, whose
trip it is, and a perforation with the footer (platform or gate, seat). Swipe the footer to flip
through the deck (a split-flap flip at the perforation). Times show "+1" on a later day; a moved
time shows "~" and the plan struck through beside it. The runner glides only while the trip is
live.

**Island.** One line, pinned, for today's trip anywhere in the app. It holds:
- a top line (number · stop);
- the one thing that matters now (a countdown, "Lands in", or a question);
- a chip;
- at most two details.

It leaves 30 minutes after arrival, and it's built from the same data and words as the trip's page.

**Chip** (24px, pill, 12px/700). Status only: never tappable, never a filter, no hover or press
state, so it can't look like a button.

**Pill.** Something to tap that's smaller than a main button: a filter ("Everyone · Mine · Asha"),
a time choice, "All my trips", "Add boarding pass", the zone chip beside a time. One component for
all of them (`theme.css`, "Pills"). Its geometry comes from its height and its label, never typed
in per pill:

| Part | Rule | Why |
|---|---|---|
| Shape | Full radius (999px): a true capsule | Half a capsule is a different shape; don't mix |
| Heights | 24 (beside a time), 36 (filters, small actions), 44 (the pass's actions, Jump) | Three sizes only |
| Text padding | `max(12px, 1.1em)` each side | The round ends take space a box's corners don't. Air grows with the label |
| Icon or face at an end | Padding `(height − icon) / 2` | The icon sits concentric with that end's half circle, so it never looks cramped or off centre |
| Icon to label | `0.6em` | Scales with the label |
| Vertical centre | The label is trimmed to its capitals (`text-box: trim-both cap alphabetic`) and centred | Capitals sit on the true centre. Measured before: up to 0.9px high |
| Hit area | 44px or more; a 24px pill grows its target invisibly | Thumbs |

The four variants, checked side by side before any change ships:
- text only ("Everyone");
- leading icon or face ("Add boarding pass", "Mine");
- trailing icon ("All my trips →");
- both ("🌐 IST ›").

An icon-only control is not a pill: it's the round 44px icon button.

States:
- Hover appears only where there's a mouse: a 7% tint of the text colour.
- Press is a 12% tint and a 0.97 scale (tint only for Jump, which slides in and out).
- Keyboard focus is a 2px ring, 2px out, following the capsule: Lunar Green on light, Sand on dark
  (3:1 or better; Sand on Mercury was 1.5:1).
- A selected filter is filled Lunar Green.
- Reduced motion drops the scale.

Restraint:
- Pills are for tapping. Status is a chip, numbers are a summary card, and a heading is a heading:
  never a pill above a title.
- At most one row of pills in a section. A pill never competes with the screen's main button: it's
  smaller, quieter, and never Lunar Green unless it's a selected filter.

**Summary card** (`stats-ui.js`). Numbers people read, never tap: a heading that names whose they
are, then tiles with the number as a headline and what it counts under it. It sits a section's
distance (24px) from the filters above, so a filter and a summary can never be confused.

**Tile** (`.kn-tile`, `.p-stat`). An icon (optional), the value (800), and a 13.5px label under it.
Two per row.

**Segmented control.** Two or three mutually exclusive views of the same list (Upcoming / Past /
All). Counts sit inside as small chips.

**Main button** (`.cta`, 52px, 16px radius, 17px/700). The primary one is Lunar Green on Card. The
secondary one is Card with a hairline. There's at most one primary per screen. Delete is a plain
red text button, last.

**Sheet.** It comes up from the bottom and has a grabber, a title and a body. It scrolls inside
itself, and the page behind stays still. It closes with a swipe down, Back or Escape. A sheet
opened from a sheet replaces it in history (Back goes to the page, not through every sheet).

**Toast.** Ink at 94%, one line, at the bottom above the tab bar. It reports what you just did.
Undo where it can be undone.

**Empty state.** An icon, one heading saying what's missing, one sentence on what will appear and
how, and the one action that fixes it.

**Loading.** A skeleton in the shape of what's coming, never a lone spinner on a blank page. The
first live load may play the train or plane loader. A refresh shows "Checking…" on its button and
keeps the old data on screen.

**Map** (`plan-map.js`). The vintage map: Mercury land, Neutral borders, the route in Lunar Green,
a scale bar and a compass. Inside a sheet it's still (no drag) so the sheet scrolls. On a journey
page it's draggable with a Fit button.

**Charts** (`charts.js`). Delay along the route, delay by day, the height through a flight. A thin
line on a soft area, a dot per point, and a finger reads any point. One chart for live and past.

**Timeline.** The stops of a train as a rail of dots: done stops filled, ahead stops hollow, your
stops marked. A long run folds the stops you don't need.

**Forms.** Labels above fields, a 16px floor for input text, an inline error under the field it's
about, in words that say how to fix it. The date picker is the same everywhere.

---

## 9. Motion

| Token | Value | Use |
|---|---|---|
| `--dur-press` | 120ms | A press (scale to 0.985) |
| `--dur-fast` | 180ms | A chip or a value changing |
| `--dur-base` | 280ms | A sheet, a fold, a tab |
| `--dur-slow` | 440ms | An entrance, the flip |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Things arriving |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Things moving across |
| `--spring` | `linear(...)` | Sheets and the pass: one small overshoot, then rest |

Rules:

- **Entrances play once.** Rows and tiles stagger in, about 45ms apart (search results stop
  adding delay after 8), on a screen's first paint. A refresh, a fold or a picked stop updates in place (`.settled`), with no replay.
- **Motion follows the finger.** A sheet tracks a swipe, and the pass flips as far as you drag it.
  When you let go, it finishes or springs back with the way your swipe was going.
- **Things that keep moving** (the pass runner, a live dot pulse) only move while something is
  actually live.
- **Reduced motion:** every duration becomes 0. Changes are instant and nothing loops.
- Never animate layout on every frame of a gesture when a transform will do.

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
- **Delete:** Undo in the toast, always. "Delete everything on this phone" is the only step that
  can't be undone, and it says so first.

---

## 12. Accessibility

- Hit areas are 44px or more. Visible focus follows the keyboard only (`:focus-visible`); a sheet
  title that takes focus for screen readers shows no ring.
- Every icon button has a label. Charts and maps carry a text summary (`aria-label`). Live changes
  are announced politely (`role="status"`).
- Contrast is 4.5:1 or more for text: Brown on Card and Ink on Mercury pass. Colour is never the
  only signal.
- Pinch zoom is off by the owner's choice. In return, no text is under 12px, inputs are 16px, and
  everything wraps instead of truncating.
- Reduced motion is honoured everywhere.

---

## 13. Platform looks

Track has one design and five finishes:
- `track` (its own);
- `ios`;
- `android`;
- `windows`;
- `macos`.

A finish may change:
- corner radius on page cards;
- where some controls sit (Android puts Add in a floating round button);
- the feel of its controls.

It never changes:
- the palette;
- the font;
- the type scale;
- the words;
- the order of things;
- what any colour means.

---

## 14. Before you ship a change

1. Is every number on screen from a source or the traveller? Remove anything guessed.
2. Does it read the shared copy (`live.js`) and say the same as every other screen?
3. Are all sizes from the tokens: 4px grid, 24/16 radius, 24/36/44/52 heights, 12/13.5/15.5 and up?
4. Palette only? Light and dark?
5. Does it work at 320px wide, offline, with a long station name and with no data?
6. Does an entrance replay on refresh? It shouldn't.
7. Does a section show when it's empty? It shouldn't.
8. Unit tests (`node --test tests/*.test.mjs`) and the browser suite (`tests/finder.e2e.mjs`) pass.

---

## 15. Where the code doesn't meet this guide yet

These are known gaps, to be closed as the code is touched. They're listed here so nobody copies them.

- `styles.css` still declares older type tokens (`--t-body: 17px`, `--t-callout: 15px`,
  `--t-foot: 13px`). `theme.css` folds them onto this scale with overrides. New code uses the
  scale in section 5 directly.
- About 200 `!important` rules in `theme.css` exist only to win over older rules in `styles.css`.
  Remove each pair together, rather than adding another.
- Some colours, such as dark mode's `#3b3b3b` cards, are mixes rather than palette hexes.
  They're derived from the palette and must stay that way.
- `js/main.js` (about 3,700 lines), `renderFlight` and `worker/worker.js` are large. New features
  go into their own modules, the way `live.js`, `trip-record.js`, `trip-story.js`, `stats-ui.js`
  and `plan-day.js` do.
