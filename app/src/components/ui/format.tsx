"use client";

import type React from "react";

// Intl.NumberFormat has no binary units (kibibyte, …), so like Ark's
// Format.Byte the binary system only changes the base.
const byteUnits = [
  "byte",
  "kilobyte",
  "megabyte",
  "gigabyte",
  "terabyte",
] as const;

const formatByteValue = (
  value: number,
  unitDisplay: Intl.NumberFormatOptions["unitDisplay"] = "short",
  unitSystem: "binary" | "decimal" = "decimal"
) => {
  const base = unitSystem === "binary" ? 1024 : 1000;
  let index = 0;
  let next = value;
  while (next >= base && index < byteUnits.length - 1) {
    next /= base;
    index += 1;
  }
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: index === 0 ? 0 : 1,
    style: "unit",
    unit: byteUnits[index],
    unitDisplay,
  }).format(next);
};

export const FormatByte = (
  props: {
    unitDisplay?: Intl.NumberFormatOptions["unitDisplay"];
    unitSystem?: "binary" | "decimal";
    value: number;
  } & React.ComponentProps<"span">
) => {
  const {
    unitDisplay = "short",
    unitSystem = "decimal",
    value,
    ...rest
  } = props;

  return (
    <span data-slot="format-byte" {...rest}>
      {formatByteValue(value, unitDisplay, unitSystem)}
    </span>
  );
};

export const FormatNumber = (
  props: Intl.NumberFormatOptions & {
    value: number;
  } & React.ComponentProps<"span">
) => {
  const { value, className, style, ...options } = props;
  const formatOptions: Intl.NumberFormatOptions = { ...options };
  if (style) {
    formatOptions.style = style;
  }

  return (
    <span className={className} data-slot="format-number">
      {new Intl.NumberFormat(undefined, formatOptions).format(value)}
    </span>
  );
};

const relativeUnit = (seconds: number) => {
  const abs = Math.abs(seconds);
  if (abs < 60) {
    return ["second", Math.round(seconds)] as const;
  }
  if (abs < 3600) {
    return ["minute", Math.round(seconds / 60)] as const;
  }
  if (abs < 86_400) {
    return ["hour", Math.round(seconds / 3600)] as const;
  }
  if (abs < 2_592_000) {
    return ["day", Math.round(seconds / 86_400)] as const;
  }
  if (abs < 31_536_000) {
    return ["month", Math.round(seconds / 2_592_000)] as const;
  }
  return ["year", Math.round(seconds / 31_536_000)] as const;
};

export const FormatRelativeTime = (
  props: {
    /**
     * How the unit is written: `long` (`3 months ago`), `short` (`3 mo. ago`)
     * or `narrow`.
     */
    style?: Intl.RelativeTimeFormatStyle;
    value: Date | number;
  } & React.ComponentProps<"span">
) => {
  const { style = "long", value, ...rest } = props;
  const date = value instanceof Date ? value : new Date(value);
  const [unit, amount] = relativeUnit((date.getTime() - Date.now()) / 1000);

  return (
    <span data-slot="format-relative-time" {...rest}>
      {new Intl.RelativeTimeFormat(undefined, {
        numeric: "auto",
        style,
      }).format(amount, unit)}
    </span>
  );
};
