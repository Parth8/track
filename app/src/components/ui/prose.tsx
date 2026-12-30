"use client";

import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  div: createPolymorphic("div"),
};

export const Prose = (props: React.ComponentProps<typeof ark.div>) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn("typeset typeset-docs mx-auto max-w-[37em]", className)}
      data-slot="prose"
      {...rest}
    />
  );
};
