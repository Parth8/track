import { onboardCard } from "./onboard.js";
import { followedFor } from "./ride.js";
import { trainInsightCard } from "./insight-ui.js";
import { recentRunsCard } from "./know.js";
import { h, svg, clock, clockDay, dayLabel, dateKey, duration, ago, delayChip, isLateTone, fmtMin, pointAtKm, timeNode, dayShift, IST, LATE_FROM } from "./util.js";
import { runEnd, ASK_AFTER_MIN } from "./run-end.js";
import { tellCard } from "./tell.js";
import { icons, weatherLook } from "./icons.js";
import { projectRun, estText, nowDelay } from "./projection.js";
import { endBadge, tripFacts, signal } from "./marks.js";

const bestArr = (s) => s.actual.arr || s.expected.arr || s.sched.arr;
const bestDep = (s) => s.actual.dep || s.expected.dep || s.sched.dep;

/**
 * Build the train status screen.
 * ctx: { stop, foldOpen, onPickStop(code), onToggleFold(), laterOpen, onToggleLater() }
 * Stops after yours fold away behind a chevron when onToggleLater is given.
 * Returns { node, map: { el, opts } | null, currentRow, addWeather(w) }
 */
export function renderTrain(run, ctx) {
  // Stops ahead get times worked out from the latest actual delay, every time this draws.
  const j = projectRun(run);
  const halts = j.stops.filter((s) => s.halts);
  const origin = halts[0];
  const dest = halts.at(-1);
  const mine = halts.find((s) => s.code === ctx.stop) || dest;
  const phase = j.status.phase;
  const pos = j.position || {};
  const atStop = phase === "running" ? halts.find((s) => s.code === pos.stationCode && pos.state === "at") : null;
  const nextStop = halts.find((s) => !s.passed && s.km > pos.kmDone - 0.5);

  const node = h("div", { class: "status-body" });

  /* ---------------- hero: your stop ---------------- */
  const mineIsOrigin = mine === origin;
  const past = !!j.status.past;
  // How the trip ends for you: reported by the railway, told by you, or not reported at all
  const end = past ? { state: "open", over: false, ask: false, until: null } : runEnd(run, mine.code);
  const unreported = end.state === "unreported";
  const byYou = end.state === "you";
  // Not reported: its expected time stands still, rather than sliding on with the clock
  const mineTime = unreported ? end.expected : mineIsOrigin ? bestDep(mine) : bestArr(mine);
  const mineDelay = (mineIsOrigin ? mine.delay.dep : mine.delay.arr) ?? (mine.passed ? null : j.status.delayMin);
  const mineEst = !mine.passed && !unreported ? (mineIsOrigin ? mine.est?.dep : mine.est?.arr) : null; // a range, not a promise
  const until = mineTime ? Date.parse(mineTime) - Date.now() : null;
  // Boarding along the way (or at the start): until the train leaves there, that station's time
  // and platform are what you need, so they come first
  const boardStop = ctx.journey && !past && !unreported ? halts.find((s) => s.code === ctx.journey.from?.code) : null;
  const boarding = boardStop && boardStop !== mine && !boardStop.passed && !boardStop.actual?.dep ? boardStop : null;
  const boardTime = boarding ? bestDep(boarding) : null;
  const boardUntil = boardTime ? Date.parse(boardTime) - Date.now() : null;

  let whenText;
  if (past) whenText = "Timetable times";
  else if (unreported) whenText = "Not reported";
  else if (mine.passed) whenText = mineIsOrigin ? "Departed" : "Arrived";
  else if (until != null && until > 0) whenText = `${mineIsOrigin ? "Departs" : "Arrives"} in ${duration(until)}`;
  else whenText = "Due now";

  const chips = [];
  if (past) chips.push({ cls: "info", text: "No record for this day" });
  else if (unreported) chips.push({ cls: "info", text: "Arrival not reported" });
  else if (phase === "not_started" && !mine.passed) chips.push({ cls: "info", text: "Not started yet" });
  // While it runs, the delay shown everywhere is the one in the latest report, not a forecast.
  const runDelay = !mine.passed && !unreported ? nowDelay(j) : null;
  const rc = delayChip(runDelay);
  const nowWords = rc ? (rc.cls === "ok" ? "On time" : isLateTone(rc.cls) ? `${fmtMin(runDelay)} late` : `${fmtMin(runDelay)} early`) : null;
  // Before the run starts, a zero forecast is just the timetable: say "Not started", not "on time".
  // A delay the railway gives before then (a rescheduled run) still shows.
  const dc = delayChip(phase === "not_started" && !(Math.abs(mineDelay) >= LATE_FROM) ? null : mineDelay);
  if (unreported) {
    /* said above */
  } else if (mineEst?.due) chips.push({ cls: "late", text: "Due now · not reported yet" });
  else if (rc) chips.push({ cls: rc.cls, text: `Running ${nowWords.toLowerCase()} now` });
  else if (dc) {
    const how = dc.cls === "ok" ? "on time" : isLateTone(dc.cls) ? `${fmtMin(mineDelay)} late` : `${fmtMin(mineDelay)} early`;
    chips.push({ cls: dc.cls, text: mine.passed ? `${mineIsOrigin ? "Left" : "Arrived"} ${how}` : `Expected ${how}` });
  }
  if (byYou) chips.push({ cls: "info", text: "You told Track" }); // whoever answers on this phone is you

  const lastPassedIdx = halts.reduce((acc, s, i) => (s.passed ? i : acc), -1);
  // Never behind a station it's already been reported at (a station report can be newer than the position)
  const passedKm = lastPassedIdx >= 0 && phase === "running" && Number.isFinite(halts[lastPassedIdx].km) ? halts[lastPassedIdx].km - (origin.km || 0) : 0;
  const kmDone = Math.round(Math.max(0, Math.min(Math.max(pos.kmDone || 0, passedKm), pos.kmTotal || dest.km)));
  const kmTotal = pos.kmTotal || dest.km || 1;

  const boardRow = boarding
    ? h(
        "div",
        { class: "board-row", role: "group", "aria-label": `${who(ctx) ? `${who(ctx)} boards` : "You board"} at ${boarding.name}${boardTime ? `, ${clock(boardTime)}` : ""}${boarding.platform ? `, platform ${boarding.platform}` : ""}` },
        h("span", { class: "board-k", "aria-hidden": "true" }, who(ctx) ? `${who(ctx)} boards at` : "You board at"),
        h("b", { class: "board-name", "aria-hidden": "true", text: boarding.name }),
        h(
          "span",
          { class: "board-when", "aria-hidden": "true" },
          boardTime ? h("span", { class: "board-time" }, approx(boarding, "dep") ? h("span", { class: "t-approx", text: "~" }) : null, timeNode(boardTime)) : null,
          boarding.platform ? h("span", { class: "board-pf", text: `${boarding.platformUsual ? "PF usually" : "PF"} ${boarding.platform}` }) : null,
          h("span", { class: "board-in", text: boardUntil > 0 ? `Leaves in ${duration(boardUntil)}` : "Due to leave" })
        )
      )
    : null;

  const hero = h(
    "section",
    { class: "card hero-card", "aria-labelledby": "hero-place" },
    boardRow,
    h(
      "div",
      { class: "hero-row" },
      h("span", { class: "eyebrow-pin" }, svg(icons.pin), who(ctx) ? `${who(ctx)}'s ${mineIsOrigin ? "start" : "stop"}` : mineIsOrigin ? "Your start" : "Your stop"),
      // Picked a different stop from the ticket's: say so, with a way back.
      ctx.ticketStop && ctx.ticketStop.code !== mine.code && ctx.onResetStop
        ? h("button", { type: "button", class: "pill-btn hero-ticket", "aria-label": `Use your ticket's stop, ${ctx.ticketStop.name}`, on: { click: () => ctx.onResetStop() } }, `Ticket: ${ctx.ticketStop.code} · Use it`)
        : null,
      ctx.onChangeStop ? h("button", { class: "pill-btn", type: "button", text: "Change", "aria-label": "Change your stop", on: { click: () => ctx.onChangeStop() } }) : null
    ),
    h("h2", { class: "hero-place display", id: "hero-place", text: mine.name }),
    h(
      "div",
      { class: "hero-time-row" },
      // Not reported: the expected time is history, not the news, so it steps back
      h("p", { class: `hero-time${unreported ? " is-stale" : ""}`, "data-k": "hero-time" }, unreported ? h("small", { class: "hero-time-k", text: "Expected " }) : null, mineTime && (mineEst?.hi >= 3 || unreported) ? h("span", { class: "t-approx", "aria-label": "around", text: "~" }) : null, mineTime ? timeNode(mineTime) : "--:--"),
      h(
        "div",
        { class: "hero-when" },
        // The platform: the one thing you hunt for on the day, always in the same place
        !mine.passed && !past ? signal(mine.platformUsual ? "PF usually" : "PF", mine.platform, null, { dim: !!mine.platformUsual }) : null,
        h("span", { text: dayLabel(mineTime) }),
        h("strong", { class: "tn", "data-k": "hero-when", text: whenText })
      )
    ),
    h("div", { class: "hero-chips" }, chips.map((c) => h("span", { class: `chip ${c.cls}`, text: c.text }))),
    // Your ride: from where you board (a saved trip), else from where the train starts
    !mineIsOrigin && (boardStop || origin) !== mine
      ? (() => {
          const from = boardStop || origin;
          return tripFacts({
            lead: `From ${from.name}`,
            ms: mineTime && bestDep(from) ? Date.parse(mineTime) - Date.parse(bestDep(from)) : null,
            km: Number.isFinite(mine.km) && Number.isFinite(from.km) ? mine.km - from.km : null,
            overnight: !!(mineTime && bestDep(from) && dateKey(mineTime) !== dateKey(bestDep(from))),
          });
        })()
      : null,
    h(
      "p",
      { class: "stop-hint" },
      svg(icons.tap),
      mine === dest ? "Getting off earlier? Tap your station in the list below." : "Not your stop? Tap any station in the list below."
    ),
    h(
      "div",
      { class: "ribbon", role: "img", "aria-label": `${kmDone} of ${kmTotal} km covered` },
      h("div", { class: "ribbon-track" }),
      h("div", { class: "ribbon-fill" }),
      h(
        "div",
        { class: "ribbon-dots by-km" },
        // Each station sits at its own distance along the line, the same scale as the fill and the
        // train, so the train is always between the two stations it's really between. The train
        // marks where it is now; no second "current" dot.
        halts.map((s) =>
          h("i", {
            class: s === mine ? "m" : s.passed ? "p" : "",
            vars: { "--x": `${Math.min(100, Math.max(0, (((Number.isFinite(s.km) ? s.km : 0) - (origin.km || 0)) / (kmTotal || 1)) * 100))}%` },
          })
        )
      ),
      // The train itself, riding the line to where it is now
      phase === "running" ? h("span", { class: "ribbon-train", "aria-hidden": "true", vars: { "--p": String(Math.min(1, Math.max(0, kmDone / (kmTotal || 1)))) } }, svg(icons.trainFront)) : null
    ),
    h(
      "div",
      { class: "ribbon-legend tn" },
      h("span", { text: origin.code }),
      h("strong", { "data-k": "km", text: `${kmDone} of ${kmTotal} km` }),
      h("span", { text: dest.code })
    )
  );
  hero.querySelector(".ribbon-fill").style.width = `${(kmDone / kmTotal) * 100}%`;
  // Not reported at your stop: ask the traveller how it ended, first thing (a saved trip only: it's theirs)
  if (unreported && ctx.journey && ctx.onTold) node.append(tellCard({ run, stop: run.stops.find((x) => x.code === mine.code) || mine, journey: ctx.journey, end, onSaved: ctx.onTold }));
  node.append(hero);

  /* ---------------- now ---------------- */
  const now = h("section", { class: "now-card", "aria-live": "polite" });
  const lead = (t) => h("p", { class: "now-lead", text: t });
  const text = (...parts) => h("p", { class: "now-text" }, parts);
  const b = (t) => h("b", { class: "tn", text: t });

  if (unreported) {
    const seen = end.lastSeen || {};
    const where = seen.kmLeft ? [b(`${seen.kmLeft} km`), " before ", b(mine.name)] : seen.place ? ["near ", b(seen.place)] : ["on the way to ", b(mine.name)];
    now.append(
      lead("Last reported"),
      text(...where, seen.at ? [", at ", b(clockDay(seen.at)), "."] : ".", " It was expected at ", b(clockDay(end.expected)), ". The railway hasn't reported it since.")
    );
  } else if (byYou && phase !== "arrived") {
    now.append(lead("Trip complete"), text(who(ctx) ? `${who(ctx)} got in at ` : "You got in at ", b(mine.name), " at ", b(clockDay(end.at)), `. The train carries on to ${dest.name}.`));
  } else if (j.status.past) {
    now.append(lead("A past day"), text("Live records go back 3 days. These are the timetable's times: left ", b(origin.name), " at ", b(clock(bestDep(origin))), "."));
  } else if (phase === "not_started") {
    now.append(lead("Not started yet"), text("Leaves ", b(origin.name), " at ", b(clock(bestDep(origin))), "."));
    // The railway's own notice for this run (rescheduled, cancelled, diverted), word for word
    const notice = String(j.status?.message || "").trim();
    if (notice) now.append(text("The railway says: ", b(notice.slice(0, 280))));
  } else if (phase === "arrived") {
    now.append(lead("Journey complete"), text("Reached ", b(dest.name), " at ", b(clockDay(bestArr(dest))), byYou ? `, as ${who(ctx) ? `${who(ctx)} told` : "you told"} Track.` : "."));
  } else if (atStop && !atStop.actual.dep) {
    now.append(
      lead("Now"),
      text("Halting at ", b(atStop.name), atStop.platform ? `, platform ${atStop.platform}` : "", ". Leaves around ", b(clock(bestDep(atStop))), ".")
    );
  } else {
    const where = pos.stationName ? ["Passed ", b(pos.stationName), pos.kmPast ? `, ${pos.kmPast} km beyond` : "", ". "] : ["On the move. "];
    const next = !nextStop
      ? []
      : nextStop.est?.arr?.due
        ? ["Next stop ", b(nextStop.name), ", due now but not reported there yet."]
        : ["Next stop ", b(nextStop.name), approx(nextStop, "arr") ? " around " : " at ", b(clock(bestArr(nextStop))), "."];
    now.append(lead("Now"), text(...where, ...next));
  }
  const staleMin = j.status.lastUpdated ? (Date.now() - Date.parse(j.status.lastUpdated)) / 60000 : 0;
  const stale = phase === "running" && staleMin > 10 && !unreported && !byYou;
  if (j.status.lastUpdated && phase !== "not_started") {
    const checked = j.status.checkedAt ? `, checked ${ago(j.status.checkedAt)}` : "";
    now.append(
      h("p", { class: `now-fresh${stale || unreported ? " stale" : ""}` }, h("i"), j.status.byRider ? `From a phone on board, ${ago(j.status.lastUpdated)}` : j.status.byPhone ? "From this phone's location" : j.status.toldByYou ? `From what ${who(ctx) ? `${who(ctx)}` : "you"} told Track${checked}` : `Railway report ${ago(j.status.lastUpdated)}${checked}`)
    );
  }
  if (byYou && ctx.onUntell) now.append(h("button", { type: "button", class: "now-undo", on: { click: ctx.onUntell } }, svg(icons.edit), "Change what you told Track"));
  const followed = phase !== "arrived" && !past ? followedFor(run.number, run.date) : null;
  if (followed && !followed.seen?.length && !followed.arr) now.append(h("p", { class: "now-fresh" }, h("i"), "Someone on board is sharing with you. Their times show here once their phone sends one"));
  node.append(now);
  // Your own trip, from half an hour before it leaves until you get in: follow it from this phone
  const leaves = Date.parse(ctx.journey?.dep || "");
  if (ctx.onboard && ctx.journey && !ctx.journey.for && !past && !end.over && !mine.passed && !mine.actual?.arr && phase !== "arrived" && phase !== "cancelled" && Date.now() > leaves - 30 * 60000) {
    const card = onboardCard(ctx.journey);
    if (card) node.append(card);
  }
  if (stale || j.status.servedStale) {
    node.append(
      h(
        "div",
        { class: `banner ${staleMin > 20 || j.status.servedStale ? "warn" : "info"}`, role: "note" },
        svg(icons.info),
        h(
          "span",
          {},
          h("strong", { text: j.status.servedStale ? `Couldn't reach the live source. ` : `Last report ${fmtMin(staleMin)} ago. ` }),
          j.status.servedStale
            ? `Showing the update from ${j.status.lastUpdated ? clock(j.status.lastUpdated) : "earlier"}. The train has moved on since; times ahead are rough until the next report.`
            : "Nobody has reported this train since, so it may already be further along. Times ahead are rough until the next report."
        )
      )
    );
  }

  /* ---------------- how today's run is going, and the days before ---------------- */
  if (phase === "running" && !unreported && !mine.passed) {
    // The newest report is the live position's, when it's further along than the last halt
    const live = phase === "running" ? { km: pos.kmDone, delay: j.status.delayMin, place: pos.stationName || null } : null;
    const card = trainInsightCard(j.stops, mine.code, live);
    if (card) node.append(card);
  }
  if (run.number && run.date) node.append(recentRunsCard({ no: run.number, date: run.date, stopCode: mine.code, stopName: mine.name }));

  /* ---------------- map ---------------- */
  let map = null;
  const geo = j.stops.filter((s) => s.lat != null && s.lon != null).sort((a, c) => a.km - c.km);
  if (geo.length >= 2) {
    const point = pointAtKm(geo, kmDone);
    const line = geo.map((s) => [s.lon, s.lat]);
    const done = [...geo.filter((s) => s.km <= kmDone).map((s) => [s.lon, s.lat]), point];
    const ahead = [point, ...geo.filter((s) => s.km > kmDone).map((s) => [s.lon, s.lat])];
    const el = h("div", { class: "map-box", role: "img", "aria-label": `Map of the route with the train near ${pos.stationName || origin.name}` });
    node.append(
      h(
        "section",
        { class: "card map-card" },
        h("span", { class: "map-badge estimated" }, h("i"), "From last report"),
        el,
        h("p", { class: "map-note", text: "Position is placed on the line from the last reported station." })
      )
    );
    map = { el, opts: { mode: "train", line, done: done.length > 1 ? done : [line[0], line[0]], ahead, position: point } };
  }

  /* ---------------- timeline ---------------- */
  node.append(h("h2", { class: "section-title display", id: "timeline", text: "Stops" }));
  const tl = h("section", { class: "card timeline", id: "timeline-card", "aria-label": "Stops on this journey" });
  tl.append(
    h("p", { class: "tl-hint" }, svg(icons.tap), "Tap a station to make it your stop"),
    h("div", { class: "tl-head", "aria-hidden": "true" }, h("span", { text: "Station" }), h("span", { text: "Arr" }), h("span", { text: "Dep" }))
  );

  const hiddenIdx = new Set();
  if (!ctx.foldOpen && phase !== "not_started") {
    for (let i = 1; i < lastPassedIdx; i++) hiddenIdx.add(i);
    if (hiddenIdx.size < 2) hiddenIdx.clear();
  }

  // The stops after yours fold away: what's left of the run once you're off it.
  const mineIdx = halts.indexOf(mine);
  const later = ctx.onToggleLater && mineIdx >= 0 ? halts.length - 1 - mineIdx : 0;
  const laterFolded = later > 0 && !ctx.laterOpen;
  const laterFold = (open) =>
    h(
      "div",
      { class: `tl-fold later${open ? " open" : ""}` },
      rail(dest.passed ? "done" : "ahead", "none"),
      h(
        "button",
        { type: "button", "aria-expanded": String(open), on: { click: ctx.onToggleLater } },
        h("span", { class: "tl-fold-text" }, h("strong", { text: open ? `Hide the ${later} stop${later > 1 ? "s" : ""} after yours` : `${later} later stop${later > 1 ? "s" : ""}` }), open ? null : h("span", { text: `Ends at ${dest.name}, ${approx(dest, "arr")}${clock(bestArr(dest))}` })),
        h("i", { class: "tl-chev", "aria-hidden": "true" })
      )
    );

  let rowI = 0;
  let prevDay = j.date;
  let currentRow = null;
  const between = phase === "running" && !atStop;

  halts.forEach((s, i) => {
    const next = halts[i + 1];
    if (laterFolded && i > mineIdx) {
      if (i === mineIdx + 1) tl.append(laterFold(false));
      return;
    }
    if (hiddenIdx.has(i)) {
      if (i === 1) {
        const worst = [...hiddenIdx].map((k) => halts[k]).reduce((acc, x) => ((x.delay.arr ?? -99) > (acc?.delay.arr ?? -99) ? x : acc), null);
        tl.append(
          h(
            "div",
            { class: "tl-fold" },
            rail("done", "done"),
            h(
              "button",
              { type: "button", "aria-expanded": "false", on: { click: ctx.onToggleFold } },
              h("span", { class: "tl-fold-text" }, h("strong", { text: `${hiddenIdx.size} earlier stops` }), worst && worst.delay.arr >= 10 ? h("span", { text: `Peak delay ${fmtMin(worst.delay.arr)} at ${worst.name}` }) : null),
              h("i", { class: "tl-chev", "aria-hidden": "true" })
            )
          )
        );
      }
      return;
    }

    const dayOf = dateKey(s.sched.arr || s.sched.dep);
    if (dayOf && dayOf !== prevDay) {
      tl.append(h("div", { class: "tl-day" }, rail(s.passed ? "done" : "ahead", s.passed ? "done" : "ahead"), h("span", { class: "chip info", text: dayLabel(s.sched.arr || s.sched.dep) })));
      prevDay = dayOf;
    }

    const isCurrent = phase === "running" && atStop === s;
    const isMine = s === mine;
    const up = i === 0 ? "none" : s.passed ? "done" : "ahead";
    const down = !next ? "none" : s.passed && (next.passed || (phase === "running" && !isCurrent)) ? "done" : "ahead";

    let chip = null;
    if (isMine) chip = { cls: "accent", text: "Your stop" };
    else if (isCurrent) chip = { cls: "ok", text: "Halting now" };
    else if (s === nextStop && phase === "running") chip = { cls: "info", text: "Next stop" };
    else if (s.passed) {
      const d = delayChip(i === 0 ? s.delay.dep : s.delay.arr);
      if (d && d.cls !== "ok") chip = d;
    }

    const meta = [`${s.km} km`];
    if (s.platform) meta.push(`PF ${s.platform}`);
    if (s.haltMin >= 2 && i > 0 && next) meta.push(`${s.haltMin} min halt`);
    if (i === 0) meta.push("Start");
    if (!next) meta.push("End");

    const row = h(
      "button",
      {
        type: "button",
        class: ["tl-row", s.passed ? "passed" : "", isCurrent ? "current" : "", isMine ? "mine" : ""].join(" "),
        vars: { "--i": String(rowI++) },
        "aria-pressed": isMine ? "true" : "false",
        "aria-label": `${s.name}. ${isMine ? "Your stop." : "Set as your stop."}`,
        on: { click: () => ctx.onPickStop(s.code) },
      },
      rail(up, down),
      h(
        "div",
        { class: "tl-info" },
        h("p", { class: "tl-name" }, i === 0 ? endBadge("leave") : isMine ? endBadge("arrive") : null, `${s.name} `, h("span", { class: "tl-code", text: s.code })),
        h("p", { class: "tl-meta tn", text: meta.join(", ") }),
        chip ? h("span", { class: `chip ${chip.cls}`, text: chip.text }) : null
      ),
      // "+1" counts from the row's own day: the day marker above already says which day that is
      timeCell(s, "arr", i === 0, dayOf || j.date),
      timeCell(s, "dep", !next, dayOf || j.date)
    );
    tl.append(row);
    if (isCurrent) currentRow = row;

    if (between && i === lastPassedIdx && next) {
      const here = h(
        "div",
        { class: "tl-here", "data-k": "here" },
        rail("done", "ahead", true),
        h("span", { text: pos.stationName ? `Passed ${pos.stationName}${pos.kmPast ? `, ${pos.kmPast} km on` : ""}` : "On the move" })
      );
      tl.append(here);
      currentRow = here;
    }
    if (later > 0 && !laterFolded && i === halts.length - 1) tl.append(laterFold(true));
  });
  node.append(tl);

  /* ---------------- good to know ---------------- */
  const gtk = h("section", { class: "gtk", "aria-labelledby": "gtk-title" });
  const gtkTitle = h("h2", { class: "section-title display", id: "gtk-title", text: "Good to know" });
  const items = [];

  const mineArr = bestArr(mine);
  // Only halts you're still aboard for: before your stop, not after it.
  const upcoming = halts.filter((s, i) => !s.passed && s !== dest && s !== origin && i < halts.indexOf(mine) && s.haltMin >= 10);
  if (upcoming.length) {
    const s = upcoming[0];
    items.push(gtkItem(icons.cup, "warm", `${s.haltMin} min halt at ${s.name}`, `Due ${approx(s, "arr")}${clock(bestArr(s))}, by the timetable's halt. A late train can halt for less.`));
  }
  if (!mine.passed && mineArr && dateKey(mineArr) !== j.date) {
    items.push(gtkItem(icons.moonTrain, "", "Overnight journey", `${mine.name} is on ${dayLabel(mineArr)}.`));
  }
  // RailYatri's rating, from its own record of many runs: said as theirs, not as Track's recent runs
  if (mine.onTimeRating != null && mine.onTimeRating >= 8) items.push(gtkItem(icons.clock, "cool", `Rated punctual at ${mine.name}`, `RailYatri rates its arrival here ${mine.onTimeRating} out of 10 for being on time.`));
  if (mine.onTimeRating != null && mine.onTimeRating <= 3) items.push(gtkItem(icons.clock, "warm", `Rated often late at ${mine.name}`, `RailYatri rates its arrival here ${mine.onTimeRating} out of 10 for being on time.`));
  if ((j.extras?.fogRisk || 0) > 0.3) items.push(gtkItem(icons.fog, "", "Fog season on this route", "This route is marked as fog-prone in winter."));
  if (j.coaches?.length) {
    const entry = j.coaches.find((c) => c.code === mine.code) || j.coaches[0];
    const stationName = halts.find((s) => s.code === entry.code)?.name || entry.code;
    const card = gtkItem(icons.coach, "cool", `Coach order at ${stationName}`, "As published by Indian Railways. Can change on the day.");
    card.append(h("div", { class: "coach-strip", role: "list" }, entry.list.map((c) => h("i", { role: "listitem", text: c.id }))));
    card.classList.add("coach-card");
    items.push(card);
  }

  function paintGtk(extra = []) {
    const all = [...extra, ...items];
    gtk.replaceChildren(...all);
    gtkTitle.hidden = all.length === 0;
  }
  paintGtk();
  node.append(gtkTitle, gtk);

  function addWeather(w) {
    if (!w || !w.hourly) return;
    const extra = [];
    const target = mine.passed ? null : mineArr;
    const atLocal = (localStr) => Date.parse(`${localStr}:00Z`) - (w.offsetSec || 0) * 1000;
    let temp = w.current.temp;
    let code = w.current.code;
    let isDay = w.current.isDay;
    let when = "right now";
    if (target) {
      const t = Date.parse(target);
      let best = -1;
      let bestGap = Infinity;
      w.hourly.time.forEach((ts, k) => {
        const gap = Math.abs(atLocal(ts) - t);
        if (gap < bestGap) {
          bestGap = gap;
          best = k;
        }
      });
      if (best >= 0 && bestGap < 90 * 60000) {
        temp = w.hourly.temp[best];
        code = w.hourly.code[best];
        when = `around ${clock(target)}`;
        const d = w.daily.date.indexOf(dateKey(target));
        if (d >= 0) {
          const rise = atLocal(w.daily.sunrise[d]);
          const set = atLocal(w.daily.sunset[d]);
          isDay = t > rise && t < set;
          if (t < rise) extra.push(gtkItem(icons.sunset, "warm", "Reaching before sunrise", `Sunrise in ${mine.name} is at ${clock(new Date(rise).toISOString())}. Plan your pickup.`));
          else if (t > set) extra.push(gtkItem(icons.sunset, "warm", "Reaching after dark", `Sunset in ${mine.name} is at ${clock(new Date(set).toISOString())}.`));
        }
      }
    }
    if (temp != null) {
      const look = weatherLook(code, isDay);
      extra.unshift(gtkItem(look.icon, "", `Weather at ${mine.name}`, `${Math.round(temp)}°C and ${look.label} ${when}`));
    }
    paintGtk(extra);
  }

  const lastChip = chips.at(-1) || null;
  const share = {
    mode: "train",
    kicker: `Train ${j.number}`,
    subtitle: j.name,
    eyebrow: mineIsOrigin ? "Starting from" : mine.passed ? "Arrived at" : "Arriving at",
    place: mine.name,
    time: clock(mineTime),
    whenTop: dayLabel(mineTime),
    whenBottom: whenText,
    chip: lastChip,
    progress: {
      fraction: kmDone / kmTotal,
      left: origin.code,
      right: dest.code,
      middle: `${kmDone} of ${kmTotal} km`,
      dots: halts.map((s, i) => (s === mine ? "m" : i === lastPassedIdx && phase === "running" ? "c" : s.passed ? "p" : "")),
    },
    // The pass in the picture: from the start to your stop
    fromCode: origin.code,
    fromName: origin.name,
    fromTime: clock(bestDep(origin)),
    toCode: mine.code,
    toName: mine.name,
    toTime: clock(mineTime),
    fraction: phase === "arrived" || mine.passed ? 1 : phase === "running" && Number.isFinite(mine.km) && mine.km > 0 ? Math.min(1, kmDone / mine.km) : 0,
    status: j.status.past ? { cls: "info", text: "Timetable" } : phase === "arrived" ? { cls: "ok", text: "Arrived" } : lastChip ? { cls: lastChip.cls, text: lastChip.text } : { cls: "info", text: whenText },
    fields: [{ label: mine.platformUsual ? "Usual platform" : "Platform", value: !j.status.past ? mine.platform : null }],
    day: dayLabel(bestDep(origin)),
    nowLead: now.querySelector(".now-lead")?.textContent,
    now: now.querySelector(".now-text")?.textContent,
    updated: `Updated ${clock(new Date().toISOString())} IST`,
    text: mine.passed
      ? `🚆 Train ${j.number} made it to ${mine.name} at ${clock(mineTime)}${lastChip && lastChip.cls !== "info" ? `, ${lastChip.text.toLowerCase()}` : ""}. Here's the run:`
      : phase === "running"
        ? `🚆 Train ${j.number} is on its way to ${mine.name}, due around ${clock(mineTime)}${lastChip && lastChip.cls !== "info" ? ` (${lastChip.text.toLowerCase()})` : ""}. Follow it live:`
        : `🚆 Train ${j.number}, ${j.name}: due at ${mine.name} around ${clock(mineTime)} ${dayLabel(mineTime).toLowerCase() === "today" ? "today" : `on ${dayLabel(mineTime)}`}. Follow it live:`,
  };

  // The island: your stop and its time, how it's running, and what's next while it moves.
  const islandDetail = [];
  if (phase === "running" && atStop && atStop !== mine) islandDetail.push(`Halting at ${atStop.name}${atStop.platform ? `, PF ${atStop.platform}` : ""}`);
  else if (phase === "running" && nextStop && nextStop !== mine) islandDetail.push(`Next: ${nextStop.name}, ${nextStop.est?.arr?.due ? "due now" : `${approx(nextStop, "arr")}${clock(bestArr(nextStop))}`}`);
  const pfStop = boarding || mine;
  if (!pfStop.passed && pfStop.platform) islandDetail.push(pfStop.platformUsual ? `Usually PF ${pfStop.platform} at ${pfStop.name}` : `PF ${pfStop.platform} at ${pfStop.name}`);
  const islandChip =
    mineEst?.due
      ? { cls: "late", text: "Due now" }
      : rc
      ? { cls: rc.cls, text: nowWords }
      : dc
        ? { cls: dc.cls, text: dc.cls === "ok" ? "On time" : dc.text }
        : phase === "not_started"
          ? { cls: "info", text: "Not started yet" }
          : null;
  const island = unreported
    ? {
        // Nothing to count down to: ask instead
        mode: "train",
        top: `${j.number} · ${mine.name}`,
        // The stop is named on the line above: the question asks about it, as Today's card does
        main: [{ text: ctx.journey?.for ? `Did ${ctx.journey.for} reach it?` : "Did you reach it?" }],
        chip: { cls: "accent", text: "Tell Track" },
        detail: [end.lastSeen?.at ? `Last report ${clockDay(end.lastSeen.at)}${end.lastSeen.kmLeft ? `, ${end.lastSeen.kmLeft} km out` : ""}` : "Not reported since"],
        progress: kmDone / kmTotal,
        live: false,
        ask: true,
        spoken: `Train ${j.number}: its arrival at ${mine.name} wasn't reported. Open it to tell Track how it went.`,
        updatedAt: j.status.checkedAt || new Date().toISOString(),
      }
    : {
        mode: "train",
        // Not on board yet: the island counts down to boarding, at the station you board at
        top: `${who(ctx) ? `${who(ctx)} · ` : ""}${boarding ? `${j.number} · board at ${boarding.name}` : `${j.number} · ${mine.name}`}`,
        // "~" on an expected time, as on the trip page and the pass
        main: boarding
          ? [boardTime ? { time: boardTime, tz: IST, approx: !!approx(boarding, "dep") } : { text: "--:--" }, { soft: ` · ${boardUntil > 0 ? `Leaves in ${duration(boardUntil)}` : "Due to leave"}` }]
          : [mineTime ? { time: mineTime, tz: IST, approx: !!(mineEst?.hi >= 3) } : { text: "--:--" }, { soft: ` · ${whenText}` }],
        chip: phase === "arrived" || mine.passed ? { cls: "ok", text: "Arrived" } : islandChip,
        detail: islandDetail,
        progress: phase === "not_started" ? null : mine.passed ? 1 : kmDone / kmTotal,
        live: phase === "running" && !mine.passed,
        spoken: boarding
          ? `Train ${j.number}. Board at ${boarding.name}, ${clock(boardTime)}, ${boardUntil > 0 ? `leaves in ${duration(boardUntil)}` : "due to leave"}.${islandChip ? ` ${islandChip.text}.` : ""} ${islandDetail.join(". ")}`
          : `Train ${j.number}. ${mine.name} at ${clock(mineTime)}, ${whenText}.${islandChip ? ` ${islandChip.text}.` : ""} ${islandDetail.join(". ")}`,
        updatedAt: j.status.checkedAt || new Date().toISOString(),
      };
  // When this trip is over for you, and anything showing it (the island) should let it go
  island.until = past ? new Date().toISOString() : end.until;

  return { node, map, currentRow, share, island, anchor: hero, weather: mine.lat != null ? [{ lat: mine.lat, lon: mine.lon, apply: addWeather }] : [] };
}

/** The name of whoever's trip this is, when it isn't yours. */
const who = (ctx) => ctx?.journey?.for || null;

/** "~" for a projected time; nothing for a real or timetable one. */
const approx = (s, which) => (!s.actual?.[which] && s.est?.[which]?.hi >= 3 ? "~" : "");

function rail(up, down, isHere = false) {
  return h(
    "span",
    { class: "tl-rail", "aria-hidden": "true" },
    h("i", { class: `seg up ${up}` }),
    h("i", { class: `seg down ${down}` }),
    h("i", { class: "tl-dot" })
  );
}

// Times on a later day than the train's start get "+1", as printed timetables do.
// Projected times get a "~" and a softer look: where the train will probably be, not a promise.
function timeCell(s, which, blank, startDate) {
  if (blank) return h("span", { class: "tl-time" }, h("small", { text: " " }), h("b", { class: "t-none", text: "-" }));
  const sched = s.sched[which];
  const actual = s.actual[which];
  const expected = s.expected[which];
  const shown = actual || expected || sched;
  const delay = s.delay[which];
  const est = !actual ? s.est?.[which] : null;
  const projected = est && est.hi >= 3;
  let cls = "";
  if (actual && delay != null) cls = delay >= 5 ? "t-late" : "t-early";
  else if (projected) cls = "t-est";
  // Its likely time has gone by with no report: say so, rather than show a time that's past.
  if (est?.due)
    return h(
      "span",
      { class: "tl-time", "aria-label": `Due now, not reported yet. Scheduled ${clock(sched)}, ${est.lo}–${est.hi} minutes late` },
      h("small", {}, timeNode(sched)),
      h("b", { class: "t-est t-due", "data-k": `${s.code}-${which}`, text: "Due now" }),
      h("small", { class: "t-est-range", text: "not reported yet" })
    );
  return h(
    "span",
    { class: "tl-time", "aria-label": projected ? `Around ${clock(shown)}, ${estText(est)}, scheduled ${clock(sched)}` : null },
    h("small", {}, actual || expected ? timeNode(sched) : " "),
    h("b", { class: cls, "data-k": `${s.code}-${which}` }, projected ? h("i", { class: "t-approx", "aria-hidden": "true", text: "~" }) : null, timeNode(shown, IST, { shift: dayShift(shown, startDate) })),
    projected ? h("small", { class: "t-est-range", text: estText(est) }) : null
  );
}

function gtkItem(icon, tone, title, sub) {
  return h(
    "div",
    { class: "card gtk-item" },
    h("span", { class: `gtk-icon ${tone}` }, svg(icon)),
    h("div", {}, h("strong", { text: title }), h("span", { text: sub }))
  );
}

/**
 * How often a train's screen (and the pinned island) checks for news: the pattern agreed for
 * Track (README, "Freshness and caching").
 *   your stop over 2 hours away: every 30 min · 1 to 2 hours: every 10 min · the last hour: every 8 min
 *   arrived, or past your stop: no more checks
 *   arrival not reported 30 min after it was expected: every 10 min for an hour, then none
 *   (Track keeps asking you how it ended: see run-end.js and tell.js)
 * A wait never runs past the start of the next stage. A future day shows the timetable, unchecked.
 */
export function trainCadence(run, stopCode, now = Date.now()) {
  const M = 60000;
  const j = projectRun(run, now);
  const halts = (j?.stops || []).filter((s) => s.halts);
  if (!halts.length) return { ms: 30 * M, text: "every 30 min" };
  if (j.status?.planned || j.status?.past) return { ms: 0, text: null };
  if (j.status?.phase === "arrived") return { ms: 0, text: "Journey complete" };
  const mine = halts.find((s) => s.code === stopCode) || halts.at(-1);
  if (mine.passed) return { ms: 0, text: "You've reached your stop" };
  const end = runEnd(run, mine.code, now);
  if (end.state === "unreported") {
    const stopAt = Date.parse(end.expected) + (ASK_AFTER_MIN + 60) * M;
    return now < stopAt
      ? { ms: Math.max(M, Math.min(10 * M, stopAt - now)), text: "every 10 min for an hour, in case the railway reports it late" }
      : { ms: 0, text: null };
  }
  if (end.over) return { ms: 0, text: null };
  const left = Date.parse(bestArr(mine) || bestDep(mine) || 0) - now;
  const step = (ms, next, text) => ({ ms: Math.max(M, Math.min(ms, left - next)), text });
  if (left > 120 * M) return step(30 * M, 120 * M, "every 30 min while your stop is over 2 hours away");
  if (left > 60 * M) return step(10 * M, 60 * M, "every 10 min with your stop 1 to 2 hours away");
  return { ms: 8 * M, text: "every 8 min in the last hour" };
}
