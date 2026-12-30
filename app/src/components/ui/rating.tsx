"use client";

import {
  RatingGroup as ArkRatingGroup,
  useRatingGroupContext,
} from "@ark-ui/react/rating-group";
import { StarIcon } from "lucide-react";
import React from "react";
import { cn } from "@/lib/utils";

export const useRating = useRatingGroupContext;

/** Each star's accessible name, singular for the first. */
const ratingValueText = (index: number) =>
  index === 1 ? "1 star" : `${index} stars`;

/**
 * The stars draw whole and half steps only: any other decimal would fill the
 * star it falls in completely (4.3 as five stars), so a score is held and shown
 * at the nearest half.
 */
const toHalfStep = (score: number | undefined) =>
  score === undefined ? score : Math.round(score * 2) / 2;

/**
 * Whether a star holds the score. zag also marks the first star checked while
 * there is no score, to keep it in the tab order, which a screen reader would
 * announce as a score of one.
 */
const holdsScore = (score: number, index: number) =>
  score > 0 && Math.ceil(score) === index;

interface RatingProps extends React.ComponentProps<typeof ArkRatingGroup.Root> {
  /** Names a star's score, as Ark's `translations.ratingValueText` does: "3 of 5 stars". */
  getValueLabel?: (value: number, max: number) => string;
  /**
   * The icon to use for the rating.
   *
   * @default <StarIcon />
   */
  icon?: React.ReactNode;
  /** How many stars, as Ark's `count`. */
  max?: number;
  /** The smallest change: `0.5` takes half stars, as Ark's `allowHalf`. */
  step?: number;
}

export const Rating = (props: RatingProps) => {
  const {
    icon = <StarIcon />,
    step,
    allowHalf = step !== undefined && step < 1,
    max,
    count = max ?? 5,
    defaultValue,
    getValueLabel,
    value,
    translations: given,
    "aria-label": ariaLabel,
    className,
    ...rest
  } = props;
  const translations = getValueLabel
    ? {
        ratingValueText: (index: number) => getValueLabel(index, count),
        ...given,
      }
    : given;

  return (
    <ArkRatingGroup.Root
      allowHalf={allowHalf}
      className={cn(
        "**:data-[slot=rating-item-indicator]:size-6",
        "text-warning",
        className
      )}
      count={count}
      data-slot="rating"
      defaultValue={toHalfStep(defaultValue)}
      translations={{ ratingValueText, ...translations }}
      value={toHalfStep(value)}
      {...rest}
    >
      {/* The control is the radiogroup, so the group's `aria-label` goes on it. */}
      <ArkRatingGroup.Control
        aria-label={ariaLabel}
        className="inline-flex items-center gap-1"
        data-slot="rating-control"
      >
        <ArkRatingGroup.Context>
          {({ items, value: score }) =>
            items.map((item) => (
              <RatingItem
                aria-checked={holdsScore(score, item)}
                index={item}
                key={item}
              >
                <ArkRatingGroup.ItemContext>
                  {({ half, highlighted }) => (
                    <span
                      className={cn(
                        "relative inline-flex",
                        "**:data-fg:text-current **:data-fg:[clip-path:inset(0_0_0_0)]",
                        "[&[data-half]_[data-fg]]:[clip-path:inset(0_50%_0_0)]",
                        "[&:not([data-highlighted])_[data-fg]]:[clip-path:inset(0_100%_0_0)]",
                        "[&_svg]:absolute [&_svg]:inset-0 [&_svg]:size-full [&_svg]:text-current"
                      )}
                      data-half={half ? "" : undefined}
                      data-highlighted={highlighted ? "" : undefined}
                      data-slot="rating-item-indicator"
                    >
                      {React.cloneElement(
                        icon as React.ReactElement,
                        {
                          "data-bg": "",
                        } as React.ComponentProps<"svg">
                      )}

                      {React.cloneElement(
                        icon as React.ReactElement,
                        {
                          "data-fg": "",
                          fill: "currentColor",
                        } as React.ComponentProps<"svg">
                      )}
                    </span>
                  )}
                </ArkRatingGroup.ItemContext>
              </RatingItem>
            ))
          }
        </ArkRatingGroup.Context>

        <ArkRatingGroup.HiddenInput />
      </ArkRatingGroup.Control>
    </ArkRatingGroup.Root>
  );
};

export const RatingItem = (
  props: React.ComponentProps<typeof ArkRatingGroup.Item>
) => {
  const { className, ...rest } = props;

  return (
    <ArkRatingGroup.Item
      className={cn(
        "inline-flex items-center justify-center",
        "rounded-md",
        "not-[[data-disabled],[data-readonly]]:cursor-pointer",
        "data-disabled:opacity-64 data-disabled:grayscale",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-current focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        className
      )}
      data-slot="rating-item"
      {...rest}
    />
  );
};
