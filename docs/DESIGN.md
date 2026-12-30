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

Everything sits on a **4px grid**, using a few fixed steps: 4, 8, 12, 16, 20, 24, 32, 40. Two half steps, 2px and
6px, are only for the inside of a small part (a number and its unit, a chip's icon). The same idea as
Material's 8dp layout grid with 4dp for small parts; tests/spacing.test.mjs holds the CSS to it.

| Token | Value | Use |
|---|---|---|
| side gutter | 20px | Page titles and content on phone widths |
| title to content | 20px | Under a screen's title |
| `--pad-card` | 16px | Inside every card and tile |
| `--gap-card` | 12px | Between cards in a group, between tiles |
| section gap | 24px | Between sections (a label and its content belong to the section below) |
| label to content | 12px | Under a section or sheet label |
| field group | 16px / 8px | Between two fields in a form, and from a field's label to its box |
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

Every value in the design is written once, in **`tokens.css`**: colours, lines, corners, shadows, text,
icons, heights and motion. The other stylesheets only use names from it. `tests/tokens.test.mjs` fails
on a raw colour, a hand-written border, corner, shadow, duration or icon size, and on a name that is
used but not defined, or defined but not used.

| Token | Value | Use |
|---|---|---|
| `--r-sheet` | 32px | Sheets and the opened island |
| `--r-card` | 24px | Every card on a page, the stats card, the map card |
| `--r-nest` | 16px | Tiles, rows, main buttons: a rounded thing on the page or in a sheet |
| capsule | 999px | Anything you tap that's smaller than a main button (pills), the island |
| `--r-tag` | 8px | A status (tag): "37m late", "On time"; and a part nested in a card |
| `--r-bar` | 2px | A bar in a chart |
| nested | outer − gap | Anything sitting in a rounded parent's corner (see below) |

**Shape says what it is.** A capsule can be tapped. A tag is a status and can't be. A card holds
things. Never draw a status as a capsule: beside "Everyone" it would look like a button.

**Nested corners are concentric:** `inner radius = outer radius − gap`, where the gap is the
distance from the parent's edge. Otherwise the two curves pinch at the corner. In the code it's
written with the tokens, so it stays right if a token changes:

| Outer | Gap | Inner |
|---|---|---|
| Card, 24 | 16 | 8: a trip card's date block, a search card's icon |
| Card, 24 | 8 to 12 | 16: a row or a list inside it |
| Capsule | any | Capsule: a segmented control and its raised part |

There are no other corners, except a full circle. Every card has
the same single edge, `--shadow` (see Lines), and 16px inside.

**One corner for each level:** every card on a page is 24, every card in a sheet is 16, and a well
inside a card is 8. Neighbours never differ, whatever kind of card they are. The date picker and the
From and To box keep 24 in a sheet too: they're the same part on both.

**One gap for each distance:** 12 between cards that belong together, 24 before a heading or a new
group. A heading sits 12 above its cards. Nothing else.

A circle (a face, a round icon button) is exempt. Anything layered behind a card (the delete
colour revealed by a swipe) takes the card's own radius.

| Token | Value | Use |
|---|---|---|
| `--h-chip` | 24px | Status chips ("37m late", "Boarding") |
| `--h-pill` | 36px | Filter pills, small actions in a row ("Paste", "Why?") |
| `--h-icon` | 44px | Round icon buttons (back, add, refresh); the minimum hit area for anything |
| `--h-cta` | 52px | Main buttons (`.cta` and `.cta.secondary`), full width in sheets |

### Lines

A line says one of four things. If it says none of them, use space instead.

| Line | Token | Means |
|---|---|---|
| Hairline, 1px | `--bd-read` (`--bd-on-ink` on a dark fill) | An edge or a divider: something to read |
| Control line, 1px | `--bd-touch` | Something to touch: a field, a pill, a secondary button. 3:1 against the card, the least that WCAG 1.4.11 asks of a control's edge |
| Focus line, 2px | `--bd-focus` | Where you are: the field you're typing in, the button the keyboard is on |
| Drawn line, 2px or 3px | `--bd-rail`, `--bd-route`, `--bd-stop`, `--bd-ring`, `--bd-mark` | A rail, a stretch ahead, a stop, a ring |
| Dashed | `--bd-empty`, `--bd-tear` | A gap to fill; a ticket's tear |

- **Solid divides. Dashed is not there yet:** a stretch not travelled, a train that doesn't run that day,
  a gap to fill. The one other dashed line is a ticket's tear.
- **A pill is a capsule with the control line; a tag has a small corner and a fill.** "Save" and "In 3 days" can sit side by side and
  nobody taps the wrong one. The selected pill in a set is filled, with no line.
- **Every field looks the same**, wherever it is: card colour, control line, 16px corner (a search box
  is a capsule). It's one rule at the end of `theme.css`, "What you touch". Never style a field in
  its own component.

`tests/tokens.test.mjs` holds the widths and shadows. The browser suites fail on a field without the
control line, and on a card or pill that has no line at all.

---

## 5. Type

Sizes are in rem and follow the text size set on the phone or in the browser, up to half as big again
on an iPhone (`js/theme.js`). Pinch zoom is off, so this is how anyone makes Track easier to read:
never size words in px, and look at a new screen at 150%. Words drawn inside a fixed shape (a stamp,
a tab, an airport code on the pass) use `clamp()` so they stop before they spill.

**Manrope only**, on every screen, sheet, page and error page. Numbers that change or line up use
tabular figures (`.tn`), so "4:22" doesn't jiggle into "4:21".

Eight sizes and three weights make eleven styles. The size decides the weight:

| Token | Size | Use | Weight, line height, tracking |
|---|---|---|---|
| `--t-hero` | 48px | Airport codes on a pass, the countdown | 800, 1.1, −0.03em |
| `--t-display` | 34–40px, by width | A screen's title, a big time in a card | 800, 1.1, −0.03em |
| `--t-sheet` | 24px | A sheet's title, a stat | 800, 1.1, −0.03em |
| `--t-title` | 20px | A card's title, a section's title | 800, 1.25, −0.02em |
| `--t-lead` | 17px | A tile's value, a time in a row, a field you type in | 700, 1.35, −0.01em |
| `--t-body` | 15.5px | Sentences, rows, buttons | 400 to read, 700 to act; 1.5 |
| `--t-foot` | 13.5px | Section labels, notes, pills | 400 to read, 700 to act; 1.35–1.5 |
| `--t-label` | 12px | Tags, tabs, captions; the capitals on a pass or a form field | 400 to read, 700 to act; 1.35, 0.08em in capitals |

Only a place's name on a card, and a result card's times, change size to fit (`.display`, `.tc-t`).
Line heights are 0, 1, 1.1, 1.25, 1.35 and 1.5. Tracking is −0.03, −0.02, −0.01, 0 and 0.08em. Nothing in
between: `tests/scale.test.mjs` fails on any other value, and the browser suites fail on a size drawn
in a weight that isn't its own.

Rules:

- **Nothing under 12px.** That includes AM/PM, "+1" and map labels.
- Three weights carry the hierarchy, and no others: 400 to read, 700 to label and act, 800 for
  headings and the one number to see first.
- Sentence case everywhere ("Your booking", not "Your Booking"). Section labels
  are 13.5px, 700, muted, sentence case, on every screen. Capitals are only for the field names on a
  pass and in a form ("SEAT", "FROM").
- AM/PM is half the size of its time, never under 12px, and "+1" marks a later day. Both come from the shared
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

### Making new colours

A tint, hover or dark-mode shade is made from the palette with `color-mix()` in a perceptual space
(`in oklab` or `in oklch`), not by lowering lightness or adding opacity. Equal steps then look equal
across hues. Older rules mix in sRGB; they're kept as they are rather than shifted all at once.

### Dark mode

The page becomes Ink (`#302e2d`) and cards become a raised grey (`#3b3b3b`). Text becomes Card
(`#fbfbf9`). Signals keep their meaning but are lifted with `color-mix()` from the palette, so they
read on dark. Never pick a new hue for dark.

Dark is reached two ways: chosen in You (`data-theme="dark"`), or the phone's own (`auto` and
`prefers-color-scheme: dark`). A rule for one is always written for the other too;
`dark.test.mjs` fails when a twin is missing.

---

### Screen sizes

`adaptive.css` holds all of it, loaded last. Layout reads the size of the screen, never the kind of
device. Nothing else in the code sets a layout width.

| Size | From | Layout | Tabs |
|---|---|---|---|
| Phone | under 680 wide | One column | Bar at the bottom |
| Medium | 680 | Two columns, 20px apart: unfolded phones, upright tablets | Bar at the bottom |
| Wide | 840 | Two columns, 24px apart, up to 1040px in all: tablets on their side | Rail, 80px |
| Short | under 480 high | One column, two from 800 wide: phones on their side | Rail, 64px, from 600 wide |

- A `.col` (or `.st-col` on a live page) holds what goes in one column, in reading order. On a phone it
  isn't there (`display: contents`), so the order is the same everywhere.
- A train's stops, and a journey's legs, sit beside where it is now. The journey's map stays in view.
- A sheet is at the bottom on a phone, and a 560px card in the middle from 680 wide.
- Folding, unfolding or turning keeps the page where it was: what was at the top of the screen stays there.

---

### Surface budget (60–30–10)

About 60% of any screen is paper (Mercury) and 30% is cards (Card). At most 10% carries colour:
Lunar Green for the one main action and the selected filter, Sand for the one highlight, and the
status colours where something is late. If a screen feels busy, the 10% has spread. Take colour
off something.

## 7. Depth

Depth is barely there, and there are only three levels:

| Level | Token | For |
|---|---|---|
| Inside | `--well` | The one quiet fill inside a card: a date block, an icon's box, a chart, a hint. Warm, from Neutral; never a grey mixed from ink |
| On the page | `--shadow` | A card: its hairline, no blur |
| Over the page | `--shadow-float` | What covers something else: a toast, a menu, a list of suggestions, the pass deck |

Three more names draw an edge without taking space: `--shadow-touch` and `--shadow-focus` (a control's
line and its focused state) and `--shadow-cut` / `--shadow-halo` (the gap round a face or a dot that
overlaps something).

Inside a card, separate with space or a hairline, never with a second shadow. Never write a shadow by
hand.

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

**Tag** (`.chip`, 24px, 6px radius, 12px/700). A status only: never tappable, never a filter, no
hover or press state. Its small radius keeps it from looking like a capsule you can tap. A
text-only tag is trimmed to its capitals and centred, like a pill's label. A number badge (the
Trips tab's count) stays round, by convention.

**Pill.** Something to tap that's smaller than a main button: a filter ("Everyone · Mine · Asha"),
a time choice, "All my trips", "Add boarding pass", the zone chip beside a time. One component for
all of them (`theme.css`, "Pills"), on the card colour with the control line. Its geometry comes from its height and its label, never typed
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

In code, a new pill gets one simple class added to the pill list in `theme.css` (for example
`.hint-pill`, `.leg-later`), inside `:is()`. Don't add a compound selector such as
`.omni-hint > span` there: `:is()` takes the specificity of its strongest entry, so one compound
entry silently lifts every pill above the size rules. `:where()` fails the other way, losing to
older `!important` rules. A pill that needs a bigger target grows it with `::before` (or `::after`
when `::before` is already drawn).

The grown target needs a positioned element to hang from. Give `position: relative` only to an
element that has no position of its own. One the page places absolutely (a map's route pill, a
corner's close or Paste button, MapLibre's credit) already holds its own `::before`, and making
it relative drops it into the flow: the map's pills landed on each other, and the bubble's close
sat on its title, until the "covers text" check below caught them.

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
secondary one is Card with the control line. There's at most one primary per screen. Delete is a plain
red text button, last.

A main button has its own side padding, whether it's full width or sized to its label: 24px at
the label's end, and 16px at an icon's end, so the icon is concentric with a round end
((52 − 20) / 2). A trailing icon is marked `.trail`. Never rely on the button being full width to
hide a missing padding: "New journey" once shipped with the browser's 6px.

**Segmented control** (Upcoming · Past · All, Light · Dark · Device). Equal columns, each segment
with 12px of air at each end. A longer label widens its own column, and never crowds its edges.

**Result card times.** Departure, a dashed line, then arrival, with the codes and the time it takes
on the row below ("NDLS · 17h 05m · HWH"). The duration is centred under the line, never inside
it: two times on an overnight train fill the row. The times scale with the card (30px down to
20px), so the widest pair always fits.

**Segmented control** (`.segmented`, and Train or Flight). One control, the same on every platform: a
capsule groove (`--track`) with the chosen part raised out of it (`--knob`). The groove and the raised
part are always a shade apart, in light and in dark.

**More** (`.more > summary`). Anything that opens in place ("How sure?") is an underlined line of text
with an arrow that turns. Never a box, never a second button style.

**Main buttons on a wide screen** stop at 420px and sit in the middle.

**Icons** (`icons.js`, and `icons-platform.js` for each platform's own set). Four sizes, `--ic-s` 12,
`--ic-m` 16, `--ic-l` 20, `--ic-xl` 24, and one line weight, 1.5px, whatever the size. One icon has one
meaning: a pin on a map is a place, a pushpin is "keep on top", an up arrow sends.

Icons on buttons follow one rule:
- **Every action shows what it does with one leading icon:** + Add, share, edit, refresh, calendar,
  copy, trash.
- **A forward step** ("Find my train", "Continue", "Check live status") shows a **trailing** arrow
  instead, because its job is to move you on.
- **A button that only dismisses** ("Cancel", "Not now") has **no icon**: it does nothing, so it
  shows nothing.
- Buttons built from a label (error screens) get their icon from `actionIcon()` in `icons.js`, so
  new ones follow the rule without anyone remembering it.

States:
- Default.
- Pressed: a tint and a small scale.
- Keyboard focus: a ring.
- Disabled: shown faded, never just greyed text, with the reason said nearby.
- Working: the words change ("Checking…") but the width doesn't. A button that changes its words
  keeps a minimum width that fits the longest of them, so nothing beside it jumps.

**Sheet.** It comes up from the bottom and has a grabber, a title and a body. It scrolls inside
itself, and the page behind stays still. It closes with a swipe down, Back or Escape. A sheet
opened from a sheet replaces it in history (Back goes to the page, not through every sheet).

**Toast.** Ink at 94%, one line, at the bottom above the tab bar. It reports what you just did.
Undo where it can be undone.

**Empty state.** An icon, one heading saying what's missing, one sentence on what will appear and
how, and the one action that fixes it. Never a button that is known to fail: if a source is closed,
show what is known as plain text and link to where the answer is. Nothing asks for anything (a chai,
an install) over a screen that says something went wrong.

**Postmarks** (`stampStrip` in `stats-ui.js`). Each place you've been is a round stamp on You, with its
code and the month you first went. Only from trips that really ended; none until there is one.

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
| `--dur-grow` | 900ms | A bar or a line drawing itself once |
| `--dur-pulse` | 2200ms | The live dot |
| `--stagger` | 40ms | One row to the next |
| `--ease-out` | `cubic-bezier(0.32, 0.72, 0, 1)` | Things arriving |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Things moving across |
| `--spring` | `linear(...)` | Sheets and the pass: one small overshoot, then rest |

Rules:

- **Entrances play once.** Rows and tiles stagger in, 40ms apart (search results stop
  adding delay after 8), on a screen's first paint. A refresh, a fold or a picked stop updates in place (`.settled`), with no replay.
- **Motion follows the finger.** A sheet tracks a swipe, and the pass flips as far as you drag it.
  When you let go, it finishes or springs back with the way your swipe was going.
- **Things that keep moving** (the pass runner, a live dot pulse) only move while something is
  actually live.
- **What every screen gets** (`js/motion.js`, nothing to ask for): the fill under a choice slides
  to the one you pick, a time or delay that changes rolls to its new value, and a card that
  scrolls up into view settles while its chart draws. Nothing is hidden while it waits.
- **Sheets leave the way they came**: down, in `--dur-base`.
- **The pass's sky** (`js/sky.js`) is the light and weather at the destination now, in palette
  colours only, behind the words. Slow scenes like it are named `drift…` and are the only rules
  that set their own time.
- **The year's film** (`js/film.js`): one line is never lifted between scenes; it bends from each shape
  into the next (1.15 s) while the new colour opens from its head. Each scene is a pure function of its
  own time, so the screen, the shared picture and the video are the same drawing. Under reduced motion
  each scene stands finished and waits for a tap.
- **Full-screen scenes** (`js/stage.js`: a replay, your year) keep their own palette colours in both
  themes, with a way to pause. A replay moves only through recorded times and places; with too
  few of them there is no button.
- **Numbers count up** only in the film of your year. A live screen never shows a
  number on its way to the real one.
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
- Contrast is 4.5:1 or more for text (WCAG 2). It's also checked with APCA, which accounts for
  size and polarity, because small light-on-dark text can pass WCAG and still read washed out:

  | Pair | APCA |
  |---|---|
  | Ink on Mercury | Lc 87 |
  | Brown on Card | Lc 82 |
  | Brown on Mercury | Lc 71 |
  | Late ink on Card | Lc 85 |
  | Card on Lunar Green (button) | Lc 93 |
  | Dark mode's secondary text (Neutral `#ded3b5`) on dark cards | Lc 72 (the old `#bcb3a6` was 54) |

  Small text aims for Lc 70 or more.
- Colour is never the only signal.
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
3. Can you tell what taps with the words covered? Lines and fills from section 4, no one-offs?
4. Are all sizes from the tokens: 4px grid, 24/16 radius, 24/36/44/52 heights, 12/13.5/15.5 and up?
5. Palette only? Light and dark?
6. Does it work at 320px wide, offline, with a long station name and with no data?
7. Does an entrance replay on refresh? It shouldn't.
8. Does a section show when it's empty? It shouldn't.
9. Is each fact and each way in on the screen once (section 2)?
10. Unit tests (`node --test tests/*.test.mjs`) and the browser suite (`tests/finder.e2e.mjs`) pass.
   `scale.test.mjs` holds every stylesheet to one scale of sizes, weights and corners.
   `lines.test.mjs` holds line widths and shadows. `cascade.test.mjs` fails when a selector sets a property that it sets again further on.
   The suite's "design rules hold on every screen and sheet" test opens every screen and sheet
   and fails on:
   - text under 12px;
   - a height off 24/36/44/52;
   - a target under 44px;
   - a main button without its icon (dismissals aside);
   - a capsule that isn't tappable (that's a tag);
   - corners that aren't concentric;
   - a label closer than 12px to its button's edge, or an icon off centre in its end (a grid cell,
     such as a calendar day, is held to centred and at least 4px instead);
   - a label that's cut off;
   - words under 4.5 to 1 against what's behind them (3 to 1 when large), where that's a plain colour;
   - a control that covers words in its own card, sheet or row, where it's the thing on top (a
     floating bar or toast, an open list over a form, and a layer hidden wholly behind a card by
     design aren't counted);
   - a control that pokes out of its own card.

   The rules don't run on a list of screens. They run in every state any test reaches: each time
   a test settles, waits for something, reads it or taps it, in all five looks, once animations
   end. They also run at 320px, and at a tablet's and a desktop's width (the footer's
   bubbles float only where there's a mouse, from 1200px). The last test fails on any break, and names the test
   and the component; `BREAKS=1` prints each one as it's found.

   `tests/devices.e2e.mjs` opens every screen on 13 sizes, from a 320px iPhone and a folded phone to
   a tablet on its side, with trips filled in, nearly empty, and with the longest names there are.
   It also folds, unfolds and turns the phone mid-task, and checks that nothing saved is lost.

   Four tests exist only to draw what no other test does:
   - the states nothing else opens: the footer bubbles, a photo, an error with its retry, the
     time sheet's city list, a journey's place suggestions, the iPhone install guide;
   - a flight before, during and after, with every section open: the plane flying in and its
     flight before, the gate times, recent days with a cancellation and a type change, a live
     position and flown track, the baggage belt, the plane page in the air, the weather tile;
   - trips with everything on them: two seats, what changed, a connection, someone else's trip,
     past trips Track followed, a flight's story with its plane's photo, the coach order, a
     failed refresh, "Still on board", a journey with a leg under way, overlapping legs, a
     rename and following you on the map, and the pass caught mid-flip;
   - the moments in between: lists, results, a plane and a journey still loading, a pass being
     read, the camera, installing from other iPhone browsers, a copy that failed, and the old
     address handing over to the new one.

   Every one of the app's component classes is drawn by a test and checked. A few class names
   in the code aren't components and are left out of the count: `flip.js` (no longer used), the
   old date readout (hidden on purpose), a box that only measures, wrappers that draw nothing of
   their own (`display: contents`), and a ring option nothing passes.

   The main screens run in the default look and on an iPhone, light and dark. `UA=<an iPhone's>`
   runs the whole suite in that look, and `SHARD=1/3` splits it across processes: run both looks
   before shipping. Never reuse a class name for a second component (`.jn-pass`, `.empty`): the
   later rules land on both.

   Two switches help you check by eye, because rules catch geometry, not everything that looks
   wrong:
   - `SHOTS=<folder>` saves a crop of every component the first time it's drawn. Look at all of
     them before you ship.
   - `COVER=<file>` lists every class drawn on screen. Compare it with the classes in `js/` and
     `index.html`: a component no test draws has never been checked. Give it a state in a test.

---

## 15. Where the code doesn't meet this guide yet

These are known gaps, to be closed as the code is touched. They're listed here so nobody copies them.

- The look is still spread over six stylesheets beside `tokens.css`, with about 270 `!important`s
  that win over a different selector in `styles.css`. When you touch a component, bring it together in
  one place and remove the pair.
- Some colours, such as dark mode's `#3b3b3b` cards, are mixes rather than palette hexes.
  They're derived from the palette, written in `tokens.css`, and must stay that way.
- The search form still fills a date readout that's hidden. It's left from the old date picker;
  remove it when that code is next touched.
- `js/main.js` (about 3,700 lines), `renderFlight` and `worker/worker.js` are large. New features
  go into their own modules, the way `live.js`, `trip-record.js`, `trip-story.js`, `stats-ui.js`
  and `plan-day.js` do.
