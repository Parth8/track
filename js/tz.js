// Time zones, done by the browser's own zone database (Intl), so daylight saving is right for
// the actual date of every time shown, every year, with nothing of ours to keep up to date.
//
//   zoneName(iso, tz)    "IST", "GST", "BST", or "GMT+5:30" when no short name is in use there
//   zoneChip(iso, tz, opts)   a small tappable label beside a time that opens the converter
//   openConverter({ iso, places })   the time in each place, your own, and any cities you add

/* ---------------- the converter ---------------- */

