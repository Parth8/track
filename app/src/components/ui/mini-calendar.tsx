"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type MiniCalendarDirection = "next" | "prev";

interface MiniCalendarContextValue {
  /** The days in view, first to last; none until the page knows today. */
  days: Date[];
  /** Shows a day, paging the strip to it, and makes it the day that takes focus. */
  focusDay: (date: Date) => void;
  locale: string;
  navigate: (direction: MiniCalendarDirection) => void;
  select: (date: Date) => void;
  selected: Date | null;
  /** How many days the strip shows. */
  size: number;
  /** The key of the one day in the tab order. */
  tabStop: string;
  today: Date | null;
}

const MiniCalendarContext = createContext<MiniCalendarContextValue | null>(
  null
);

/** The day a `MiniCalendarDay` inside `MiniCalendarDays` stands for. */
const MiniCalendarDayContext = createContext<{ date: Date } | null>(null);

const useMiniCalendar = () => {
  const context = useContext(MiniCalendarContext);
  if (!context) {
    throw new Error("MiniCalendar parts must be used within MiniCalendar");
  }
  return context;
};

/** A date's local midnight, `days` later: plain date math that holds across daylight saving. */
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** A day's key in local time, `2026-10-22`: what a day is found by. */
const keyOf = (date: Date | null) =>
  date === null
    ? ""
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** The places of a strip's days, held before today is known. */
const slotsOf = (size: number) =>
  Array.from({ length: size }, (_, index) => index);

const daysFrom = (start: Date | null, size: number) =>
  start === null
    ? []
    : Array.from({ length: size }, (_, index) => addDays(start, index));

/**
 * The one day that takes Tab: the last one moved to, else the selected
 * day, else today, else the first, whichever is in view first.
 */
const tabStopOf = (days: Date[], preferred: (Date | null)[]) => {
  const keys = days.map(keyOf);
  const found = preferred.map(keyOf).find((key) => keys.includes(key));
  return found ?? keys[0] ?? "";
};

/** Where a key moves from a day: arrows by one (mirrored right to left), Home and End to the ends, Page Up and Down by a strip. */
const targetOf = (
  key: string,
  from: Date,
  days: Date[],
  rtl: boolean
): Date | null => {
  const forward = rtl ? -1 : 1;
  const moves: Record<string, Date | undefined> = {
    ArrowLeft: addDays(from, -forward),
    ArrowRight: addDays(from, forward),
    End: days.at(-1),
    Home: days[0],
    PageDown: addDays(from, days.length),
    PageUp: addDays(from, -days.length),
  };
  return moves[key] ?? null;
};

/** The first day of a strip that shows `date`: the strip pages until it does. */
const startShowing = (date: Date, start: Date, size: number) => {
  const offset = Math.round(
    (addDays(date, 0).getTime() - addDays(start, 0).getTime()) / 86_400_000
  );
  return addDays(start, Math.floor(offset / size) * size);
};

interface MiniCalendarProps
  extends Omit<ComponentProps<"div">, "defaultValue"> {
  /**
   * How many days the strip shows; the arrows page by as many.
   *
   * @default 5
   */
  days?: number;
  /** The first day in view when uncontrolled. @default today */
  defaultStartDate?: Date;
  /** The day selected at first when uncontrolled. */
  defaultValue?: Date | null;
  /**
   * The locale month names and the days' labels are written in. Fixed by
   * default, so the server and the browser write them the same way.
   *
   * @default "en-US"
   */
  locale?: string;
  /** Called with the first day in view when the strip pages. */
  onStartDateChange?: (date: Date) => void;
  /** Called with the day a person selects. */
  onValueChange?: (value: Date) => void;
  /** The first day in view (controlled). */
  startDate?: Date;
  /** The selected day (controlled). */
  value?: Date | null;
}

export const MiniCalendar = (props: MiniCalendarProps) => {
  const {
    className,
    days = 5,
    defaultStartDate,
    defaultValue = null,
    locale = "en-US",
    onStartDateChange,
    onValueChange,
    startDate,
    value,
    ...rest
  } = props;
  // Today: none on the server, which can't know the reader's day.
  const [today, setToday] = useState<Date | null>(null);
  const [ownStart, setOwnStart] = useState<Date | null>(
    defaultStartDate ?? null
  );
  const [ownValue, setOwnValue] = useState<Date | null>(defaultValue);
  const [focused, setFocused] = useState<Date | null>(null);
  const start = startDate ?? ownStart ?? today;
  const selected = value === undefined ? ownValue : value;
  const shown = daysFrom(start, days);

  useEffect(() => {
    setToday(addDays(new Date(), 0));
  }, []);

  const setStart = (next: Date) => {
    setOwnStart(next);
    onStartDateChange?.(next);
  };

  const focusDay = (date: Date) => {
    setFocused(date);
    if (start !== null && !shown.some((day) => keyOf(day) === keyOf(date))) {
      setStart(startShowing(date, start, days));
    }
  };

  const navigate = (direction: MiniCalendarDirection) => {
    if (start !== null) {
      setStart(addDays(start, direction === "next" ? days : -days));
    }
  };

  const select = (date: Date) => {
    setOwnValue(date);
    setFocused(date);
    onValueChange?.(date);
  };

  return (
    <MiniCalendarContext.Provider
      value={{
        days: shown,
        focusDay,
        locale,
        navigate,
        select,
        selected,
        size: days,
        tabStop: tabStopOf(shown, [focused, selected, today]),
        today,
      }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a <fieldset> brings its own border, padding and minimum width; the strip is one labelled group. */}
      <div
        className={cn(
          "inline-flex items-center gap-1 rounded-lg border bg-background p-1.5",
          className
        )}
        data-slot="mini-calendar"
        role="group"
        {...rest}
      />
    </MiniCalendarContext.Provider>
  );
};

interface MiniCalendarNavigationProps extends ComponentProps<typeof Button> {
  /** Which way the strip pages, by as many days as it shows. */
  direction: MiniCalendarDirection;
}

export const MiniCalendarNavigation = (props: MiniCalendarNavigationProps) => {
  const { children, className, direction, onClick, ...rest } = props;
  const calendar = useMiniCalendar();

  return (
    <Button
      aria-label={
        direction === "prev"
          ? `Previous ${calendar.size} days`
          : `Next ${calendar.size} days`
      }
      className={cn("shrink-0", className)}
      data-direction={direction}
      data-slot="mini-calendar-navigation"
      onClick={(event) => {
        onClick?.(event);
        calendar.navigate(direction);
      }}
      size="icon-sm"
      variant="ghost"
      {...rest}
    >
      {children ?? (
        <>
          <ChevronLeftIcon
            aria-hidden="true"
            className="in-data-[direction=prev]:block hidden size-4 rtl:rotate-180"
          />
          <ChevronRightIcon
            aria-hidden="true"
            className="in-data-[direction=next]:block hidden size-4 rtl:rotate-180"
          />
        </>
      )}
    </Button>
  );
};

interface MiniCalendarDaysProps extends ComponentProps<"div"> {
  /**
   * What each day in view renders, once per day: a `MiniCalendarDay`
   * without a `date` takes that day's.
   *
   * @default <MiniCalendarDay />
   */
  children?: ReactNode;
}

export const MiniCalendarDays = (props: MiniCalendarDaysProps) => {
  const { children, className, onKeyDown, ...rest } = props;
  const calendar = useMiniCalendar();
  const root = useRef<HTMLDivElement>(null);
  // The day a key moved to: it takes focus once it's the tab stop and drawn,
  // whichever order the strip's state settles in.
  const pending = useRef<string | null>(null);

  useEffect(() => {
    const key = pending.current;
    if (key === null || key !== calendar.tabStop) {
      return;
    }
    const focusDay = () => {
      const day = root.current?.querySelector<HTMLElement>(
        `[data-date="${key}"]`
      );
      day?.focus();
      return day !== null && day !== undefined;
    };
    if (focusDay()) {
      pending.current = null;
      return;
    }
    const timer = setTimeout(() => {
      pending.current = null;
      focusDay();
    }, 0);
    return () => clearTimeout(timer);
  }, [calendar.tabStop]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    const key = (event.target as HTMLElement)
      .closest("[data-date]")
      ?.getAttribute("data-date");
    const from = calendar.days.find((day) => keyOf(day) === key);
    const target = from
      ? targetOf(
          event.key,
          from,
          calendar.days,
          event.currentTarget.matches(":dir(rtl)")
        )
      : null;
    if (target === null) {
      return;
    }
    event.preventDefault();
    pending.current = keyOf(target);
    calendar.focusDay(target);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the arrow keys move between the day buttons inside.
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the same keys, from the buttons inside.
    <div
      className={cn("flex items-center gap-1", className)}
      data-slot="mini-calendar-days"
      onKeyDown={handleKeyDown}
      ref={root}
      {...rest}
    >
      {calendar.days.length === 0
        ? slotsOf(calendar.size).map((slot) => (
            <span
              aria-hidden="true"
              className="block h-12 w-11 rounded-md"
              data-slot="mini-calendar-placeholder"
              key={slot}
            />
          ))
        : calendar.days.map((date) => (
            <MiniCalendarDayContext.Provider key={keyOf(date)} value={{ date }}>
              {children ?? <MiniCalendarDay />}
            </MiniCalendarDayContext.Provider>
          ))}
    </div>
  );
};

interface MiniCalendarDayProps extends ComponentProps<typeof Button> {
  /** The day this button selects. Inside `MiniCalendarDays`, the day it's rendered for. */
  date?: Date;
}

export const MiniCalendarDay = (props: MiniCalendarDayProps) => {
  const { children, className, date: dateProp, onClick, ...rest } = props;
  const calendar = useMiniCalendar();
  const day = useContext(MiniCalendarDayContext);
  const date = dateProp ?? day?.date ?? new Date(Number.NaN);
  const key = keyOf(date);
  const isSelected = keyOf(calendar.selected) === key;
  const isToday = keyOf(calendar.today) === key;

  return (
    <Button
      aria-current={isToday ? "date" : undefined}
      aria-label={new Intl.DateTimeFormat(calendar.locale, {
        dateStyle: "full",
      }).format(date)}
      aria-pressed={isSelected}
      className={cn(
        "h-12 w-11 flex-col gap-0.5 px-0 py-1 font-normal",
        isToday && !isSelected && "bg-accent text-accent-foreground",
        className
      )}
      data-date={key}
      data-selected={isSelected ? "" : undefined}
      data-slot="mini-calendar-day"
      data-today={isToday ? "" : undefined}
      data-weekend={date.getDay() % 6 === 0 ? "" : undefined}
      onClick={(event) => {
        onClick?.(event);
        calendar.select(date);
      }}
      size="sm"
      tabIndex={key === calendar.tabStop ? 0 : -1}
      variant={isSelected ? "default" : "ghost"}
      {...rest}
    >
      {children ?? (
        <>
          <span
            className={cn(
              "font-medium text-[0.625rem] text-muted-foreground uppercase leading-none",
              isSelected && "text-primary-foreground/75"
            )}
          >
            {new Intl.DateTimeFormat(calendar.locale, {
              month: "short",
            }).format(date)}
          </span>
          <span className="font-semibold text-sm tabular-nums leading-none">
            {date.getDate()}
          </span>
        </>
      )}
    </Button>
  );
};
