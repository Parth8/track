// The arrival check-in: when the railway stops reporting a train before it reaches your stop,
// Track asks you how it ended. Two answers:
//   "Yes, I got in": when, where (your stop, or another station), and the platform if you like.
//   "Still on board": the last station the train passed, and when. Times ahead are worked out
//   again from that, the same way as from a railway report.
// What you say is saved with the trip (run-end.js) and merged into the railway's data, so every
// screen tells the same story: the trip page, the island, Today, My trips, stats and the share card.

import { h, svg, clock, clockDay, dateKey, IST } from "./util.js";
import { icons } from "./icons.js";
import { tellArrival, tellSeen } from "./run-end.js";

const MIN = 60000;
const hm = (iso) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/**
 * The time someone means by "14:05", given the time it was expected: on that day, unless that
 * would put it in the future (then the day before) or more than 12 hours before it was expected
 * (then the day after: a train due 11:50 PM that got in at 12:20 AM).
 */
export function atClock(hhmm, near, now = Date.now()) {
  const day = dateKey(near);
  let t = Date.parse(`${day}T${hhmm}:00+05:30`);
  const ref = Date.parse(near);
  if (t < ref - 12 * 3600000) t += 86400000;
  if (t > now + 5 * MIN) t -= 86400000;
  return new Date(t).toISOString().replace(".000Z", "Z");
}

/**
 * The card. opts: { run, stop, journey, end, onSaved() }
 * `run` is the railway's data (with anything told before), `stop` your stop's halt.
 */
export function tellCard({ run, stop, journey, end, onSaved }) {
  const who = journey.for || null;
  const halts = run.stops.filter((s) => s.halts);
  const lastIdx = halts.reduce((acc, s, i) => (s.passed ? i : acc), 0);
  const mineIdx = Math.max(0, halts.indexOf(stop));
  const seen = end.lastSeen || {};
  const expected = end.expected || stop.sched.arr;

  const card = h("section", { class: "tell", "aria-labelledby": "tell-q" });
  const body = h("div", { class: "tell-body" });

  const intro = () => {
    const where = seen.kmLeft != null && seen.kmLeft > 0 ? `${seen.kmLeft} km before ${stop.name}` : seen.place ? `near ${seen.place}` : null;
    return h(
      "p",
      { class: "tell-sub" },
      "The railway's last report was ",
      seen.at ? h("b", { text: clockDay(seen.at) }) : "a while ago",
      where ? [", ", h("b", { text: where })] : "",
      `. Nothing since. Tell Track how it went and ${who ? `${who}'s` : "your"} trip, stats and history will use it.`
    );
  };

  // Step 1: which way it ended
  const choose = () => {
    body.replaceChildren(
      intro(),
      h(
        "div",
        { class: "tell-choices" },
        h("button", { type: "button", class: "tell-choice yes", on: { click: arrived } }, h("span", { class: "tell-ic" }, svg(icons.check)), h("span", {}, h("b", { text: who ? `Yes, ${who} got in` : "Yes, I got in" }), h("small", { text: `At ${stop.name} or elsewhere` }))),
        // Only when there's a station between the last report and yours to say it passed
        mineIdx > lastIdx + 1
          ? h("button", { type: "button", class: "tell-choice", on: { click: onBoard } }, h("span", { class: "tell-ic" }, svg(icons.trainFront)), h("span", {}, h("b", { text: who ? `${who} is still on board` : "Still on board" }), h("small", { text: "Tell Track where the train is" })))
          : null
      )
    );
  };

  // A time you set: big, with nudges, and the phone's own wheel a tap away
  const timePicker = (initial, quick) => {
    let value = initial;
    const big = h("span", { class: "tell-time-big tn" });
    const input = h("input", { type: "time", class: "tell-time-input", "aria-label": "Time", value: hm(value) });
    const set = (iso) => {
      value = iso;
      big.textContent = clock(iso);
      input.value = hm(iso);
      chips.forEach((c) => c.classList.toggle("on", Math.abs(Date.parse(c.dataset.at) - Date.parse(iso)) < MIN));
    };
    input.addEventListener("change", () => input.value && set(atClock(input.value, expected)));
    const nudge = (m) => h("button", { type: "button", class: "tell-nudge", "aria-label": `${m > 0 ? "Later" : "Earlier"} by ${Math.abs(m)} minute${Math.abs(m) > 1 ? "s" : ""}`, on: { click: () => set(new Date(Math.min(Date.now(), Date.parse(value) + m * MIN)).toISOString()) } }, m > 0 ? `+${m}` : `−${-m}`);
    const chips = quick.map((q) => h("button", { type: "button", class: "chip tell-quick", "data-at": q.at, on: { click: () => set(q.at) } }, q.label));
    const node = h(
      "div",
      { class: "tell-time" },
      h("div", { class: "tell-time-row" }, nudge(-5), nudge(-1), h("label", { class: "tell-time-face" }, big, input), nudge(1), nudge(5)),
      chips.length ? h("div", { class: "tell-quicks" }, chips) : null
    );
    set(initial);
    return { node, get: () => value };
  };

  // Step 2a: got in
  function arrived() {
    const nowIso = new Date(Math.floor(Date.now() / MIN) * MIN).toISOString();
    const exp = Date.parse(expected) <= Date.now() ? expected : nowIso;
    const quick = [{ label: `Expected · ${clock(exp)}`, at: exp }];
    if (Date.now() - Date.parse(exp) < 6 * 3600000 && Math.abs(Date.now() - Date.parse(exp)) > 2 * MIN) quick.push({ label: "Just now", at: nowIso });
    const time = timePicker(exp, quick);
    // Where: your stop, or any station from the last report on
    const options = halts.slice(Math.max(1, lastIdx), halts.length);
    const where = h(
      "select",
      { class: "tell-select", "aria-label": "Station" },
      options.map((s) => h("option", { value: s.code, selected: s === stop || undefined, text: s.name }))
    );
    let pf = null;
    // 1 to 9 a tap away; any other (12, 10A) typed in the last box
    const other = h("input", { class: "tell-pf tell-pf-other tn", type: "text", inputmode: "text", maxlength: "3", placeholder: "Other", "aria-label": "Another platform", autocapitalize: "characters" });
    const mark = () => pfs.querySelectorAll("button.tell-pf").forEach((b, k) => b.setAttribute("aria-pressed", String(pf === k + 1)));
    other.addEventListener("input", () => {
      const v = other.value.trim().toUpperCase().replace(/[^0-9A-Z]/g, "");
      other.value = v;
      pf = v ? (/^\d+$/.test(v) ? Number(v) : v) : null;
      mark();
    });
    const pfs = h(
      "div",
      { class: "tell-pfs", role: "group", "aria-label": "Platform (optional)" },
      Array.from({ length: 9 }, (_, i) =>
        h("button", {
          type: "button",
          class: "tell-pf tn",
          text: String(i + 1),
          "aria-pressed": "false",
          on: {
            click: (e) => {
              pf = pf === i + 1 ? null : i + 1;
              other.value = "";
              mark();
              e.currentTarget.blur();
            },
          },
        })
      ),
      other
    );
    const save = h("button", { type: "button", class: "tell-save" }, svg(icons.check), "Save arrival");
    save.addEventListener("click", () => {
      const code = where.value;
      const s = halts.find((x) => x.code === code) || stop;
      const ok = tellArrival(journey, { code: s.code, name: s.name, at: time.get(), pf });
      if (ok) onSaved?.(`Saved: ${who ? `${who} got` : "you got"} in at ${s.name}, ${clock(time.get())}`);
    });
    body.replaceChildren(
      h("p", { class: "tell-step", text: "When did it get in?" }),
      time.node,
      h("p", { class: "tell-step", text: "Where?" }),
      h("div", { class: "tell-field" }, svg(icons.pin), where),
      h("p", { class: "tell-step" }, "Platform ", h("small", { text: "optional" })),
      pfs,
      h("div", { class: "tell-actions" }, h("button", { type: "button", class: "tell-back", on: { click: choose } }, svg(icons.back), "Back"), save)
    );
  }

  // Step 2b: still on board
  function onBoard() {
    const nowIso = new Date(Math.floor(Date.now() / MIN) * MIN).toISOString();
    const ahead = halts.slice(lastIdx + 1, mineIdx);
    let pick = ahead[ahead.length - 1] || null;
    const list = h(
      "div",
      { class: "tell-stations", role: "radiogroup", "aria-label": "The last station the train passed" },
      ahead.map((s) =>
        h(
          "button",
          {
            type: "button",
            role: "radio",
            class: "tell-station",
            "aria-checked": String(s === pick),
            on: {
              click: () => {
                pick = s;
                list.querySelectorAll(".tell-station").forEach((b, k) => b.setAttribute("aria-checked", String(ahead[k] === pick)));
              },
            },
          },
          h("i", { "aria-hidden": "true" }),
          h("span", { text: s.name }),
          h("small", { class: "tn", text: clock(s.sched.arr || s.sched.dep) })
        )
      )
    );
    const time = timePicker(nowIso, [{ label: "Just now", at: nowIso }]);
    const save = h("button", { type: "button", class: "tell-save" }, svg(icons.check), "Save");
    save.addEventListener("click", () => {
      if (!pick) return;
      const ok = tellSeen(journey, { code: pick.code, name: pick.name, at: time.get() });
      if (ok) onSaved?.(`Saved: passed ${pick.name} at ${clock(time.get())}. Times ahead are worked out from that.`);
    });
    body.replaceChildren(
      h("p", { class: "tell-step", text: "The last station it passed" }),
      ahead.length ? list : h("p", { class: "tell-sub", text: `It's between the last report and ${stop.name}.` }),
      h("p", { class: "tell-step", text: "When?" }),
      time.node,
      h("div", { class: "tell-actions" }, h("button", { type: "button", class: "tell-back", on: { click: choose } }, svg(icons.back), "Back"), ahead.length ? save : null)
    );
  }

  card.append(
    h("div", { class: "tell-head" }, h("span", { class: "tell-kicker" }, h("i", { "aria-hidden": "true" }), "Not reported"), h("span", { class: "tell-train tn", text: `${run.number || journey.no}` })),
    h("h3", { id: "tell-q", class: "tell-q", text: who ? `Did ${who} reach ${stop.name}?` : `Did you reach ${stop.name}?` }),
    body
  );
  choose();
  return card;
}
