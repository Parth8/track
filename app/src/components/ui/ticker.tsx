"use client";

import { type ComponentProps, createContext, useContext } from "react";
import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  span: createPolymorphic("span"),
};

type TickerDirection = "down" | "flat" | "up";

interface TickerContextValue {
  currency: string;
  locale: string;
}

const TickerContext = createContext<TickerContextValue>({
  currency: "USD",
  locale: "en-US",
});

/** The locale as `Intl` takes it. A malformed tag, such as `en_US`, would throw: it falls back to `en-US`. */
const localeOf = (locale: string) => {
  try {
    return Intl.getCanonicalLocales(locale)[0] ?? "en-US";
  } catch {
    return "en-US";
  }
};

/**
 * A number in the ticker's locale with `decimals` digits after the point,
 * as `Intl` parts: money in its currency, or a percent. A malformed locale
 * falls back to `en-US` and a malformed currency code to `USD`, each on its
 * own, so neither throws while rendering.
 */
const numberParts = (
  value: number,
  context: TickerContextValue,
  options: { decimals: number; percent: boolean; signed: boolean }
) => {
  const locale = localeOf(context.locale);
  const shared = {
    maximumFractionDigits: options.decimals,
    minimumFractionDigits: options.decimals,
    signDisplay: options.signed ? "exceptZero" : "auto",
  } as const;
  if (options.percent) {
    return new Intl.NumberFormat(locale, {
      ...shared,
      style: "percent",
    }).formatToParts(value / 100);
  }
  const money = (currency: string) =>
    new Intl.NumberFormat(locale, {
      ...shared,
      currency,
      style: "currency",
    }).formatToParts(value);
  try {
    return money(context.currency.toUpperCase());
  } catch {
    return money("USD");
  }
};

const textOf = (parts: Intl.NumberFormatPart[]) =>
  parts.map((part) => part.value).join("");

/** From the sign the text shows, so a change that rounds to zero is flat, like its unsigned 0.00. */
const directionOf = (parts: Intl.NumberFormatPart[]): TickerDirection => {
  if (parts.some((part) => part.type === "plusSign")) {
    return "up";
  }
  return parts.some((part) => part.type === "minusSign") ? "down" : "flat";
};

const DIRECTION_CLASS: Record<TickerDirection, string> = {
  down: "text-destructive",
  flat: "text-muted-foreground",
  up: "text-success-foreground",
};

interface TickerProps extends ComponentProps<typeof ark.span> {
  /**
   * The ISO 4217 code prices and money changes are written in. A
   * well-formed code `Intl` doesn't know, such as `BTC`, is written as the
   * code itself; a malformed one falls back to `USD`.
   *
   * @default "USD"
   */
  currency?: string;
  /**
   * The locale numbers are written in. Fixed by default, so the server and
   * the browser write them the same way. A malformed tag falls back to
   * `en-US`.
   *
   * @default "en-US"
   */
  locale?: string;
}

export const Ticker = (props: TickerProps) => {
  const { className, currency = "USD", locale = "en-US", ...rest } = props;

  return (
    <TickerContext.Provider value={{ currency, locale }}>
      <ark.span
        className={cn(
          "inline-flex min-w-0 items-center gap-2 whitespace-nowrap align-middle text-sm",
          "[a&,button&]:cursor-pointer [a&,button&]:rounded-md [a&,button&]:outline-none [a&,button&]:transition-colors",
          "[a&,button&]:hover:bg-muted/60 [a&,button&]:focus-visible:ring-[3px] [a&,button&]:focus-visible:ring-ring/50",
          "motion-reduce:transition-none",
          className
        )}
        data-slot="ticker"
        {...rest}
      />
    </TickerContext.Provider>
  );
};

interface TickerIconProps extends ComponentProps<typeof Avatar> {
  /** The logo's address. Without one, or while it fails, the symbol's first two letters show. */
  src?: string;
  /** The symbol whose letters stand in for the logo. */
  symbol: string;
}

export const TickerIcon = (props: TickerIconProps) => {
  const { className, src, symbol, ...rest } = props;

  return (
    <Avatar
      className={cn("size-7 bg-muted", className)}
      data-slot="ticker-icon"
      {...rest}
    >
      <AvatarImage alt="" className="bg-background" src={src} />
      {/* Hidden like the image's empty alt: the symbol beside it is read already. */}
      <AvatarFallback
        aria-hidden="true"
        className="font-semibold text-[0.625rem] text-muted-foreground"
      >
        {symbol.slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
};

interface TickerSymbolProps extends ComponentProps<"span"> {
  /** The symbol, written in capitals: `btc` shows as BTC. */
  symbol: string;
}

export const TickerSymbol = (props: TickerSymbolProps) => {
  const { className, symbol, ...rest } = props;

  return (
    <span
      className={cn("font-medium text-foreground", className)}
      data-slot="ticker-symbol"
      {...rest}
    >
      {symbol.toUpperCase()}
    </span>
  );
};

interface TickerPriceProps extends ComponentProps<"span"> {
  /**
   * How many digits after the decimal point, always shown: `4` for a coin at
   * 0.1234, `0` for yen.
   *
   * @default 2
   */
  decimals?: number;
  /** The price, written in the ticker's currency and locale. */
  price: number;
}

export const TickerPrice = (props: TickerPriceProps) => {
  const { className, decimals = 2, price, ...rest } = props;
  const context = useContext(TickerContext);
  const formatted = textOf(
    numberParts(price, context, { decimals, percent: false, signed: false })
  );

  return (
    <span
      className={cn("text-muted-foreground tabular-nums", className)}
      data-slot="ticker-price"
      {...rest}
    >
      {/* Keyed by its text: a new price is a new element, which slides in. */}
      {[formatted].map((text) => (
        <span
          className="inline-block starting:opacity-0 transition-[opacity,translate] duration-300 ease-out motion-safe:starting:translate-y-[0.35em]"
          dir="ltr"
          key={text}
        >
          {text}
        </span>
      ))}
    </span>
  );
};

interface TickerPriceChangeProps extends ComponentProps<"span"> {
  /** The change: positive is up, negative is down, and one that rounds to zero is flat. */
  change: number;
  /**
   * How many digits after the decimal point, always shown.
   *
   * @default 2
   */
  decimals?: number;
  /**
   * Whether `change` is a percent (`2.5` is 2.5%) rather than money.
   *
   * @default false
   */
  isPercent?: boolean;
}

export const TickerPriceChange = (props: TickerPriceChangeProps) => {
  const { className, change, decimals = 2, isPercent = false, ...rest } = props;
  const context = useContext(TickerContext);
  const parts = numberParts(change, context, {
    decimals,
    percent: isPercent,
    signed: true,
  });
  const direction = directionOf(parts);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-medium tabular-nums",
        DIRECTION_CLASS[direction],
        className
      )}
      data-direction={direction}
      data-slot="ticker-price-change"
      {...rest}
    >
      <svg
        aria-hidden="true"
        className="size-2.5 shrink-0 fill-current data-[direction=flat]:hidden data-[direction=down]:rotate-180"
        data-direction={direction}
        viewBox="0 0 10 10"
      >
        <path d="M5 1.5 9.5 8.5h-9Z" />
      </svg>
      <span dir="ltr">{textOf(parts)}</span>
    </span>
  );
};
