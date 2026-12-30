"use client";

import { ark } from "@ark-ui/react/factory";
import { Portal } from "@ark-ui/react/portal";
import { ScrollArea as ArkScrollArea } from "@ark-ui/react/scroll-area";
import {
  Tour as ArkTour,
  type TourStepDetails,
  type UseTourProps,
  type UseTourReturn,
  useTour,
} from "@ark-ui/react/tour";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// The tour's body, header and footer are laid out as a dialog's are, on
// Ark's tour: this base's Dialog isn't Ark's, so nothing here imports it.
const tourOverlayClassName = "data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs fixed inset-0 isolate z-50";

interface DialogBodyProps extends React.ComponentProps<typeof ark.div> {
  /**
   * Add a fade effect to the scroll area
   *
   * @default false
   */
  scrollFade?: boolean;
}

const DialogBody = (props: DialogBodyProps) => {
  const { scrollFade = false, className, ...rest } = props;

  return (
    <ScrollArea className="min-h-0 flex-1" scrollFade={scrollFade}>
      <ark.div
        className={cn(
          "p-(--space)",
          "in-[[data-slot=dialog-content]:has([data-slot=dialog-header])]:pt-0",
          "in-[[data-slot=dialog-content]:has([data-slot=dialog-footer]:not(.border-t))]:pb-1",
          className
        )}
        data-slot="dialog-body"
        {...rest}
      />
    </ScrollArea>
  );
};

const ScrollArea = (
  props: React.ComponentProps<typeof ArkScrollArea.Root> & {
    scrollFade?: boolean;
  }
) => {
  const { scrollFade = false, className, children, ...rest } = props;

  return (
    <ArkScrollArea.Root
      className={cn(
        "cn-scroll-area relative size-full min-h-0 overflow-hidden [--fade-size:1.5rem]",
        className
      )}
      data-slot="scroll-area"
      {...rest}
    >
      <ArkScrollArea.Viewport
        className={cn(
          "not-data-scope:outline-none not-data-scope:transition-[color,box-shadow] not-data-scope:focus-visible:outline-1 not-data-scope:focus-visible:ring-[3px] not-data-scope:focus-visible:ring-ring/50 scrollbar-none h-full rounded-[inherit] outline-none",
          scrollFade && [
            "data-overflow-y:not-data-at-top:mask-t-from-[calc(100%-var(--fade-size))]",
            "data-overflow-y:not-data-at-bottom:mask-b-from-[calc(100%-var(--fade-size))]",
            "transition-shadow motion-reduce:transition-none!",
          ]
        )}
        data-slot="scroll-area-viewport"
      >
        <ArkScrollArea.Content data-slot="scroll-area-content">
          {children}
        </ArkScrollArea.Content>
      </ArkScrollArea.Viewport>
      <ScrollAreaScrollbar orientation="vertical" />
      <ScrollAreaScrollbar orientation="horizontal" />
      <ArkScrollArea.Corner data-slot="scroll-area-corner" />
    </ArkScrollArea.Root>
  );
};

const ScrollAreaScrollbar = (
  props: React.ComponentProps<typeof ArkScrollArea.Scrollbar>
) => {
  const { orientation, className, ...rest } = props;
  const vertical = orientation !== "horizontal";

  return (
    <ArkScrollArea.Scrollbar
      className={cn(
        "data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-vertical:h-full data-vertical:w-2.5 data-vertical:border-s data-vertical:border-s-transparent group/scrollbar flex touch-none select-none bg-transparent",
        "opacity-0 transition-opacity delay-300",
        "data-hover:opacity-100 data-hover:delay-0 data-hover:duration-100",
        "data-scrolling:opacity-100 data-scrolling:delay-0 data-scrolling:duration-100",
        vertical
          ? "w-2 flex-col data-[orientation=vertical]:in-[[data-slot=scroll-area]:not([data-overflow-y])]:hidden"
          : "h-2 data-[orientation=horizontal]:in-[[data-slot=scroll-area]:not([data-overflow-x])]:hidden",
        "motion-reduce:transition-none!",
        className
      )}
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      {...rest}
    >
      <ArkScrollArea.Thumb
        className={cn(
          "not-data-scope:bg-border relative shrink-0 rounded-full bg-foreground/8",
          "transition-[width,height,background-color] duration-150 ease-out",
          "group-hover/scrollbar:bg-foreground/12 data-hover:bg-foreground/12",
          vertical
            ? "mx-auto my-0.5 w-1 group-hover/scrollbar:w-1.5 data-hover:w-1.5"
            : "mx-0.5 my-auto h-1 group-hover/scrollbar:h-1.5 data-hover:h-1.5",
          "motion-reduce:transition-none!"
        )}
        data-slot="scroll-area-thumb"
      />
    </ArkScrollArea.Scrollbar>
  );
};

interface DialogHeaderProps extends React.ComponentProps<typeof ark.div> {
  /**
   * The description of the step
   */
  description?: string;
  /**
   * The title of the step
   */
  title?: string;
}

const DialogHeader = (props: DialogHeaderProps) => {
  const { className, title, description, children, ...rest } = props;

  return (
    <ark.div
      className={cn("gap-2 flex flex-col", className)}
      data-slot="dialog-header"
      {...rest}
    >
      {!!title && (
        <ArkTour.Title className="text-base leading-none font-medium font-heading">
          {title}
        </ArkTour.Title>
      )}
      {!!description && (
        <ArkTour.Description className="text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3">
          {description}
        </ArkTour.Description>
      )}
      {!title && typeof children === "string" ? (
        <ArkTour.Title className="text-base leading-none font-medium font-heading">
          {children}
        </ArkTour.Title>
      ) : (
        children
      )}
    </ark.div>
  );
};

interface DialogFooterProps extends React.ComponentProps<typeof ark.div> {
  /**
   * Show a close button in the footer
   *
   * @default false
   */
  showCloseButton?: boolean;
}

const DialogFooter = (props: DialogFooterProps) => {
  const { className, showCloseButton = false, children, ...rest } = props;

  return (
    <ark.div
      className={cn(
        "bg-muted/50 -mx-4 -mb-4 rounded-b-xl border-t p-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      data-slot="dialog-footer"
      {...rest}
    >
      {children}
      {!!showCloseButton && (
        <ArkTour.CloseTrigger asChild>
          <Button variant="outline">Close</Button>
        </ArkTour.CloseTrigger>
      )}
    </ark.div>
  );
};

export type TourStepType = TourStepDetails;

/*
 * UI SDK's steps, on Ark's tour: a step sits on a `side` of its target,
 * lined up by `align`, and its target can be a selector or an element as
 * well as a function. A step without a target is a dialog.
 */

/** What a step lights up: an element, a CSS selector, or a function that finds it. */
export type TourStepTarget =
  | string
  | HTMLElement
  | (() => HTMLElement | null | undefined);

/** Moves a step's action or effect can make. */
export interface TourStepControls {
  close: () => void;
  goTo: (id: string) => void;
  next: () => void;
  previous: () => void;
  skip: () => void;
}

/** A button a step shows in `TourActions`. */
export interface TourStepAction {
  action:
    | "next"
    | "previous"
    | "close"
    | "skip"
    | ((controls: TourStepControls) => void);
  label: string;
}

/** What a step's `effect` gets. */
export interface TourStepEffectUtilities
  extends Omit<TourStepControls, "previous" | "skip"> {
  show: () => void;
  target: () => HTMLElement | null;
  update: (patch: Partial<Omit<TourStep, "effect" | "id">>) => void;
}

/** One step of the tour, as UI SDK writes it. */
export interface TourStep {
  actions?: TourStepAction[];
  align?: "start" | "center" | "end";
  alignOffset?: number;
  backdrop?: boolean;
  description?: React.ReactNode;
  effect?: (utilities: TourStepEffectUtilities) => (() => void) | undefined;
  id: string;
  side?: "top" | "bottom" | "left" | "right";
  sideOffset?: number;
  target?: TourStepTarget;
  title?: React.ReactNode;
}

const ACTIONS = {
  close: "dismiss",
  next: "next",
  previous: "prev",
  skip: "skip",
} as const;

const targetOf = (target: TourStepTarget | undefined) => {
  if (target === undefined) {
    return;
  }
  if (typeof target === "string") {
    return () => document.querySelector<HTMLElement>(target);
  }
  if (typeof target === "function") {
    return () => target() ?? null;
  }
  return () => target;
};

/** A UI SDK step as Ark's. Ark's steps, which name their `type`, pass as they are. */
const arkStepOf = (step: TourStep | TourStepDetails): TourStepDetails => {
  if ("type" in step || "placement" in step) {
    return step as TourStepDetails;
  }
  const own = step as TourStep;
  const target = targetOf(own.target);
  const side = own.side ?? "bottom";
  const placement =
    own.align === undefined || own.align === "center"
      ? side
      : (`${side}-${own.align}` as const);
  return {
    actions: own.actions?.map((each) => ({
      action:
        typeof each.action === "function"
          ? (map) =>
              (each.action as (controls: TourStepControls) => void)({
                close: map.dismiss,
                goTo: map.goto,
                next: map.next,
                previous: map.prev,
                skip: map.skip,
              })
          : ACTIONS[each.action],
      label: each.label,
    })),
    backdrop: own.backdrop,
    description: own.description,
    effect: own.effect
      ? (args) =>
          own.effect?.({
            close: args.dismiss,
            goTo: args.goto,
            next: args.next,
            show: args.show,
            target: () => args.target?.() ?? null,
            update: (patch) => args.update(patch as Partial<TourStepDetails>),
          })
      : undefined,
    id: own.id,
    offset:
      own.sideOffset === undefined && own.alignOffset === undefined
        ? undefined
        : { crossAxis: own.alignOffset, mainAxis: own.sideOffset },
    placement: target ? placement : "center",
    target,
    title: own.title,
    type: target ? "tooltip" : "dialog",
  };
};

interface TourProviderProps {
  /**
   * The function to start the tour
   */
  handleStart: () => void;
  /**
   * The tour instance
   */
  tour: UseTourReturn;
}

const TourProvider = React.createContext<TourProviderProps>(
  {} as TourProviderProps
);

interface TourProps
  extends Omit<React.ComponentProps<typeof ArkTour.Root>, "tour">,
    // `id` stays Ark's own: an `id` set to undefined would replace the one
    // `useTour` makes, and every tour on the page would share its parts' ids.
    Omit<UseTourProps, "id" | "steps"> {
  /**
   * The steps to display in the tour
   *
   * @default []
   */
  steps: TourStepDetails[] | TourStep[];
}

export const Tour = (props: TourProps) => {
  // The tour's own options go to the machine (`useTour`): `Tour.Root` takes
  // only the presence props (`lazyMount`, `unmountOnExit`, …) and drops the rest.
  const {
    steps = [],
    lazyMount = true,
    unmountOnExit = true,
    closeOnEscape,
    closeOnInteractOutside,
    ids,
    keyboardNavigation,
    onFocusOutside,
    onInteractOutside,
    onPointerDownOutside,
    onStatusChange,
    onStepChange,
    onStepsChange,
    preventInteraction,
    spotlightOffset,
    spotlightRadius,
    stepId,
    translations,
    ...rest
  } = props;

  // Ark's steps as given; UI SDK's, made Ark's once per list.
  const arkSteps = React.useMemo(
    () => (steps as (TourStep | TourStepDetails)[]).map(arkStepOf),
    [steps]
  );
  const tour = useTour({
    closeOnEscape,
    closeOnInteractOutside,
    ids,
    keyboardNavigation,
    onFocusOutside,
    onInteractOutside,
    onPointerDownOutside,
    onStatusChange,
    onStepChange,
    onStepsChange,
    preventInteraction,
    spotlightOffset,
    spotlightRadius,
    stepId,
    steps: arkSteps,
    translations,
  });

  const handleStart = React.useCallback(() => {
    tour.start();
  }, [tour]);

  return (
    <TourProvider.Provider value={{ handleStart, tour }}>
      <ArkTour.Root
        data-slot="tour"
        lazyMount={lazyMount}
        tour={tour}
        unmountOnExit={unmountOnExit}
        {...rest}
      />
    </TourProvider.Provider>
  );
};

interface TourTriggerProps extends React.ComponentProps<typeof ark.button> {}

export const TourTrigger = (props: TourTriggerProps) => {
  const { onClick, ...rest } = props;

  const { handleStart } = useTourContext();

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    handleStart();
  };

  return (
    <ark.button
      data-slot="tour-trigger"
      type="button"
      {...rest}
      onClick={handleClick}
    />
  );
};

export const TourActionTrigger = (
  props: React.ComponentProps<typeof ArkTour.ActionTrigger>
) => <ArkTour.ActionTrigger data-slot="tour-action-trigger" {...props} />;

export const TourOverlay = (
  props: React.ComponentProps<typeof ArkTour.Backdrop>
) => {
  const { className, ...rest } = props;

  return (
    <ArkTour.Backdrop
      className={cn(tourOverlayClassName, "duration-initial", className)}
      data-slot="tour-overlay"
      {...rest}
    />
  );
};
export const TourPositioner = (
  props: React.ComponentProps<typeof ArkTour.Positioner>
) => {
  const { className, ...rest } = props;

  return (
    <ArkTour.Positioner
      className={cn(
        "z-50 [--tour-z-index:50]",
        "data-[type=dialog]:fixed data-[type=dialog]:inset-0",
        "data-[type=dialog]:flex data-[type=dialog]:items-center data-[type=dialog]:justify-center",
        "data-[type=tooltip]:absolute",
        // zag positions tooltip steps only. A floating step sits in the
        // viewport's corner or side that its `placement` names (`bottom-end`
        // unless the step sets another), and the page around it stays usable.
        "data-[type=floating]:pointer-events-none data-[type=floating]:fixed data-[type=floating]:inset-4 data-[type=floating]:flex data-[type=floating]:*:pointer-events-auto",
        "data-[type=floating]:items-center data-[type=floating]:justify-center",
        "data-[type=floating]:data-[placement^=top]:items-start data-[type=floating]:data-[placement^=bottom]:items-end",
        "data-[type=floating]:data-[placement^=left]:justify-start data-[type=floating]:data-[placement^=right]:justify-end",
        "data-[type=floating]:data-[placement=bottom-start]:justify-start data-[type=floating]:data-[placement=top-start]:justify-start",
        "data-[type=floating]:data-[placement=bottom-end]:justify-end data-[type=floating]:data-[placement=top-end]:justify-end",
        "data-[type=floating]:data-[placement=left-start]:items-start data-[type=floating]:data-[placement=right-start]:items-start",
        "data-[type=floating]:data-[placement=left-end]:items-end data-[type=floating]:data-[placement=right-end]:items-end",
        className
      )}
      data-slot="tour-positioner"
      {...rest}
    />
  );
};

interface TourContentProps
  extends React.ComponentProps<typeof ArkTour.Content> {
  /**
   * Show close button at the top right corner
   *
   * @default true
   */
  showCloseButton?: boolean;
}

export const TourContent = (props: TourContentProps) => {
  const { showCloseButton = true, className, children, ...rest } = props;

  return (
    <Portal>
      <TourOverlay />
      <TourPositioner>
        <ArkTour.Content
          className={cn(
            // The panel's padding: the header and footer are a dialog's, and
            // a dialog's skin pads its content, not them.
            "p-(--space) [--space:--spacing(4)]",
            "z-[calc(50+var(--layer-index,0))]",
            "relative",
            "w-[min(100%,24rem)] max-w-md",
            "flex flex-col gap-4",
            "bg-background",
            "rounded-lg border shadow-lg",
            "focus:outline-none focus:ring-0",
            "data-[state=closed]:animate-out data-[state=open]:animate-in",
            "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
            "data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95",
            "motion-reduce:animate-none!",
            className
          )}
          data-slot="tour-content"
          {...rest}
        >
          {children}

          {!!showCloseButton && (
            <TourClose asChild className="absolute end-4 top-4">
              <Button
                className="size-8 border-none opacity-70 hover:opacity-100"
                size="icon-sm"
                variant="ghost"
              >
                <X aria-hidden="true" />

                <span className="sr-only">Close</span>
              </Button>
            </TourClose>
          )}
        </ArkTour.Content>
      </TourPositioner>

      <TourSpotlight />
    </Portal>
  );
};

export const TourBody = (props: React.ComponentProps<typeof DialogBody>) => {
  const { className, ...rest } = props;

  // `TourContent` already pads the panel by `--space`.
  return (
    <DialogBody
      className={cn("p-0", className)}
      data-slot="tour-body"
      {...rest}
    />
  );
};

export const TourSpotlight = (
  props: React.ComponentProps<typeof ArkTour.Spotlight>
) => (
  <ArkTour.Spotlight
    className="z-50 border-2 border-primary"
    data-slot="tour-spotlight"
    {...props}
  />
);

export const TourHeader = (
  props: React.ComponentProps<typeof DialogHeader>
) => <DialogHeader data-slot="tour-header" {...props} />;

export const TourTitle = (
  props: React.ComponentProps<typeof ArkTour.Title>
) => {
  const { className, ...rest } = props;

  const { tour } = useTourContext();

  return (
    <ArkTour.Title
      className={cn(
        "font-semibold text-base leading-none tracking-tight",
        className
      )}
      data-slot="tour-title"
      {...rest}
    >
      {tour.step?.title}
    </ArkTour.Title>
  );
};

export const TourDescription = (
  props: React.ComponentProps<typeof ArkTour.Description>
) => {
  const { className, ...rest } = props;

  const { tour } = useTourContext();

  return (
    <ArkTour.Description
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="tour-description"
      {...rest}
    >
      {tour.step?.description}
    </ArkTour.Description>
  );
};

export const TourProgressText = (
  props: React.ComponentProps<typeof ArkTour.ProgressText>
) => {
  const { className, ...rest } = props;

  const { tour } = useTourContext();

  return (
    <ArkTour.ProgressText
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="tour-progress-text"
      {...rest}
    >
      {tour.getProgressText()}
    </ArkTour.ProgressText>
  );
};

export const TourClose = (
  props: React.ComponentProps<typeof ArkTour.CloseTrigger>
) => <ArkTour.CloseTrigger data-slot="tour-close-trigger" {...props} />;

// A skin may bleed a dialog's footer to the panel's edges, by its own
// padding (Nova's `-mx-4 -mb-4`): here the bleed and the footer's inset follow
// `--space`, so a footer meets the edges at any `--space`, in every skin.
const tourFooterClassName =
  "-mx-(--space) -mb-(--space) px-(--space) pb-(--space)";

export const TourFooter = (
  props: React.ComponentProps<typeof DialogFooter>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkTour.Control {...rest} asChild>
      <DialogFooter
        className={cn(tourFooterClassName, className)}
        data-slot="tour-control"
      >
        {children}
      </DialogFooter>
    </ArkTour.Control>
  );
};

export const TourActions = (
  props: React.ComponentProps<typeof DialogFooter>
) => {
  const { className, ...rest } = props;

  const { tour } = useTourContext();

  const actions = tour.step?.actions ?? [];

  if (actions.length === 0) {
    return null;
  }

  return (
    <ArkTour.Control {...rest} asChild>
      <DialogFooter
        className={cn(tourFooterClassName, "flex flex-wrap gap-2", className)}
        data-slot="tour-actions"
      >
        {actions.map((action) => (
          <TourActionTrigger
            action={action}
            // zag names each button by its job ("next step", "close tour"),
            // whatever it reads; the name a person hears is what they see.
            aria-label={action.label}
            asChild
            key={action.label}
          >
            <Button
              size="sm"
              variant={
                action.action === "dismiss" || action.action === "prev"
                  ? "outline"
                  : "default"
              }
            >
              {action.action === "prev" && <ChevronLeft />}
              {action.label}
              {action.action === "next" && <ChevronRight />}
            </Button>
          </TourActionTrigger>
        ))}
      </DialogFooter>
    </ArkTour.Control>
  );
};
export const TourPreviousStep = (
  props: Omit<React.ComponentProps<typeof TourActionTrigger>, "action">
) => {
  const { ...rest } = props;

  const { tour } = useTourContext();

  const prevAction = React.useMemo(
    () => tour.step?.actions?.find((action) => action.action === "prev"),
    [tour]
  );

  if (!prevAction) {
    return null;
  }

  return (
    <TourActionTrigger
      aria-label={prevAction.label}
      data-slot="tour-previous-step"
      {...rest}
      action={prevAction}
      asChild
    >
      <Button size="sm" variant="outline">
        <ChevronLeft />
        {prevAction.label}
      </Button>
    </TourActionTrigger>
  );
};

export const TourNextStep = (
  props: Omit<React.ComponentProps<typeof TourActionTrigger>, "action">
) => {
  const { ...rest } = props;

  const { tour } = useTourContext();

  const action = React.useMemo(
    () =>
      tour.step?.actions?.find(
        (a) => a.action === "next" || a.action === "dismiss"
      ),
    [tour]
  );

  const actionType = React.useMemo(() => action?.action, [action]);

  if (!action) {
    return null;
  }

  return (
    <TourActionTrigger
      aria-label={action.label}
      data-slot="tour-next-step"
      {...rest}
      action={action}
      asChild
    >
      <Button size="sm">
        {action.label}

        {actionType === "next" && <ChevronRight />}
      </Button>
    </TourActionTrigger>
  );
};

export const useTourContext = () => {
  const context = React.use(TourProvider);

  if (!context) {
    throw new Error("useTour must be used within a TourProvider");
  }

  return context;
};
