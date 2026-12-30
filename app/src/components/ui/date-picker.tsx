"use client";

import {
  DatePicker as ArkDatePicker,
  type DateValue,
  parseDate,
  useDatePickerContext,
} from "@ark-ui/react/date-picker";
import { Portal } from "@ark-ui/react/portal";
import {
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
} from "lucide-react";
import type React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

// Built on Ark's date picker, its calendar parts included: this base's
// Calendar has another API, so the date picker brings its own and installs
// without replacing it.

export const useDatePicker = useDatePickerContext;

const DatePickerContext: typeof ArkDatePicker.Context = ArkDatePicker.Context;

const calendarRootClassName = cn(
  "p-2 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(7)] group/calendar bg-background in-data-[slot=card-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent",
  "w-fit"
);

/** The reader's time zone. Without one, zag reads today's date in UTC. */
const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type ArkDatePickerProps = React.ComponentProps<typeof ArkDatePicker.Root>;
type DateValues = NonNullable<ArkDatePickerProps["value"]>;

/** UI SDK's dates: an ISO date (`"2026-11-16"`), a range of two, or `null`. */
export type DatePickerDates = string | [string, string] | null;

interface DatePickerProps
  extends Omit<ArkDatePickerProps, "defaultValue" | "value"> {
  /** The dates at first: Ark's, or UI SDK's ISO text. */
  defaultValue?: DateValues | DatePickerDates;
  /** Whether a day can't be picked, given as an ISO date: Ark's `isDateUnavailable`. */
  unavailable?: (date: string) => boolean;
  /** The dates: Ark's, or UI SDK's ISO text, a range of two, or `null`. */
  value?: DateValues | DatePickerDates;
}

/** UI SDK's ISO dates as Ark's. */
const toDates = (value: DateValues | DatePickerDates | undefined) => {
  if (value === null) {
    return [];
  }
  if (typeof value === "string") {
    return [parseDate(value)];
  }
  return value?.map((each) =>
    typeof each === "string" ? parseDate(each) : each
  );
};

export const DatePicker = (props: DatePickerProps) => {
  const {
    positioning = { placement: "top" },
    lazyMount = true,
    unmountOnExit = true,
    timeZone = localTimeZone(),
    className,
    defaultValue,
    unavailable,
    isDateUnavailable = unavailable
      ? (date: DateValue) => unavailable(date.toString())
      : undefined,
    value,
    ...rest
  } = props;

  return (
    <ArkDatePicker.Root
      className={cn(calendarRootClassName, className)}
      data-slot="date-picker"
      defaultValue={toDates(defaultValue)}
      inline={false}
      isDateUnavailable={isDateUnavailable}
      lazyMount={lazyMount}
      positioning={positioning}
      timeZone={timeZone}
      unmountOnExit={unmountOnExit}
      value={toDates(value)}
      {...rest}
    />
  );
};

export const DatePickerRootProvider = (
  props: React.ComponentProps<typeof ArkDatePicker.RootProvider>
) => {
  const { lazyMount = true, unmountOnExit = true, className, ...rest } = props;

  return (
    <ArkDatePicker.RootProvider
      className={cn(calendarRootClassName, className)}
      data-slot="date-picker"
      lazyMount={lazyMount}
      unmountOnExit={unmountOnExit}
      {...rest}
    />
  );
};

/** The id `DatePickerValue` takes, from the trigger's, for the trigger's name. */
const valueTextId = (triggerId: string | null | undefined) =>
  `${triggerId}-value`;

export const DatePickerTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.Trigger>
) => {
  const {
    className,
    children,
    "aria-labelledby": ariaLabelledBy,
    ...rest
  } = props;
  const datePicker = useDatePickerContext();
  const triggerId = datePicker.getTriggerProps().id;
  // zag's label, Open calendar, would hide the date or the placeholder the
  // button shows: the name is that label (or the one passed in) followed by
  // the `DatePickerValue` inside. Without one, zag's label alone remains.
  const labelledBy = [ariaLabelledBy ?? triggerId, valueTextId(triggerId)]
    .filter(Boolean)
    .join(" ");

  return (
    <ArkDatePicker.Control data-slot="date-picker-control">
      <ArkDatePicker.Trigger
        aria-labelledby={labelledBy}
        className={cn(
          "justify-start",
          "text-left data-placeholder-shown:[&>span]:text-muted-foreground",
          "active:scale-100",
          "[&_svg:not([class*='text-'])]:opacity-64",
          className
        )}
        data-slot="date-picker-trigger"
        {...rest}
      >
        {children}
      </ArkDatePicker.Trigger>
    </ArkDatePicker.Control>
  );
};

type DatePickerInputSize = "sm" | "md" | "lg";

// The control's height for each size, on this base's InputGroup.
const inputGroupSizeClassName: Record<DatePickerInputSize, string> = {
  lg: "h-9",
  md: "",
  sm: "h-7",
};

interface DatePickerInputProps
  extends Omit<React.ComponentProps<typeof ArkDatePicker.Input>, "size"> {
  /**
   * The size of the input.
   *
   * @default "md"
   */
  size?: DatePickerInputSize;
}

export const DatePickerInput = (props: DatePickerInputProps) => {
  const { size = "md", className, ...rest } = props;

  return (
    <ArkDatePicker.Control data-slot="date-picker-control">
      <InputGroup
        className={cn(inputGroupSizeClassName[size], className)}
        data-size={size}
      >
        <ArkDatePicker.Input asChild data-slot="date-picker-input" {...rest}>
          <InputGroupInput />
        </ArkDatePicker.Input>

        <InputGroupAddon align="inline-end">
          <ArkDatePicker.Trigger asChild data-slot="date-picker-trigger">
            <InputGroupButton size="icon-xs" variant="ghost">
              <CalendarIcon aria-hidden className="text-muted-foreground" />
            </InputGroupButton>
          </ArkDatePicker.Trigger>
        </InputGroupAddon>
      </InputGroup>
    </ArkDatePicker.Control>
  );
};

export const DatePickerTimer = (
  props: React.ComponentProps<typeof InputGroupInput>
) => {
  const { className, ...rest } = props;

  return (
    <InputGroup>
      <InputGroupAddon>
        <ClockIcon />
      </InputGroupAddon>
      <InputGroupInput
        className={cn(
          "[&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none",
          className
        )}
        step="1"
        type="time"
        {...rest}
      />
    </InputGroup>
  );
};

export const DatePickerContent = (
  props: React.ComponentProps<typeof ArkDatePicker.Content>
) => {
  // Without children, as UI SDK's, it holds the month: its arrows and its days.
  const {
    className,
    children = (
      <>
        <DatePickerViewControl>
          <DatePickerPrevTrigger />
          <DatePickerViewDate />
          <DatePickerNextTrigger />
        </DatePickerViewControl>
        <DatePickerTable>
          <DatePickerWeekDays />
          <DatePickerTableDays />
        </DatePickerTable>
      </>
    ),
    ...rest
  } = props;

  return (
    <Portal>
      <ArkDatePicker.Positioner data-slot="date-picker-positioner">
        <ArkDatePicker.Content
          className={cn(
            "[--cell-size:--spacing(8)]",
            "z-[calc(50+var(--layer-index,0))]",
            "w-fit min-w-72",
            "p-3",
            "bg-popover",
            "text-popover-foreground",
            "rounded-xl border shadow-lg/5",
            "outline-none",
            "origin-(--transform-origin)",
            "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "data-[state=closed]:animate-out data-[state=open]:animate-in",
            "data-[state=closed]:zoom-out-[98%] data-[state=open]:zoom-in-[98%]",
            "motion-reduce:animate-none!",
            className
          )}
          data-slot="date-picker-content"
          {...rest}
        >
          {children}
        </ArkDatePicker.Content>
      </ArkDatePicker.Positioner>
    </Portal>
  );
};

export const DatePickerValue = (
  props: React.ComponentProps<typeof ArkDatePicker.ValueText>
) => {
  const { className, ...rest } = props;
  const datePicker = useDatePickerContext();

  return (
    <ArkDatePicker.ValueText
      className={cn("font-medium text-sm", className)}
      data-slot="date-picker-value"
      id={valueTextId(datePicker.getTriggerProps().id)}
      {...rest}
    />
  );
};

export const DatePickerPresetTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.PresetTrigger>
) => (
  <ArkDatePicker.PresetTrigger
    data-slot="date-picker-preset-trigger"
    {...props}
  />
);

export const DatePickerLabel = (
  props: React.ComponentProps<typeof ArkDatePicker.Label>
) => (
  <ArkDatePicker.Label
    className="font-medium text-sm"
    data-slot="calendar-label"
    {...props}
  />
);

export const DatePickerClearTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.ClearTrigger>
) => (
  <ArkDatePicker.ClearTrigger data-slot="calendar-clear-trigger" {...props} />
);

export const DatePickerViewDate = (
  props: React.ComponentProps<typeof ArkDatePicker.RangeText>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.RangeText
      className={cn(
        "cn-calendar-caption select-none font-medium text-sm",
        className
      )}
      data-slot="calendar-range-text"
      {...rest}
    />
  );
};

export const DatePickerTodayTrigger = (
  props: React.ComponentProps<typeof Button>
) => {
  const { variant = "outline", size = "lg", ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => {
        const handleSelectToday = () => {
          datePicker.selectToday();
        };

        return (
          <Button
            data-slot="calendar-today-trigger"
            onClick={handleSelectToday}
            size={size}
            variant={variant}
            {...rest}
          >
            Today
          </Button>
        );
      }}
    </DatePickerContext>
  );
};

const selectClassName =
  "h-(--cell-size) w-full min-w-0 appearance-none bg-transparent py-0 ps-1.5 pe-6 font-medium text-sm outline-none";

const selectWrapperClassName =
  "has-focus:border-ring border-input has-focus:ring-ring/50 border has-focus:ring-3 relative inline-flex items-center rounded-(--cell-radius)";

const selectIconClassName =
  "pointer-events-none absolute inset-e-1.5 top-1/2 size-3.5 -translate-y-1/2 select-none text-muted-foreground";

export const DatePickerYearSelect = (
  props: React.ComponentProps<typeof ArkDatePicker.YearSelect>
) => {
  const { className, ...rest } = props;
  const datePicker = useDatePickerContext();

  return (
    <div
      className={cn(selectWrapperClassName, className)}
      data-slot="calendar-year-select-wrapper"
    >
      <select
        className={selectClassName}
        data-slot="calendar-year-select"
        {...datePicker.getYearSelectProps()}
        {...rest}
      >
        {datePicker.getYears().map((year) => (
          <option disabled={year.disabled} key={year.value} value={year.value}>
            {year.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className={selectIconClassName}
        data-slot="calendar-year-select-icon"
      />
    </div>
  );
};

export const DatePickerMonthSelect = (
  props: React.ComponentProps<typeof ArkDatePicker.MonthSelect>
) => {
  const { className, ...rest } = props;
  const datePicker = useDatePickerContext();

  return (
    <div
      className={cn(selectWrapperClassName, className)}
      data-slot="calendar-month-select-wrapper"
    >
      <select
        className={selectClassName}
        data-slot="calendar-month-select"
        {...datePicker.getMonthSelectProps()}
        {...rest}
      >
        {datePicker.getMonths({ format: "short" }).map((month) => (
          <option
            disabled={month.disabled}
            key={month.value}
            value={month.value}
          >
            {month.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className={selectIconClassName}
        data-slot="calendar-month-select-icon"
      />
    </div>
  );
};

export const DatePickerView = (
  props: React.ComponentProps<typeof ArkDatePicker.View>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.View
      className={cn("flex flex-col gap-1", className)}
      data-slot="calendar-view"
      {...rest}
    />
  );
};

export const DatePickerViewTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.ViewTrigger>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkDatePicker.ViewTrigger
      className={cn(
        "h-6 pe-1 ps-1.5 flex select-none items-center gap-1 rounded-(--cell-radius) font-medium text-sm [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
        className
      )}
      data-slot="calendar-view-trigger"
      {...rest}
    >
      {children ?? <DatePickerViewDate />}
    </ArkDatePicker.ViewTrigger>
  );
};

export const DatePickerViewControl = (
  props: React.ComponentProps<typeof ArkDatePicker.ViewControl>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.ViewControl
      className={cn(
        "relative",
        "h-auto w-full",
        "flex items-center gap-1.5",
        className
      )}
      data-slot="calendar-view-control"
      {...rest}
    />
  );
};

export const DatePickerPrevTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.PrevTrigger>
) => (
  <ArkDatePicker.PrevTrigger
    asChild
    data-slot="calendar-prev-trigger"
    {...props}
  >
    <Button
      aria-label="Previous"
      className="me-auto"
      size="icon-sm"
      variant="ghost"
    >
      <ChevronLeftIcon aria-hidden className="rtl:rotate-180" />
    </Button>
  </ArkDatePicker.PrevTrigger>
);

export const DatePickerNextTrigger = (
  props: React.ComponentProps<typeof ArkDatePicker.NextTrigger>
) => (
  <ArkDatePicker.NextTrigger
    asChild
    data-slot="calendar-next-trigger"
    {...props}
  >
    <Button
      aria-label="Next"
      className="ms-auto"
      size="icon-sm"
      variant="ghost"
    >
      <ChevronRightIcon aria-hidden className="rtl:rotate-180" />
    </Button>
  </ArkDatePicker.NextTrigger>
);

export const DatePickerTable = (
  props: React.ComponentProps<typeof ArkDatePicker.Table>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.Table
      className={cn("group", "w-full min-w-60", "border-collapse", className)}
      data-slot="calendar-table"
      {...rest}
    />
  );
};

export const DatePickerTableHead = (
  props: React.ComponentProps<typeof ArkDatePicker.TableHead>
) => <ArkDatePicker.TableHead data-slot="calendar-table-head" {...props} />;

export const DatePickerTableRow = (
  props: React.ComponentProps<typeof ArkDatePicker.TableRow>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.TableRow
      className={cn("mt-2 flex w-full", className)}
      data-slot="calendar-table-row"
      {...rest}
    />
  );
};

export const DatePickerTableHeader = (
  props: React.ComponentProps<typeof ArkDatePicker.TableHeader>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.TableHeader
      className={cn(
        "flex h-(--cell-size) w-full items-center justify-center",
        "select-none rounded-(--cell-radius) font-normal text-[0.8rem] text-muted-foreground",
        className
      )}
      data-slot="calendar-table-header"
      {...rest}
    />
  );
};

export const DatePickerTableBody = (
  props: React.ComponentProps<typeof ArkDatePicker.TableBody>
) => <ArkDatePicker.TableBody data-slot="calendar-table-body" {...props} />;

// The cell's own props go to the cell; the rest (`className`, `ref`…) to the
// day button it renders.
type DatePickerTableCellProps = Pick<
  React.ComponentProps<typeof ArkDatePicker.TableCell>,
  "disabled" | "value" | "visibleRange"
> &
  React.ComponentProps<typeof ArkDatePicker.TableCellTrigger>;

export const DatePickerTableCell = (props: DatePickerTableCellProps) => {
  const { value, visibleRange, disabled, className, onKeyDown, ...rest } =
    props;

  // Each cell is a `role="button"` div, and zag's grid selects on Enter
  // only: Space presses it the way a click does, as on a button.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.key !== " " || event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    event.currentTarget.click();
  };

  return (
    <ArkDatePicker.TableCell
      className={cn(
        "group/day relative",
        "h-(--cell-size) w-full",
        "select-none text-center",
        "[&:first-child[aria-selected=true]_button]:rounded-l-(--cell-radius)",
        "[&:last-child[aria-selected=true]_button]:rounded-r-(--cell-radius)"
      )}
      data-slot="calendar-table-cell"
      disabled={disabled}
      value={value}
      visibleRange={visibleRange}
    >
      <ArkDatePicker.TableCellTrigger
        className={cn(
          "cn-calendar-day-button relative isolate z-10 flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 border-0 font-normal leading-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-focus:relative data-focus:z-10 data-in-range:rounded-none data-range-end:rounded-(--cell-radius) data-range-start:rounded-(--cell-radius) data-range-end:rounded-r-(--cell-radius) data-range-start:rounded-l-(--cell-radius) data-in-range:bg-muted data-range-end:bg-primary data-range-start:bg-primary data-in-range:text-foreground data-outside-range:text-muted-foreground data-range-end:text-primary-foreground data-range-start:text-primary-foreground dark:hover:text-foreground [&>span]:text-xs [&>span]:opacity-70 [&[data-selected]]:bg-primary [&[data-selected]]:text-primary-foreground [&[data-today]:not([data-selected])]:bg-muted [&[data-today]:not([data-selected])]:text-foreground",
          "inline-flex select-none items-center justify-center outline-none",
          "data-disabled:pointer-events-none data-disabled:opacity-50",
          "data-unavailable:pointer-events-none data-unavailable:line-through data-unavailable:opacity-50",
          className
        )}
        data-slot="calendar-table-cell-trigger"
        onKeyDown={handleKeyDown}
        {...rest}
      />
    </ArkDatePicker.TableCell>
  );
};

export const DatePickerWeekNumberHeaderCell = (
  props: React.ComponentProps<typeof ArkDatePicker.WeekNumberHeaderCell>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.WeekNumberHeaderCell
      className={cn(
        "h-(--cell-size) w-full min-w-(--cell-size)",
        "flex items-center justify-center",
        "select-none font-medium text-muted-foreground/64 text-xs",
        className
      )}
      data-slot="calendar-week-number-header-cell"
      {...rest}
    />
  );
};

export const DatePickerWeekNumberCell = (
  props: React.ComponentProps<typeof ArkDatePicker.WeekNumberCell>
) => {
  const { className, ...rest } = props;

  return (
    <ArkDatePicker.WeekNumberCell
      className={cn(
        "h-(--cell-size) w-full min-w-(--cell-size)",
        "flex items-center justify-center",
        "select-none text-muted-foreground text-xs",
        className
      )}
      data-slot="calendar-week-number-cell"
      {...rest}
    />
  );
};

interface DatePickerWeekDaysProps
  extends React.ComponentProps<typeof ArkDatePicker.TableHead> {
  /**
   * Weekday label width. `short` is two letters (`Su`), matching the other
   * calendar bases, or the whole short name where two letters would repeat
   * (Arabic and Hebrew short names share their first two).
   *
   * @default 'short'
   */
  format?: "narrow" | "short" | "long";
}

/** A weekday's header label in the given format (see `DatePickerWeekDaysProps`). */
const weekDayLabel = (
  weekDays: { short: string }[],
  weekDay: { long: string; narrow: string; short: string },
  format: "narrow" | "short" | "long"
) => {
  if (format !== "short") {
    return weekDay[format];
  }
  const initials = new Set(weekDays.map((day) => day.short.slice(0, 2)));

  return initials.size === weekDays.length
    ? weekDay.short.slice(0, 2)
    : weekDay.short;
};

export const DatePickerWeekDays = (props: DatePickerWeekDaysProps) => {
  const { format = "short", ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => (
        <DatePickerTableHead {...rest}>
          <DatePickerTableRow>
            {datePicker.showWeekNumbers ? (
              <DatePickerWeekNumberHeaderCell>
                Wk
              </DatePickerWeekNumberHeaderCell>
            ) : null}
            {datePicker.weekDays.map((weekDay) => (
              <DatePickerTableHeader key={weekDay.short}>
                {weekDayLabel(datePicker.weekDays, weekDay, format)}
              </DatePickerTableHeader>
            ))}
          </DatePickerTableRow>
        </DatePickerTableHead>
      )}
    </DatePickerContext>
  );
};

/**
 * The days a row's week number is read from, for its text and its label.
 * zag numbers a row by the ISO week of its first day, so a row that starts on
 * Sunday would get the week ending on that Sunday. Handed the row from its
 * fourth day on, it numbers the row by its middle day, which always lies in
 * the ISO week holding most of the row.
 */
const weekNumberDays = (week: DateValue[]) => week.slice(3);

export const DatePickerTableDays = (
  props: React.ComponentProps<typeof ArkDatePicker.TableBody>
) => {
  const { tabIndex, ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => (
        <DatePickerTableBody {...rest}>
          {datePicker.weeks.map((week, index) => (
            <DatePickerTableRow
              key={week.map((day) => day.toString()).join("-")}
            >
              {datePicker.showWeekNumbers ? (
                <DatePickerWeekNumberCell
                  week={weekNumberDays(week)}
                  weekIndex={index}
                >
                  {datePicker.getWeekNumber(weekNumberDays(week))}
                </DatePickerWeekNumberCell>
              ) : null}
              {week.map((day) => (
                <DatePickerTableCell
                  key={day.toString()}
                  tabIndex={tabIndex ?? undefined}
                  value={day}
                >
                  {day.day}
                </DatePickerTableCell>
              ))}
            </DatePickerTableRow>
          ))}
        </DatePickerTableBody>
      )}
    </DatePickerContext>
  );
};

interface DatePickerTableNextMonthProps
  extends React.ComponentProps<typeof ArkDatePicker.TableBody> {
  /**
   * The number of months to offset
   *
   * @default 1
   */
  months?: number;
}

export const DatePickerTableNextMonth = (
  props: DatePickerTableNextMonthProps
) => {
  const { months = 1, tabIndex, ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => {
        const offset = datePicker.getOffset({ months });

        return (
          <DatePickerTableBody {...rest}>
            {offset.weeks.map((week) => (
              <DatePickerTableRow
                key={week.map((day) => day.toString()).join("-")}
              >
                {week.map((day) => (
                  <DatePickerTableCell
                    key={day.toString()}
                    tabIndex={tabIndex ?? undefined}
                    value={day}
                    visibleRange={offset.visibleRange}
                  >
                    {day.day}
                  </DatePickerTableCell>
                ))}
              </DatePickerTableRow>
            ))}
          </DatePickerTableBody>
        );
      }}
    </DatePickerContext>
  );
};

interface DatePickerTableMonthsProps
  extends React.ComponentProps<typeof ArkDatePicker.TableBody> {
  /** How many months each row holds. */
  columns?: number;
  /** How month names are written: `short` (`Jan`) or `long` (`January`). */
  format?: "short" | "long";
}

export const DatePickerTableMonths = (props: DatePickerTableMonthsProps) => {
  const { columns = 4, format = "short", ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => (
        <DatePickerTableBody {...rest}>
          {datePicker.getMonthsGrid({ columns, format }).map((months) => (
            <DatePickerTableRow
              key={months.map((month) => month.value).join("-")}
            >
              {months.map((month) => (
                <DatePickerTableCell key={month.value} value={month.value}>
                  {month.label}
                </DatePickerTableCell>
              ))}
            </DatePickerTableRow>
          ))}
        </DatePickerTableBody>
      )}
    </DatePickerContext>
  );
};

interface DatePickerTableYearsProps
  extends React.ComponentProps<typeof ArkDatePicker.TableBody> {
  /** How many years each row holds. */
  columns?: number;
}

export const DatePickerTableYears = (props: DatePickerTableYearsProps) => {
  const { columns = 4, ...rest } = props;

  return (
    <DatePickerContext>
      {(datePicker) => (
        <DatePickerTableBody {...rest}>
          {datePicker.getYearsGrid({ columns }).map((years) => (
            <DatePickerTableRow key={years.map((year) => year.value).join("-")}>
              {years.map((year) => (
                <DatePickerTableCell key={year.value} value={year.value}>
                  {year.label}
                </DatePickerTableCell>
              ))}
            </DatePickerTableRow>
          ))}
        </DatePickerTableBody>
      )}
    </DatePickerContext>
  );
};
