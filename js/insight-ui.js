// The insight card: what the numbers say, drawn the same way for flights, trains and you.
//   a score ring (optional), a one-line answer, a chart, then a few short findings, each with
//   a coloured mark, and a line saying what it rests on.

import { h, svg, dayLabel } from "./util.js";
import { icons } from "./icons.js";
import { flightInsights, trainInsights, lateText } from "./insights.js";
import { delayBars, delayLine, ring } from "./charts.js";

const POINT_ICON = { up: "up", down: "down", calendar: "calendar", plane: "plane", check: "check", close: "close", clock: "clock", pin: "pin", route: "route", globe: "globe", jetNarrow: "jetNarrow", timer: "timer", trainFront: "trainFront" };

export function insightCard({ kicker = "Insights", title, sub = null, score = null, chart = null, readout = null, points = [], basis = "" }) {
  return h(
    "section",
    { class: "insight", "aria-label": kicker },
    h(
      "div",
      { class: "in-head" },
      score ? ring(score.value, { tone: score.tone, label: score.label, size: 64 }) : null,
      h("div", { class: "in-titles" }, h("p", { class: "in-kicker" }, svg(icons.spark), kicker), h("h3", { class: "in-title", text: title }), sub ? h("p", { class: "in-sub", text: sub }) : null)
    ),
    chart ? h("div", { class: "in-chart" }, chart) : null,
    readout,
    points.length
      ? h(
          "ul",
          { class: "in-points" },
          points.map((p) => h("li", { class: `t-${p.tone}` }, h("span", { class: "in-mark" }, svg(icons[POINT_ICON[p.icon]] || icons.info)), h("span", { text: p.text })))
        )
      : null,
    basis ? h("p", { class: "in-basis", text: `${basis}. Worked out on this phone from published times.` }) : null
  );
}

/** For a flight: its recent days as bars, with the likely range today. */
export function flightInsightCard(f, depTz) {
  const r = flightInsights(f);
  if (!r) return null;
  const rows = (f.history || [])
    .filter((x) => x.cancelled || Number.isFinite(x.depDelay))
    .slice()
    .reverse()
    .map((x) => {
      const when = dayLabel(`${x.date}T12:00:00Z`, depTz);
      return { label: when.split(",")[0], value: x.cancelled ? null : x.depDelay, cancelled: x.cancelled, spoken: x.cancelled ? `${when}: cancelled` : `${when}: left ${lateText(x.depDelay)}`, when };
    });
  const readout = h("p", { class: "in-readout tn", role: "status", text: "Tap a day to see it." });
  const chart = delayBars(rows, {
    usual: r.typical,
    label: `Departure delay over the last ${r.days} days. ${r.forecast}`,
    onPick: (row) => (readout.textContent = row.spoken),
  });
  return insightCard({
    kicker: "What the last two weeks say",
    title: r.forecast,
    sub: r.headline,
    score: { value: r.score, tone: r.tone, label: `reliability: ${r.words}` },
    chart,
    readout,
    points: r.points,
    basis: r.basis,
  });
}

/** For a train: how its delay has moved along the route today. */
export function trainInsightCard(stops, stopCode, live = null) {
  const r = trainInsights(stops, stopCode, live);
  if (!r) return null;
  const title = r.trend === "growing" ? `Running ${lateText(r.now)}, and the delay is growing` : r.trend === "shrinking" ? `Running ${lateText(r.now)}, and catching up` : `Running ${lateText(r.now)}, holding steady`;
  return insightCard({
    kicker: "How today's run is going",
    title,
    chart: delayLine(r.series, { nowIndex: r.nowIndex, label: `Delay at each station so far. ${title}.` }),
    points: r.points,
    basis: r.basis,
  });
}
