"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

interface HighlightProps extends Omit<ComponentProps<"span">, "children"> {
  /** Whether matching ignores letter case. */
  ignoreCase?: boolean;
  /** The word or words to highlight in `text`. */
  query: string | readonly string[];
  /** The text to show, with each match marked. */
  text: string;
}

const termsOf = (query: string | readonly string[]) =>
  (Array.isArray(query) ? query : [query]).filter((term) => term.length > 0);

export const useHighlight = (props: {
  ignoreCase?: boolean;
  query: string | readonly string[];
  text: string;
}) => {
  const { ignoreCase = false, query, text } = props;
  const terms = termsOf(query);
  if (terms.length === 0) {
    return [{ match: false, text }];
  }
  const source = terms
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const parts = text.split(new RegExp(`(${source})`, ignoreCase ? "ig" : "g"));
  const matches = (part: string) =>
    terms.some((term) =>
      ignoreCase ? part.toLowerCase() === term.toLowerCase() : part === term
    );

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({ match: matches(part), text: part }));
};

export const Highlight = (props: HighlightProps) => {
  const { className, ignoreCase, query, text, ...rest } = props;
  const chunks = useHighlight({ ignoreCase, query, text });
  let offset = 0;

  return chunks.map((chunk) => {
    const key = `${offset}:${chunk.text}`;
    offset += chunk.text.length;

    if (chunk.match) {
      return (
        <mark
          className={cn(
            "bg-primary/20",
            "text-primary",
            "rounded-md px-1",
            "box-decoration-clone",
            className
          )}
          data-slot="highlight"
          key={key}
          {...rest}
        >
          {chunk.text}
        </mark>
      );
    }

    return <span key={key}>{chunk.text}</span>;
  });
};
