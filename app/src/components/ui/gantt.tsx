"use client";

import { PlusIcon, XIcon } from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

/** What a column is: a day (`daily`), or a month (`monthly`, `quarterly`). */
export type GanttRange = "daily" | "monthly" | "quarterly";

export interface GanttStatus {
  /** A CSS color for the status dot, such as `var(--primary)`. */
  color: string;
  id: string;
  name: string;
}

export interface GanttFeature {
  /** The last day the feature runs, included. */
  endAt: Date;
  id: string;
  name: string;
  /** The first day the feature runs. */
  startAt: Date;
  status: GanttStatus;
}

/** The scale every part draws with: what a column is, its width, the first year. */
interface GanttScale {
  range: GanttRange;
  startYear: number;
  width: number;
}

interface GanttContextValue {
  /** Adds a feature at a day, or nothing when the provider has no `onAddItem`. */
  addItem: (date: Date) => void;
  canAdd: boolean;
  helpId: string;
  locale: string;
  say: (message: string) => void;
  scale: GanttScale;
  scrollToFeature: (feature: GanttFeature) => void;
  /** Today's time, set once mounted; 0 until then, while nothing dated is drawn. */
  today: number;
}

const GanttContext = createContext<GanttContextValue>({
  addItem: () => undefined,
  canAdd: false,
  helpId: "",
  locale: "en-US",
  say: () => undefined,
  scale: { range: "monthly", startYear: 0, width: 150 },
  scrollToFeature: () => undefined,
  today: 0,
});

const DAY_MS = 86_400_000;
/** The timeline runs over three whole years: last year, this one and the next. */
const YEARS = 3;
const HEADER_HEIGHT = 60;
const ROW_HEIGHT = 36;
/** The narrowest a bar draws, in pixels, so a one-day bar can still be grabbed. */
const MIN_BAR = 12;
/** How far a pointer travels before a press becomes a drag, in pixels. */
const DEAD_ZONE = 4;
/** A column's width at zoom 100, in pixels. */
const COLUMN_WIDTH: Record<GanttRange, number> = {
  daily: 50,
  monthly: 150,
  quarterly: 100,
};
/** How many days an arrow key moves a bar: a day, or a week where a column is a month. */
const KEY_STEP: Record<GanttRange, number> = {
  daily: 1,
  monthly: 7,
  quarterly: 7,
};

const DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
};
const DAY: Intl.DateTimeFormatOptions = { day: "numeric" };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "narrow" };
const MONTH: Intl.DateTimeFormatOptions = { month: "short" };
const MONTH_YEAR: Intl.DateTimeFormatOptions = {
  month: "long",
  year: "numeric",
};
const YEAR: Intl.DateTimeFormatOptions = { year: "numeric" };

/** One formatter per locale and options: the header formats a few thousand cells. */
const formatters = new Map<string, Intl.DateTimeFormat>();

const formatDate = (
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions
) => {
  const key = `${locale}|${JSON.stringify(options)}`;
  const formatter =
    formatters.get(key) ?? new Intl.DateTimeFormat(locale, options);
  formatters.set(key, formatter);
  return formatter.format(date);
};

/** "Mar 3, 2026 to Apr 2, 2026": a bar's dates in words. */
const datesOf = (startAt: Date, endAt: Date, locale: string) =>
  `${formatDate(startAt, locale, DATE)} to ${formatDate(endAt, locale, DATE)}`;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Whole days from one date to another (local days, so a DST change doesn't count). */
const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);

const daysInMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

/** A feature's length, its last day included: "21 days", "3 months". */
const durationOf = (startAt: Date, endAt: Date, locale: string) => {
  const days = Math.max(daysBetween(startAt, endAt) + 1, 1);
  return days < 60
    ? new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "day",
        unitDisplay: "long",
      }).format(days)
    : new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "month",
        unitDisplay: "long",
      }).format(Math.round(days / 30.44));
};

/** Where a day starts on the timeline, in pixels from its start. */
const offsetOf = (date: Date, scale: GanttScale) =>
  scale.range === "daily"
    ? daysBetween(new Date(scale.startYear, 0, 1), date) * scale.width
    : ((date.getFullYear() - scale.startYear) * 12 +
        date.getMonth() +
        (date.getDate() - 1) / daysInMonth(date)) *
      scale.width;

/** The day at `x` in a month column, `snap` rounding its share of the month. */
const dayInMonth = (
  x: number,
  scale: GanttScale,
  snap: (value: number) => number
) => {
  const month = Math.floor(x / scale.width);
  const share = (x - month * scale.width) / scale.width;
  return new Date(
    scale.startYear,
    month,
    1 + snap(share * daysInMonth(new Date(scale.startYear, month, 1)))
  );
};

/** The day whose start is nearest `x`: where a dragged edge snaps. */
const nearestDay = (x: number, scale: GanttScale) =>
  scale.range === "daily"
    ? new Date(scale.startYear, 0, 1 + Math.round(x / scale.width))
    : dayInMonth(x, scale, Math.round);

/** The day under `x`: where a click lands. */
const dayAt = (x: number, scale: GanttScale) =>
  scale.range === "daily"
    ? new Date(scale.startYear, 0, 1 + Math.floor(x / scale.width))
    : dayInMonth(x, scale, Math.floor);

/** A bar's start, from its first day's start. */
const barStart = (startAt: Date, scale: GanttScale) => offsetOf(startAt, scale);

/** A bar's width, to its last day's end. */
const barWidth = (startAt: Date, endAt: Date, scale: GanttScale) =>
  Math.max(
    offsetOf(addDays(endAt, 1), scale) - offsetOf(startAt, scale),
    MIN_BAR
  );

/** A marker's place: the middle of its day. */
const markerX = (date: Date, scale: GanttScale) =>
  (offsetOf(date, scale) + offsetOf(addDays(date, 1), scale)) / 2;

/** A header group: a month of days, a year of months or a quarter of months. */
interface GanttGroup {
  id: string;
  start: Date;
  units: Date[];
}

const monthsIn = (first: Date, count: number) =>
  Array.from(
    { length: count },
    (_, index) => new Date(first.getFullYear(), first.getMonth() + index, 1)
  );

const daysIn = (first: Date) =>
  Array.from(
    { length: daysInMonth(first) },
    (_, index) => new Date(first.getFullYear(), first.getMonth(), index + 1)
  );

/** The header's groups, and in each the columns it spans. */
const groupsOf = (scale: GanttScale): GanttGroup[] => {
  const size = scale.range === "quarterly" ? 3 : 12;
  return scale.range === "daily"
    ? monthsIn(new Date(scale.startYear, 0, 1), YEARS * 12).map((month) => ({
        id: `${month.getFullYear()}-${month.getMonth()}`,
        start: month,
        units: daysIn(month),
      }))
    : Array.from(
        { length: (YEARS * 12) / size },
        (_, index) => new Date(scale.startYear, index * size, 1)
      ).map((first) => ({
        id: `${first.getFullYear()}-${first.getMonth()}`,
        start: first,
        units: monthsIn(first, size),
      }));
};

/** A group's title: "March 2026", "2026" or "Q1 2026". */
const groupTitle = (group: GanttGroup, scale: GanttScale, locale: string) => {
  if (scale.range === "daily") {
    return formatDate(group.start, locale, MONTH_YEAR);
  }
  return scale.range === "monthly"
    ? formatDate(group.start, locale, YEAR)
    : `Q${Math.floor(group.start.getMonth() / 3) + 1} ${formatDate(group.start, locale, YEAR)}`;
};

const unitLabel = (unit: Date, scale: GanttScale, locale: string) =>
  formatDate(unit, locale, scale.range === "daily" ? DAY : MONTH);

/** The weekday's initial under a day; nothing under a month. */
const unitNote = (unit: Date, scale: GanttScale, locale: string) =>
  scale.range === "daily" ? formatDate(unit, locale, WEEKDAY) : "";

const isWeekend = (unit: Date, scale: GanttScale) =>
  scale.range === "daily" && (unit.getDay() === 0 || unit.getDay() === 6);

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isRtl = (node: Element) => getComputedStyle(node).direction === "rtl";

/**
 * Scrolls the chart so a timeline offset sits `share` of the way into the
 * part of it the sidebar leaves visible.
 */
const scrollToOffset = (
  node: HTMLElement,
  x: number,
  share: number,
  smooth: boolean
) => {
  const sidebar =
    node.querySelector<HTMLElement>("[data-slot=gantt-sidebar]")?.offsetWidth ??
    0;
  const left = Math.max(0, x - (node.clientWidth - sidebar) * share);
  node.scrollTo({
    behavior: smooth && !reducedMotion() ? "smooth" : "auto",
    left: isRtl(node) ? -left : left,
  });
};

/** The little a pointer event gives a part: a PointerEvent fits it. */
interface PointerLike {
  button: number;
  clientX: number;
  clientY: number;
  currentTarget: EventTarget | null;
  pointerId: number;
}

/** The little a key event gives a part: a KeyboardEvent fits it. */
interface KeyLike {
  altKey: boolean;
  currentTarget: EventTarget | null;
  key: string;
  preventDefault: () => void;
  shiftKey: boolean;
}

/** How far along the timeline a pointer is in a part, from its start edge. */
const xIn = (event: PointerLike) => {
  const node = event.currentTarget as HTMLElement;
  const box = node.getBoundingClientRect();
  return isRtl(node) ? box.right - event.clientX : event.clientX - box.left;
};

/** How far down a part a pointer is. */
const yIn = (event: PointerLike) =>
  event.clientY -
  (event.currentTarget as HTMLElement).getBoundingClientRect().top;

/** Days an arrow key moves by: later toward the timeline's end (left in RTL). */
const keyDays = (key: string, rtl: boolean, range: GanttRange) => {
  const later = rtl ? "ArrowLeft" : "ArrowRight";
  const earlier = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === later) {
    return KEY_STEP[range];
  }
  return key === earlier ? -KEY_STEP[range] : 0;
};

/** A drag in progress: the part pressed, where, and the days each end has moved. */
interface FeatureDrag {
  edge: "" | "end" | "move" | "start";
  end: number;
  rtl: boolean;
  start: number;
  x: number;
}

const IDLE: FeatureDrag = { edge: "", end: 0, rtl: false, start: 0, x: 0 };

/** A drag after the pointer has travelled `moved` pixels: each end snaps to a day. */
const dragTo = (
  drag: FeatureDrag,
  moved: number,
  startAt: Date,
  endAt: Date,
  scale: GanttScale
): FeatureDrag => {
  const delta = Math.abs(moved) < DEAD_ZONE ? 0 : moved;
  const span = daysBetween(startAt, endAt);
  const start = daysBetween(
    startAt,
    nearestDay(offsetOf(startAt, scale) + delta, scale)
  );
  const end = daysBetween(
    endAt,
    addDays(nearestDay(offsetOf(addDays(endAt, 1), scale) + delta, scale), -1)
  );
  if (drag.edge === "move") {
    return { ...drag, end: start, start };
  }
  return drag.edge === "start"
    ? { ...drag, end: 0, start: Math.min(start, span) }
    : { ...drag, end: Math.max(end, -span), start: 0 };
};

/** A bar's dates after a key: arrows move it, Shift moves its end, Alt+Shift its start. */
const keyedDates = (
  startAt: Date,
  endAt: Date,
  days: number,
  event: KeyLike
) => {
  const span = daysBetween(startAt, endAt);
  if (event.shiftKey && event.altKey) {
    return { endAt, startAt: addDays(startAt, Math.min(days, span)) };
  }
  return event.shiftKey
    ? { endAt: addDays(endAt, Math.max(days, -span)), startAt }
    : { endAt: addDays(endAt, days), startAt: addDays(startAt, days) };
};

export interface GanttProviderProps extends ComponentProps<"div"> {
  /**
   * The locale the header, the durations and the dates read in.
   *
   * @default "en-US"
   */
  locale?: string;
  /**
   * Called with the day under the pointer when someone clicks an empty
   * spot of the timeline. Without it, the timeline has no add helper.
   */
  onAddItem?: (date: Date) => void;
  /**
   * What a column is: a day (`daily`), a month under its year (`monthly`)
   * or a month under its quarter (`quarterly`).
   *
   * @default "monthly"
   */
  range?: GanttRange;
  /**
   * The columns' width in percent: 150 makes every column half as wide
   * again.
   *
   * @default 100
   */
  zoom?: number;
}

/**
 * The chart's root and scroll area: the sidebar sticks to its start, the
 * header to its top. It scrolls to today once mounted, and again when the
 * range or the zoom changes. Nothing dated draws until then, so the server
 * and the browser never disagree about what today is.
 */
export const GanttProvider = (props: GanttProviderProps) => {
  const {
    locale = "en-US",
    onAddItem,
    range = "monthly",
    zoom = 100,
    className,
    children,
    style,
    ...rest
  } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const helpId = useId();
  const [today, setToday] = useState(0);
  const [said, setSaid] = useState("");
  const width = (COLUMN_WIDTH[range] * zoom) / 100;
  const startYear = new Date(today).getFullYear() - 1;

  useEffect(() => {
    setToday(Date.now());
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (node && today !== 0) {
      scrollToOffset(
        node,
        offsetOf(new Date(today), { range, startYear, width }),
        0.35,
        false
      );
    }
  }, [today, range, startYear, width]);

  const value = useMemo(
    () => ({
      addItem: (date: Date) => onAddItem?.(date),
      canAdd: onAddItem !== undefined,
      helpId,
      locale,
      say: setSaid,
      scale: { range, startYear, width },
      scrollToFeature: (feature: GanttFeature) => {
        const node = scrollRef.current;
        if (node) {
          scrollToOffset(
            node,
            offsetOf(feature.startAt, { range, startYear, width }),
            0.1,
            true
          );
        }
      },
      today,
    }),
    [helpId, locale, onAddItem, range, startYear, today, width]
  );

  return (
    <GanttContext.Provider value={value}>
      <div
        className={cn(
          "relative flex h-full w-full select-none overflow-auto overscroll-x-contain rounded-lg border bg-background text-foreground [--gantt-sidebar:0px] [container-type:inline-size] has-[[data-slot=gantt-sidebar]]:[--gantt-sidebar:min(var(--gantt-sidebar-width,16rem),40cqi)]",
          className
        )}
        data-range={range}
        data-slot="gantt"
        ref={scrollRef}
        style={
          {
            "--gantt-column-width": `${width}px`,
            "--gantt-header-height": `${HEADER_HEIGHT}px`,
            "--gantt-row-height": `${ROW_HEIGHT}px`,
            ...style,
          } as CSSProperties
        }
        {...rest}
      >
        <p className="sr-only" id={helpId}>
          Arrow keys move the bar along the timeline. Shift with an arrow moves
          its end, Alt and Shift its start.
        </p>
        <p aria-live="polite" className="sr-only" role="status">
          {said}
        </p>
        {children}
      </div>
    </GanttContext.Provider>
  );
};

export interface GanttSidebarProps extends ComponentProps<"div"> {
  /**
   * The duration column's heading.
   *
   * @default "Duration"
   */
  durationHeading?: string;
  /**
   * The feature column's heading.
   *
   * @default "Issues"
   */
  heading?: string;
}

/**
 * The list beside the timeline, stuck to the chart's start edge: a header
 * the height of the timeline's, then its groups. Set
 * `--gantt-sidebar-width` on the provider to change its width (16rem, and
 * never more than 40% of the chart).
 */
export const GanttSidebar = (props: GanttSidebarProps) => {
  const {
    durationHeading = "Duration",
    heading = "Issues",
    className,
    children,
    ...rest
  } = props;
  return (
    <div
      className={cn(
        "sticky start-0 z-30 flex h-max min-h-full w-(--gantt-sidebar) shrink-0 flex-col border-e bg-background",
        className
      )}
      data-slot="gantt-sidebar"
      {...rest}
    >
      <div
        className="sticky top-0 z-10 flex h-(--gantt-header-height) shrink-0 items-end justify-between gap-2 border-b bg-background px-3 pb-2 font-medium text-muted-foreground text-xs"
        data-slot="gantt-sidebar-header"
      >
        <span className="truncate">{heading}</span>
        <span className="shrink-0">{durationHeading}</span>
      </div>
      <div className="flex flex-col gap-4 pb-4">{children}</div>
    </div>
  );
};

export interface GanttSidebarGroupProps extends ComponentProps<"div"> {
  /** The group's name, on the row above its items. */
  name: string;
}

/** A named group of sidebar items; its row lines up with a feature list group's. */
export const GanttSidebarGroup = (props: GanttSidebarGroupProps) => {
  const { name, className, children, ...rest } = props;
  return (
    <div
      className={cn("flex flex-col", className)}
      data-slot="gantt-sidebar-group"
      {...rest}
    >
      <p className="flex h-(--gantt-row-height) shrink-0 items-center truncate px-3 font-medium text-muted-foreground text-xs">
        {name}
      </p>
      <div className="flex flex-col divide-y">{children}</div>
    </div>
  );
};

export interface GanttSidebarItemProps
  extends Omit<ComponentProps<"button">, "children"> {
  /** The feature this row names: its status, name and length. */
  feature: GanttFeature;
  /** Called with the feature's id when the row is chosen, after the chart scrolls to it. */
  onSelectItem?: (id: string) => void;
}

/** A feature's row: its status dot, its name and its length. Choosing it scrolls the chart to the bar. */
export const GanttSidebarItem = (props: GanttSidebarItemProps) => {
  const { feature, onSelectItem, className, ...rest } = props;
  const gantt = useContext(GanttContext);
  const select = () => {
    gantt.scrollToFeature(feature);
    onSelectItem?.(feature.id);
  };
  return (
    <button
      className={cn(
        "flex h-(--gantt-row-height) w-full shrink-0 items-center gap-2.5 px-3 text-start text-xs outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset motion-reduce:transition-none",
        className
      )}
      data-slot="gantt-sidebar-item"
      onClick={select}
      type="button"
      {...rest}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full bg-(--gantt-status)"
        style={{ "--gantt-status": feature.status.color } as CSSProperties}
      />
      <span className="min-w-0 flex-1 truncate font-medium">
        {feature.name}
      </span>
      <span className="sr-only">, {feature.status.name}, </span>
      <bdi className="shrink-0 text-muted-foreground tabular-nums">
        {durationOf(feature.startAt, feature.endAt, gantt.locale)}
      </bdi>
    </button>
  );
};

/**
 * The scrolling side: the header, the feature list, the markers and the
 * today line, laid out on the provider's scale.
 */
export const GanttTimeline = (props: ComponentProps<"div">) => {
  const { className, children, ...rest } = props;
  const gantt = useContext(GanttContext);
  return (
    <div
      className={cn(
        "relative flex min-h-full w-max flex-none flex-col",
        className
      )}
      data-slot="gantt-timeline"
      {...rest}
    >
      {/* biome-ignore lint/suspicious/noLeakedRender: the parts draw once today is known, as they are. */}
      {gantt.today === 0 ? null : children}
    </div>
  );
};

/**
 * The pointer's spot in the columns while it hovers an empty part of the
 * timeline: a dashed box the size of a row in the column under it, which
 * adds a feature there. A pointer's shortcut; give keyboards a button of
 * your own.
 */
const GanttAddFeatureHelper = (props: { x: number; y: number }) => {
  const gantt = useContext(GanttContext);
  const add = () => gantt.addItem(dayAt(props.x, gantt.scale));
  return (
    <button
      aria-label={`Add a feature on ${formatDate(dayAt(props.x, gantt.scale), gantt.locale, DATE)}`}
      className="absolute start-(--gantt-add-x) top-(--gantt-add-y) flex h-(--gantt-row-height) w-(--gantt-column-width) items-center justify-center p-0.5 text-muted-foreground"
      data-slot="gantt-add-feature-helper"
      onClick={add}
      style={
        {
          "--gantt-add-x": `${Math.floor(props.x / gantt.scale.width) * gantt.scale.width}px`,
          "--gantt-add-y": `${Math.max(props.y - ROW_HEIGHT / 2, 0)}px`,
        } as CSSProperties
      }
      tabIndex={-1}
      type="button"
    >
      <span className="flex size-full items-center justify-center rounded-md border border-foreground/25 border-dashed bg-background/60">
        <PlusIcon aria-hidden="true" className="size-4" />
      </span>
    </button>
  );
};

/** The grid under the bars: a line per column, weekends shaded, and the add helper. */
const GanttColumns = (props: { groups: GanttGroup[] }) => {
  const gantt = useContext(GanttContext);
  const [hover, setHover] = useState({ x: -1, y: -1 });
  const track = (event: PointerLike) => {
    setHover({ x: xIn(event), y: yIn(event) });
  };
  const leave = () => {
    setHover({ x: -1, y: -1 });
  };
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 top-(--gantt-header-height) bottom-0 flex"
      data-slot="gantt-columns"
      onPointerLeave={leave}
      onPointerMove={track}
    >
      {props.groups.map((group) => (
        <div
          className="relative flex after:absolute after:inset-y-0 after:end-0 after:w-px after:bg-border"
          key={group.id}
        >
          {group.units.map((unit) => (
            <div
              className="h-full w-(--gantt-column-width) shrink-0 border-border/50 border-e data-weekend:bg-muted/50"
              data-weekend={isWeekend(unit, gantt.scale) ? "" : undefined}
              key={unit.getTime()}
            />
          ))}
        </div>
      ))}
      {gantt.canAdd && hover.x >= 0 ? (
        <GanttAddFeatureHelper x={hover.x} y={hover.y} />
      ) : null}
    </div>
  );
};

/**
 * The timeline's header: a sticky row of groups (months, years or
 * quarters), each title held at the visible start while it scrolls, over a
 * row of columns (days with their weekday, or months). It also draws the
 * column grid under the bars.
 */
export const GanttHeader = (props: ComponentProps<"div">) => {
  const { className, ...rest } = props;
  const gantt = useContext(GanttContext);
  const groups = groupsOf(gantt.scale);
  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "sticky top-0 z-20 flex h-(--gantt-header-height) w-max shrink-0 border-b bg-background",
          className
        )}
        data-slot="gantt-header"
        {...rest}
      >
        {groups.map((group) => (
          <div
            className="relative flex flex-col after:absolute after:inset-y-0 after:end-0 after:w-px after:bg-border"
            data-slot="gantt-header-group"
            key={group.id}
          >
            <div className="flex h-7 shrink-0 items-end">
              <span className="sticky start-(--gantt-sidebar) whitespace-nowrap px-3 font-medium text-xs">
                {groupTitle(group, gantt.scale, gantt.locale)}
              </span>
            </div>
            <div className="flex flex-1">
              {group.units.map((unit) => (
                <div
                  className="flex w-(--gantt-column-width) shrink-0 items-center justify-center gap-1 text-muted-foreground text-xs tabular-nums data-weekend:text-muted-foreground/60"
                  data-weekend={isWeekend(unit, gantt.scale) ? "" : undefined}
                  key={unit.getTime()}
                >
                  <span>{unitLabel(unit, gantt.scale, gantt.locale)}</span>
                  <span className="text-muted-foreground/70 empty:hidden">
                    {unitNote(unit, gantt.scale, gantt.locale)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <GanttColumns groups={groups} />
    </>
  );
};

/** The rows of bars, under the header; each group lines up with a sidebar group. */
export const GanttFeatureList = (props: ComponentProps<"div">) => {
  const { className, children, ...rest } = props;
  return (
    <div
      className={cn(
        "pointer-events-none relative z-10 flex flex-col gap-4 pb-4",
        className
      )}
      data-slot="gantt-feature-list"
      {...rest}
    >
      {children}
    </div>
  );
};

/** A group of bars, a row down to leave room for its sidebar group's name. */
export const GanttFeatureListGroup = (props: ComponentProps<"div">) => {
  const { className, children, ...rest } = props;
  return (
    <div
      className={cn("flex flex-col pt-(--gantt-row-height)", className)}
      data-slot="gantt-feature-list-group"
      {...rest}
    >
      {children}
    </div>
  );
};

export interface GanttFeatureItemProps
  extends Omit<ComponentProps<"div">, "id"> {
  /** The feature's last day, included. */
  endAt: Date;
  id: string;
  /** The bar's label when it has no children, and its name for assistive tech. */
  name: string;
  /**
   * Called with the new dates when a drag or a key moves or resizes the
   * bar. Keep them in state: the bar draws the dates it's given. Without
   * it, the bar stays put, and it's text rather than a button.
   */
  onMove?: (id: string, startAt: Date, endAt: Date) => void;
  /** The feature's first day. */
  startAt: Date;
}

const FEATURE_CARD =
  "flex size-full scroll-ms-(--gantt-sidebar) scroll-mt-(--gantt-header-height) items-center gap-2 overflow-clip rounded-md border bg-card px-2 text-start text-card-foreground text-xs shadow-xs outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-movable:cursor-grab data-movable:touch-pan-y group-data-[dragging=move]/feature:cursor-grabbing group-data-dragging/feature:shadow-md group-data-dragging/feature:ring-1 group-data-dragging/feature:ring-ring/40 motion-reduce:transition-none";

/**
 * A feature's bar in its row. With `onMove`, drag it to move it, drag an
 * edge to change that end (each snaps to a day), or focus it and use the
 * arrow keys; the dates show under it while it moves, and a polite status
 * line says where it landed.
 */
export const GanttFeatureItem = (props: GanttFeatureItemProps) => {
  const { endAt, id, name, onMove, startAt, className, children, ...rest } =
    props;
  const gantt = useContext(GanttContext);
  const [drag, setDrag] = useState(IDLE);
  const shownStart = addDays(startAt, drag.start);
  const shownEnd = addDays(endAt, drag.end);
  const movable = onMove !== undefined;

  const land = (nextStart: Date, nextEnd: Date) => {
    onMove?.(id, nextStart, nextEnd);
    gantt.say(`${name}: ${datesOf(nextStart, nextEnd, gantt.locale)}.`);
  };
  const begin = (edge: FeatureDrag["edge"], event: PointerLike) => {
    if (event.button !== 0 || !movable) {
      return;
    }
    const node = event.currentTarget as HTMLElement;
    node.setPointerCapture(event.pointerId);
    setDrag({ edge, end: 0, rtl: isRtl(node), start: 0, x: event.clientX });
  };
  const track = (event: PointerLike) => {
    if (drag.edge === "") {
      return;
    }
    const moved = (event.clientX - drag.x) * (drag.rtl ? -1 : 1);
    setDrag(dragTo(drag, moved, startAt, endAt, gantt.scale));
  };
  const release = () => {
    if (drag.edge === "") {
      return;
    }
    setDrag(IDLE);
    if (drag.start !== 0 || drag.end !== 0) {
      land(shownStart, shownEnd);
    }
  };
  // Escape cancels a drag wherever focus is: a drag from an edge handle
  // leaves it where it was, and Safari doesn't focus a button it clicks.
  useEffect(() => {
    if (drag.edge === "") {
      return;
    }
    const cancel = (event: { key: string }) => {
      if (event.key === "Escape") {
        setDrag(IDLE);
      }
    };
    document.addEventListener("keydown", cancel);
    return () => document.removeEventListener("keydown", cancel);
  }, [drag.edge]);
  const press = (event: KeyLike) => {
    const days = keyDays(
      event.key,
      isRtl(event.currentTarget as HTMLElement),
      gantt.scale.range
    );
    if (!movable || days === 0) {
      return;
    }
    event.preventDefault();
    const next = keyedDates(startAt, endAt, days, event);
    land(next.startAt, next.endAt);
  };
  const label = (
    <>
      {children ?? (
        <span className="sticky start-[calc(var(--gantt-sidebar)+0.5rem)] min-w-0 max-w-full truncate">
          {name}
        </span>
      )}
      <span className="sr-only">
        , {datesOf(shownStart, shownEnd, gantt.locale)}
      </span>
    </>
  );

  return (
    <div
      className={cn("relative h-(--gantt-row-height) shrink-0", className)}
      data-slot="gantt-feature-item"
      {...rest}
    >
      <div
        className="group/feature pointer-events-auto absolute inset-y-0.5 start-(--gantt-feature-start) w-(--gantt-feature-width)"
        data-dragging={drag.edge === "" ? undefined : drag.edge}
        style={
          {
            "--gantt-feature-start": `${barStart(shownStart, gantt.scale)}px`,
            "--gantt-feature-width": `${barWidth(shownStart, shownEnd, gantt.scale)}px`,
          } as CSSProperties
        }
      >
        {/* A bar that can't move has nothing to do when pressed: text, out of the tab order. */}
        {movable ? (
          <button
            aria-describedby={gantt.helpId}
            className={FEATURE_CARD}
            data-movable=""
            data-slot="gantt-feature-item-card"
            onKeyDown={press}
            onLostPointerCapture={release}
            onPointerDown={(event) => begin("move", event)}
            onPointerMove={track}
            type="button"
          >
            {label}
          </button>
        ) : (
          <div className={FEATURE_CARD} data-slot="gantt-feature-item-card">
            {label}
          </div>
        )}
        {movable ? (
          <span
            aria-hidden="true"
            className="absolute inset-y-0 -start-1.5 z-10 flex w-3 cursor-col-resize touch-none justify-center"
            data-slot="gantt-feature-handle"
            onLostPointerCapture={release}
            onPointerDown={(event) => begin("start", event)}
            onPointerMove={track}
          >
            <span className="my-1.5 w-1 rounded-full bg-muted-foreground opacity-0 transition-opacity group-hover/feature:opacity-100 group-data-[dragging=start]/feature:opacity-100 motion-reduce:transition-none" />
          </span>
        ) : null}
        {movable ? (
          <span
            aria-hidden="true"
            className="absolute inset-y-0 -end-1.5 z-10 flex w-3 cursor-col-resize touch-none justify-center"
            data-slot="gantt-feature-handle"
            onLostPointerCapture={release}
            onPointerDown={(event) => begin("end", event)}
            onPointerMove={track}
          >
            <span className="my-1.5 w-1 rounded-full bg-muted-foreground opacity-0 transition-opacity group-hover/feature:opacity-100 group-data-[dragging=end]/feature:opacity-100 motion-reduce:transition-none" />
          </span>
        ) : null}
        {drag.edge === "" ? null : (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-0 top-full z-30 mt-1 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-popover-foreground text-xs shadow-md"
            data-slot="gantt-feature-dates"
          >
            <bdi>{datesOf(shownStart, shownEnd, gantt.locale)}</bdi>
          </span>
        )}
      </div>
    </div>
  );
};

export interface GanttMarkerProps
  extends Omit<ComponentProps<"div">, "children" | "id"> {
  /** The day the marker stands on. */
  date: Date;
  /** The marker's id, passed back to `onRemove`. */
  id: string;
  /** The milestone's name, shown on its flag under the header. */
  label: string;
  /** Called with the marker's id from its remove button; without it, there is none. */
  onRemove?: (id: string) => void;
}

/**
 * A milestone: a line down the timeline on its day, and a label held under
 * the header that shows the date on hover. `className` styles the label.
 */
export const GanttMarker = (props: GanttMarkerProps) => {
  const { date, id, label, onRemove, className, ...rest } = props;
  const gantt = useContext(GanttContext);
  return (
    <div
      className="pointer-events-none absolute inset-y-0 start-(--gantt-marker-x) flex w-0 flex-col items-center"
      data-slot="gantt-marker"
      style={
        {
          "--gantt-marker-x": `${markerX(date, gantt.scale)}px`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="absolute top-(--gantt-header-height) bottom-0 w-px bg-foreground/25"
      />
      <div
        className={cn(
          "group/marker pointer-events-auto sticky top-(--gantt-header-height) z-10 mt-(--gantt-header-height) flex items-center gap-1 whitespace-nowrap rounded-b-md border border-t-0 bg-card px-2 py-0.5 font-medium text-card-foreground text-xs shadow-xs",
          className
        )}
        data-slot="gantt-marker-label"
        {...rest}
      >
        <span>{label}</span>
        <span className="sr-only font-normal opacity-70 group-focus-within/marker:not-sr-only group-hover/marker:not-sr-only">
          {formatDate(date, gantt.locale, DATE)}
        </span>
        {onRemove ? (
          <button
            aria-label={`Remove ${label}`}
            className="-me-1 flex size-4 items-center justify-center rounded-sm opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50"
            onClick={() => onRemove?.(id)}
            type="button"
          >
            <XIcon aria-hidden="true" className="size-3" />
          </button>
        ) : null}
      </div>
    </div>
  );
};

export interface GanttTodayProps
  extends Omit<ComponentProps<"div">, "children"> {
  /**
   * The label over today's line.
   *
   * @default "Today"
   */
  label?: string;
}

/** Today's line, in the primary color, with its label held under the header. */
export const GanttToday = (props: GanttTodayProps) => {
  const { label = "Today", className, ...rest } = props;
  const gantt = useContext(GanttContext);
  return (
    <div
      className="pointer-events-none absolute inset-y-0 start-(--gantt-marker-x) flex w-0 flex-col items-center"
      data-slot="gantt-today"
      style={
        {
          "--gantt-marker-x": `${markerX(new Date(gantt.today), gantt.scale)}px`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="absolute top-(--gantt-header-height) bottom-0 w-px bg-primary"
      />
      <div
        className={cn(
          "group/today pointer-events-auto sticky top-(--gantt-header-height) z-10 mt-(--gantt-header-height) flex items-center gap-1 whitespace-nowrap rounded-b-md bg-primary px-2 py-0.5 font-medium text-primary-foreground text-xs",
          className
        )}
        data-slot="gantt-today-label"
        {...rest}
      >
        <span>{label}</span>
        <span className="sr-only font-normal opacity-80 group-hover/today:not-sr-only">
          {formatDate(new Date(gantt.today), gantt.locale, DATE)}
        </span>
      </div>
    </div>
  );
};

export interface GanttCreateMarkerTriggerProps
  extends Omit<ComponentProps<"div">, "children"> {
  /** Called with the chosen day. */
  onCreateMarker: (date: Date) => void;
}

/**
 * Adds markers from the header: hover it and a button follows the pointer
 * with the day under it; click to place a marker there. Focus the button
 * from the keyboard and it starts on today; the arrow keys change the day
 * and Enter places it.
 */
export const GanttCreateMarkerTrigger = (
  props: GanttCreateMarkerTriggerProps
) => {
  const { onCreateMarker, className, ...rest } = props;
  const gantt = useContext(GanttContext);
  const [pick, setPick] = useState(0);
  const day = new Date(pick === 0 ? gantt.today : pick);
  const track = (event: PointerLike) => {
    setPick(dayAt(xIn(event), gantt.scale).getTime());
  };
  const press = (event: KeyLike) => {
    const days = keyDays(
      event.key,
      isRtl(event.currentTarget as HTMLElement),
      gantt.scale.range
    );
    if (days !== 0) {
      event.preventDefault();
      setPick(addDays(day, days).getTime());
    }
  };
  const create = () => onCreateMarker(day);
  return (
    <div
      className="pointer-events-none absolute inset-0"
      data-slot="gantt-create-marker-trigger"
    >
      <div
        className={cn(
          "group/create pointer-events-auto sticky top-0 z-20 h-(--gantt-header-height)",
          className
        )}
        onPointerLeave={() => setPick(0)}
        onPointerMove={track}
        {...rest}
      >
        <div
          className="absolute inset-y-0 start-(--gantt-pick-x) flex w-0 flex-col items-center opacity-0 group-hover/create:opacity-100 has-focus-visible:opacity-100"
          style={
            {
              "--gantt-pick-x": `${markerX(day, gantt.scale)}px`,
            } as CSSProperties
          }
        >
          <button
            aria-label={`Add a marker on ${formatDate(day, gantt.locale, DATE)}`}
            className="mt-1 flex items-center gap-1 whitespace-nowrap rounded-full border bg-background px-2 py-0.5 font-medium text-xs shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            data-slot="gantt-create-marker-button"
            onClick={create}
            onKeyDown={press}
            type="button"
          >
            <PlusIcon aria-hidden="true" className="size-3" />
            {formatDate(day, gantt.locale, DATE)}
          </button>
          <span
            aria-hidden="true"
            className="w-px flex-1 border-foreground/40 border-s border-dashed"
          />
        </div>
      </div>
    </div>
  );
};
