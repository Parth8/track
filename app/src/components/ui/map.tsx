"use client";

import {
  MinusIcon,
  PlusIcon,
} from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import {
  addMapCamera,
  addMapGeoJSON,
  addMapRoute,
  createMapController,
  type MapAnchor,
  type MapBasemap,
  type MapCirclePaint,
  type MapController,
  type MapCoordinate,
  type MapEngineOptions,
  type MapFeatureEvent,
  type MapFillPaint,
  type MapGeoJSONData,
  type MapInstance,
  type MapLinePaint,
  type MapLngLat,
  type MapOverlay,
  type MapPadding,
  type MapProjection,
  type MapRouteLayer,
  type MapSide,
  type MapSnapshot,
  type MapStyles,
  type MapTheme,
  type MapViewport,
  mapWatchZoomLimit,
  mapZoomBy,
} from "@/lib/map-runtime";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Spinner } from "@/components/ui/spinner";

export type {
  MapAnchor,
  MapBasemap,
  MapCirclePaint,
  MapController,
  MapCoordinate,
  MapEngineOptions,
  MapFeatureEvent,
  MapFillPaint,
  MapGeoJSONData,
  MapGeoJSONFeature,
  MapGeoJSONFeatureCollection,
  MapGeoJSONGeometry,
  MapGeoJSONLineString,
  MapGeoJSONPoint,
  MapGeoJSONPosition,
  MapInstance,
  MapLinePaint,
  MapLngLat,
  MapPadding,
  MapProjection,
  MapSide,
  MapStyles,
  MapTheme,
  MapViewport,
} from "@/lib/map-runtime";

interface MapContextValue {
  controller: MapController | null;
  map: MapInstance | null;
  /** The style has drawn: sources and layers can go on. */
  ready: boolean;
  theme: MapTheme;
}

const MapContext = createContext<MapContextValue>({
  controller: null,
  map: null,
  ready: false,
  theme: "light",
});

/**
 * The map inside `MapView`: `map`, MapLibre's map once it exists (`null`
 * before), `ready` once its style has drawn (and again after each theme's
 * basemap swap), the `theme` its basemap follows, and `controller`, the
 * engine the parts are drawn with (`resolveColor` turns a theme variable
 * into a color MapLibre can paint).
 */
export interface MapViewProps extends ComponentProps<"div"> {
  /** `theme` draws the basemap in your theme's colors (land, water, roads and labels from its background, muted and foreground tokens), through dark mode and preset changes; `original` keeps the style's own colors. @default "theme" */
  basemap?: MapBasemap;
  /** A clear basemap with no tiles, for your own layers on the page's ground. @default false */
  blank?: boolean;
  /** Where the camera starts, when `viewport` isn't given. */
  defaultViewport?: Partial<MapViewport>;
  /** Shows the loading indicator over the map, as while it first draws. @default false */
  loading?: boolean;
  /** Called on a click on the map itself (not on a marker or a popup), with where. */
  onMapClick?: (position: MapLngLat) => void;
  /** Called once the map has drawn, with MapLibre's map. */
  onReady?: (map: MapInstance) => void;
  /** Called on every frame the camera moves. */
  onViewportChange?: (viewport: MapViewport) => void;
  /** Called when the camera comes to rest. */
  onViewportChangeEnd?: (viewport: MapViewport) => void;
  /** MapLibre's own options, such as `minZoom`, `maxBounds` or `cooperativeGestures`. */
  options?: MapEngineOptions;
  /** `mercator` (flat) or `globe`. @default "mercator" */
  projection?: MapProjection;
  /** The basemap for each theme, a style URL or object. CARTO Positron and Dark Matter by default. */
  styles?: MapStyles;
  /** The basemap's theme; followed from the page when not given. */
  theme?: MapTheme;
  /** The camera, held where you say (with `onViewportChange`). */
  viewport?: Partial<MapViewport>;
}

/**
 * A MapLibre map that follows the page's theme. Its markers, popups,
 * layers and controls are its children; they render once the map exists,
 * on the client.
 */
export const MapView = (props: MapViewProps) => {
  const {
    basemap = "theme",
    blank = false,
    children,
    className,
    defaultViewport,
    loading = false,
    onMapClick,
    onReady,
    onViewportChange,
    onViewportChangeEnd,
    options,
    projection,
    styles,
    theme,
    viewport,
    ...rest
  } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const [snapshot, setSnapshot] = useState<MapSnapshot | null>(null);
  const settings = {
    basemap,
    blank,
    defaultViewport,
    onClick: onMapClick,
    onReady,
    onViewportChange,
    onViewportChangeEnd,
    options,
    projection,
    styles,
    theme,
    viewport,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: built once; later props go through `update`.
  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!(root && canvas)) {
      return;
    }
    const next = createMapController(root, canvas, settings, setSnapshot);
    setController(next);
    return () => {
      next.destroy();
      setController(null);
      setSnapshot(null);
    };
  }, []);

  useEffect(() => {
    controller?.update(settings);
  });

  const status = snapshot?.status ?? "loading";
  return (
    <MapContext.Provider
      value={{
        controller,
        map: snapshot?.map ?? null,
        ready: snapshot?.ready ?? false,
        theme: snapshot?.theme ?? "light",
      }}
    >
      <div
        className={cn(
          "relative isolate h-96 w-full overflow-clip bg-muted text-foreground has-[.maplibregl-canvas:focus-visible]:ring-[3px] has-[.maplibregl-canvas:focus-visible]:ring-ring/50",
          className
        )}
        data-slot="map"
        data-state={status}
        {...rest}
        ref={rootRef}
      >
        <div
          className="absolute inset-0 outline-none"
          data-slot="map-canvas"
          ref={canvasRef}
        />
        {snapshot?.map ? children : null}
        {loading || status === "loading" ? (
          <div
            className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/40 backdrop-blur-[2px]"
            data-slot="map-loader"
          >
            <Spinner
              aria-label="Loading map"
              className="size-5 text-muted-foreground motion-reduce:animate-none"
            />
          </div>
        ) : null}
        {status === "error" ? (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-6 text-center text-muted-foreground text-sm"
            data-slot="map-error"
            role="alert"
          >
            The map couldn't load. It needs WebGL2 and a connection to its map
            tiles.
          </div>
        ) : null}
      </div>
    </MapContext.Provider>
  );
};

// =============================================================================
// Markers
// =============================================================================

interface MarkerContextValue {
  draggable: boolean;
  /** A popup is among the marker's parts: its content opens it. */
  hasPopup: boolean;
  /** A tooltip is among the marker's parts: its content is described by it. */
  hasTooltip: boolean;
  label: string | undefined;
  open: boolean;
  overlay: MapOverlay | null;
  popupId: string;
  setOpen: (open: boolean) => void;
  tooltipId: string;
}

const MarkerContext = createContext<MarkerContextValue>({
  draggable: false,
  hasPopup: false,
  hasTooltip: false,
  label: undefined,
  open: false,
  overlay: null,
  popupId: "",
  setOpen: () => undefined,
  tooltipId: "",
});

export interface MapMarkerProps extends ComponentProps<"div"> {
  /** Which point of the marker sits on its coordinate. @default "center" */
  anchor?: MapAnchor;
  /** Whether its popup starts open. @default false */
  defaultOpen?: boolean;
  /** Drag it with a pointer, or move it with the arrow keys once focused. @default false */
  draggable?: boolean;
  /** Its name for assistive tech, such as the place it marks. */
  label?: string;
  /** Where it stands: degrees north (negative for south). */
  latitude: number;
  /** Where it stands: degrees east (negative for west). */
  longitude: number;
  /** Pixels from the anchor, `[x, y]`. */
  offset?: [number, number];
  /** Called when its popup opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Called as a drag moves it. */
  onPositionChange?: (position: MapLngLat) => void;
  /** Called where a drag (or an arrow key) leaves it. */
  onPositionChangeEnd?: (position: MapLngLat) => void;
  /** Whether its popup is open. */
  open?: boolean;
  /** Turns its content, in degrees clockwise, round its anchor: a heading, the way a vehicle faces. */
  rotation?: number;
  /** `map` turns it with the map, as a heading on the ground does; `viewport` keeps it as it is on the screen. @default "viewport" */
  rotationAlignment?: "map" | "viewport";
}

/**
 * Your element on a coordinate, kept there as the map moves and hidden
 * behind the globe. It holds the marker's parts: its content, a tooltip,
 * a popup, a label.
 */
export const MapMarker = (props: MapMarkerProps) => {
  const {
    anchor = "center",
    children,
    className,
    defaultOpen = false,
    draggable = false,
    label,
    latitude,
    longitude,
    offset,
    onOpenChange,
    onPositionChange,
    onPositionChangeEnd,
    open: openProp,
    rotation,
    rotationAlignment = "viewport",
    ...rest
  } = props;
  const context = useContext(MapContext);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [overlay, setOverlay] = useState<MapOverlay | null>(null);
  const [openState, setOpenState] = useState(defaultOpen);
  const [hasPopup, setHasPopup] = useState(false);
  const [hasTooltip, setHasTooltip] = useState(false);
  const open = (openProp ?? openState) && hasPopup;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const settings = {
    anchor,
    draggable,
    latitude,
    longitude,
    offset,
    onDrag: onPositionChange,
    onDragEnd: onPositionChangeEnd,
    rotation,
    rotationAlignment,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: placed once; later props go through `update`.
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const next = context.controller?.addOverlay(element, settings);
    if (!next) {
      return;
    }
    setOverlay(next);
    return () => {
      next.remove();
      setOverlay(null);
    };
  }, [context.controller]);

  useEffect(() => {
    overlay?.update(settings);
  });

  // Which parts it has, read from its own elements, as they come and go.
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const read = () => {
      setHasPopup(
        element.querySelector('[data-slot="map-marker-popup"]') !== null
      );
      setHasTooltip(
        element.querySelector('[data-slot="map-marker-tooltip"]') !== null
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(element, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // An open popup closes on a click on the map, or on Escape, which hands
  // focus back to the marker.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `setOpen` reads the latest props when it runs.
  useEffect(() => {
    const element = ref.current;
    if (!(open && element)) {
      return;
    }
    const close = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.stopPropagation();
      setOpen(false);
      element
        .querySelector<HTMLElement>('[data-slot="map-marker-content"]')
        ?.focus();
    };
    element.addEventListener("keydown", close);
    const stop = context.controller?.onClick(() => setOpen(false));
    return () => {
      element.removeEventListener("keydown", close);
      stop?.();
    };
  }, [open, context.controller]);

  return (
    <MarkerContext.Provider
      value={{
        draggable,
        hasPopup,
        hasTooltip,
        label,
        open,
        overlay,
        popupId: `${id}-popup`,
        setOpen,
        tooltipId: `${id}-tooltip`,
      }}
    >
      <div
        className={cn(
          "group/map-marker invisible absolute top-0 left-0 z-10 hover:z-20 has-focus-visible:z-20 data-[state=open]:z-30 data-dragging:z-30",
          draggable &&
            "cursor-grab touch-none select-none data-dragging:cursor-grabbing",
          className
        )}
        data-slot="map-marker"
        data-state={open ? "open" : "closed"}
        {...rest}
        ref={ref}
      >
        {children}
      </div>
    </MarkerContext.Provider>
  );
};

/** How far each arrow key moves a draggable marker, in pixels (Shift for four times as far). */
const ARROWS: Record<string, [number, number]> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};
const NUDGE = 10;

/**
 * What the marker shows: your element, or a dot in the primary color.
 * It opens the popup on a click or Enter, and moves a draggable marker
 * with the arrow keys. With an `onClick`, Enter and Space call it too.
 */
export const MapMarkerContent = (props: ComponentProps<"div">) => {
  const { children, className, onClick, onKeyDown, ...rest } = props;
  const marker = useContext(MarkerContext);
  // A click handler makes it a control, so the keyboard reaches it as well.
  const interactive =
    marker.hasPopup || marker.draggable || onClick !== undefined;
  // Your handlers run first; `preventDefault()` in one skips the marker's own.
  const toggle = (event: MouseEvent<HTMLDivElement>) => {
    onClick?.(event);
    if (marker.hasPopup && !event.defaultPrevented) {
      marker.setOpen(!marker.open);
    }
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) {
      return;
    }
    if (marker.hasPopup && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      marker.setOpen(!marker.open);
      return;
    }
    if (onClick && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.currentTarget.click();
      return;
    }
    const arrow = ARROWS[event.key];
    if (marker.draggable && arrow) {
      event.preventDefault();
      const step = event.shiftKey ? NUDGE * 4 : NUDGE;
      marker.overlay?.nudge(arrow[0] * step, arrow[1] * step);
    }
  };
  // Values, not a `let` set in branches: where this body runs once (the
  // Svelte and Solid ports), a `let` would miss the popup a marker finds
  // after it mounts.
  const labelRole = marker.label ? "img" : undefined;
  const role = interactive ? "button" : labelRole;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a marker's content is any element; it's a button only when it opens a popup, moves or has a click handler.
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: its handlers act only when it's a button (`role` follows).
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the popup's aria props are set only when it's a button.
    <div
      aria-controls={marker.open ? marker.popupId : undefined}
      aria-describedby={marker.hasTooltip ? marker.tooltipId : undefined}
      aria-expanded={marker.hasPopup ? marker.open : undefined}
      aria-haspopup={marker.hasPopup ? "dialog" : undefined}
      aria-label={marker.label}
      aria-roledescription={marker.draggable ? "draggable marker" : undefined}
      className={cn(
        "relative flex items-center justify-center rounded-full outline-none [rotate:var(--map-marker-rotation)] [transform-origin:var(--map-marker-origin)] focus-visible:ring-[3px] focus-visible:ring-ring/50",
        marker.hasPopup && "cursor-pointer",
        className
      )}
      data-slot="map-marker-content"
      onClick={toggle}
      onKeyDown={keyDown}
      role={role}
      tabIndex={interactive ? 0 : undefined}
      {...rest}
    >
      {children ?? (
        <span
          className="block size-4 rounded-full border-2 border-background bg-primary shadow-md ring-1 ring-foreground/10"
          data-slot="map-marker-dot"
        />
      )}
    </div>
  );
};

/** Where a tooltip or label sits beside the marker: map sides are physical. */
const SIDE: Record<MapSide, string> = {
  bottom: "top-full left-1/2 mt-(--map-offset) -translate-x-1/2",
  left: "top-1/2 right-full mr-(--map-offset) -translate-y-1/2",
  right: "top-1/2 left-full ml-(--map-offset) -translate-y-1/2",
  top: "bottom-full left-1/2 mb-(--map-offset) -translate-x-1/2",
};

export interface MapMarkerLabelProps extends ComponentProps<"div"> {
  /** Under the marker or over it. @default "bottom" */
  position?: "bottom" | "top";
}

/** Text that stays beside the marker, haloed so it reads on any basemap. */
export const MapMarkerLabel = (props: MapMarkerLabelProps) => {
  const { children, className, position = "bottom", ...rest } = props;
  return (
    <div
      className={cn(
        "pointer-events-none absolute w-max max-w-40 text-center font-medium text-[0.6875rem] text-foreground leading-tight [text-shadow:0_0_2px_var(--background),0_0_3px_var(--background),0_0_6px_var(--background)]",
        SIDE[position],
        className
      )}
      data-position={position}
      data-slot="map-marker-label"
      style={{ "--map-offset": "4px" } as CSSProperties}
      {...rest}
    >
      {children}
    </div>
  );
};

/** A popup's surface: the popover's look, placed by the map on the side with room. */
const CONTROLS_POSITION = {
  "bottom-end": "end-2 bottom-9",
  "bottom-start": "start-2 bottom-2",
  "top-end": "end-2 top-2",
  "top-start": "start-2 top-2",
};

export interface MapControlsProps extends ComponentProps<"div"> {
  /** The corner, at the end of the line or its start. @default "bottom-end" */
  position?: keyof typeof CONTROLS_POSITION;
}

/**
 * A corner of buttons over the map. Without children it shows zoom in and
 * zoom out; give it control groups to choose your own.
 */
export const MapControls = (props: MapControlsProps) => {
  const { children, className, position = "bottom-end", ...rest } = props;
  return (
    <div
      className={cn(
        "absolute z-40 flex flex-col gap-2",
        CONTROLS_POSITION[position],
        className
      )}
      data-position={position}
      data-slot="map-controls"
      {...rest}
    >
      {children ?? (
        <MapControlGroup>
          <MapZoomIn />
          <MapZoomOut />
        </MapControlGroup>
      )}
    </div>
  );
};

/** A stack of control buttons that read as one. */
export const MapControlGroup = (props: ComponentProps<typeof ButtonGroup>) => {
  const { className, ...rest } = props;
  return (
    <ButtonGroup
      aria-label="Map controls"
      className={cn("shadow-xs empty:hidden", className)}
      data-slot="map-control-group"
      orientation="vertical"
      {...rest}
    />
  );
};

const CONTROL = "bg-background dark:bg-background dark:hover:bg-muted";

interface ZoomButtonProps extends ComponentProps<typeof Button> {
  direction: "in" | "out";
}

/** A zoom step, turned off at the map's limit. */
const ZoomButton = (props: ZoomButtonProps) => {
  const { className, direction, ...rest } = props;
  const context = useContext(MapContext);
  const [atLimit, setAtLimit] = useState(false);
  useEffect(() => {
    const stop = mapWatchZoomLimit(context.map, direction, setAtLimit);
    return () => stop?.();
  }, [context.map, direction]);
  return (
    <Button
      aria-label={direction === "in" ? "Zoom in" : "Zoom out"}
      className={cn(CONTROL, className)}
      data-slot={direction === "in" ? "map-zoom-in" : "map-zoom-out"}
      disabled={atLimit}
      onClick={() => mapZoomBy(context.map, direction === "in" ? 1 : -1)}
      size="icon-sm"
      variant="outline"
      {...rest}
    >
      {direction === "in" ? (
        <PlusIcon aria-hidden="true" />
      ) : (
        <MinusIcon aria-hidden="true" />
      )}
    </Button>
  );
};

export const MapZoomIn = (props: ComponentProps<typeof Button>) => (
  <ZoomButton direction="in" {...props} />
);

export const MapZoomOut = (props: ComponentProps<typeof Button>) => (
  <ZoomButton direction="out" {...props} />
);

/**
 * A needle that turns and tilts with the map; a click turns it back to
 * north and looks straight down.
 */
interface RouteContextValue {
  coordinates: MapCoordinate[];
  layer: MapRouteLayer | null;
  progress: number | undefined;
}

const RouteContext = createContext<RouteContextValue>({
  coordinates: [],
  layer: null,
  progress: undefined,
});

export interface MapRouteProps {
  /** Raises the route over its siblings and draws it with the `active*` styles. @default false */
  active?: boolean;
  /** The color while `active`; `color` when not given. */
  activeColor?: string;
  /** The dashes while `active`; `dashArray` when not given. */
  activeDashArray?: [number, number];
  /** The opacity while `active`; `opacity` when not given. */
  activeOpacity?: number;
  /** The width while `active`, in pixels; `width` when not given. */
  activeWidth?: number;
  /** A MapLibre layer to draw under, such as the basemap's labels. */
  beforeId?: string;
  /** Its progress line and markers. */
  children?: ReactNode;
  /** Any CSS color, theme variables included. @default "var(--primary)" */
  color?: string;
  /** The route, as `[longitude, latitude]` pairs, from any routing service. */
  coordinates: MapCoordinate[];
  /** `[dash, gap]`, in line widths. */
  dashArray?: [number, number];
  /** Answers the pointer: a pointer cursor, `onRouteClick` and `onHoverChange`. @default false */
  interactive?: boolean;
  /** Called with `true` as the pointer comes onto the line, `false` as it leaves (with `interactive`). */
  onHoverChange?: (hovered: boolean) => void;
  /** Called on a click on the line (with `interactive`). */
  onRouteClick?: () => void;
  /** The line's opacity, from 0 to 1. @default 1 */
  opacity?: number;
  /** How much of the route is done, from 0 to 1: drives `MapRouteProgress` and the `progress` marker. */
  progress?: number;
  /** In pixels. @default 4 */
  width?: number;
}

/** A line along coordinates: a trip, a delivery, a run. */
export const MapRoute = (props: MapRouteProps) => {
  const {
    active = false,
    activeColor,
    activeDashArray,
    activeOpacity,
    activeWidth,
    beforeId,
    children,
    color = "var(--primary)",
    coordinates,
    dashArray,
    interactive = false,
    onHoverChange,
    onRouteClick,
    opacity = 1,
    progress,
    width = 4,
  } = props;
  const context = useContext(MapContext);
  const [layer, setLayer] = useState<MapRouteLayer | null>(null);
  const settings = {
    active,
    beforeId,
    color: active ? (activeColor ?? color) : color,
    coordinates,
    dashArray: active ? (activeDashArray ?? dashArray) : dashArray,
    interactive,
    onClick: onRouteClick,
    onHoverChange,
    opacity: active ? (activeOpacity ?? opacity) : opacity,
    progress,
    width: active ? (activeWidth ?? width) : width,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn once; later props go through `update`.
  useEffect(() => {
    const next = addMapRoute(context.controller, settings);
    if (!next) {
      return;
    }
    setLayer(next);
    return () => {
      next.remove();
      setLayer(null);
    };
  }, [context.controller]);

  useEffect(() => {
    layer?.update(settings);
  });

  return (
    <RouteContext.Provider value={{ coordinates, layer, progress }}>
      {children}
    </RouteContext.Provider>
  );
};

export interface MapGeoJSONProps {
  /** A MapLibre layer to draw under. */
  beforeId?: string;
  /** Paint for the point under the pointer (needs feature ids). */
  circleHoverPaint?: MapCirclePaint;
  /** Points' paint, merged over a primary dot; `false` draws no points. */
  circlePaint?: MapCirclePaint | false;
  /** A FeatureCollection, a Feature, a Geometry, or a URL to fetch one from. */
  data: MapGeoJSONData;
  /** Paint for the polygon under the pointer (needs feature ids). */
  fillHoverPaint?: MapFillPaint;
  /** Polygons' paint, merged over a light primary tint; `false` draws no fill. */
  fillPaint?: MapFillPaint | false;
  /** Answers the pointer. @default true with `onFeatureClick` or `onFeatureHover` */
  interactive?: boolean;
  /** Paint for the line or the outline under the pointer (needs feature ids). */
  lineHoverPaint?: MapLinePaint;
  /** Lines' and outlines' paint, merged over a primary hairline; `false` draws none. */
  linePaint?: MapLinePaint | false;
  /** Called with the feature clicked, and where. */
  onFeatureClick?: (event: MapFeatureEvent) => void;
  /** Called as the feature under the pointer changes; `null` when it leaves them. */
  onFeatureHover?: (event: MapFeatureEvent | null) => void;
  /** The property that is each feature's id, for hover and stable events. */
  promoteId?: string;
}

/**
 * Any GeoJSON: polygons filled and outlined, lines drawn, points as dots,
 * each feature answering the pointer. Colors may be theme variables.
 */
export const MapGeoJSON = (props: MapGeoJSONProps) => {
  const {
    beforeId,
    circleHoverPaint,
    circlePaint,
    data,
    fillHoverPaint,
    fillPaint,
    interactive,
    lineHoverPaint,
    linePaint,
    onFeatureClick,
    onFeatureHover,
    promoteId,
  } = props;
  const context = useContext(MapContext);
  const [layer, setLayer] = useState<ReturnType<typeof addMapGeoJSON>>(null);
  const settings = {
    beforeId,
    circleHoverPaint,
    circlePaint,
    data,
    fillHoverPaint,
    fillPaint,
    interactive: interactive ?? Boolean(onFeatureClick || onFeatureHover),
    lineHoverPaint,
    linePaint,
    onFeatureClick,
    onFeatureHover,
    promoteId,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn once; later props go through `update`.
  useEffect(() => {
    const next = addMapGeoJSON(context.controller, settings);
    if (!next) {
      return;
    }
    setLayer(next);
    return () => {
      next.remove();
      setLayer(null);
    };
  }, [context.controller]);

  useEffect(() => {
    layer?.update(settings);
  });

  return <span data-slot="map-geojson" hidden />;
};

export interface MapCameraProps {
  /** Rotation, in degrees clockwise from north. */
  bearing?: number;
  /** Frames these corners, `[[west, south], [east, north]]`, instead of `center` and `zoom`. */
  bounds?: [MapCoordinate, MapCoordinate];
  /** Where it looks, as `[longitude, latitude]`. */
  center?: MapCoordinate;
  /** How long a flight to a new aim takes, in ms; none where motion is reduced. @default 1200 */
  duration?: number;
  /** The closest it comes when framing `bounds`, and how close it looks at `bounds` round a single point. */
  maxZoom?: number;
  /** Room round what it frames, in pixels: a number, or one per side (for a panel over the map), with `start` and `end` following the direction (RTL) or `left` and `right`. @default 48 */
  padding?: MapPadding;
  /** Tilt, in degrees from looking straight down. */
  pitch?: number;
  /** Change it to fly to the same aim again, as when the place already chosen is pressed after the map was moved. */
  revision?: number | string;
  /** How close it is. */
  zoom?: number;
}

/**
 * Aims the camera: it starts where this says, and flies to each new aim
 * after (the place picked in a list, the matches of a filter). The
 * visitor's own pans and zooms stay until the aim changes.
 */
export const MapCamera = (props: MapCameraProps) => {
  const {
    bearing,
    bounds,
    center,
    duration = 1200,
    maxZoom,
    padding = 48,
    pitch,
    revision,
    zoom,
  } = props;
  const context = useContext(MapContext);
  const [camera, setCamera] = useState<ReturnType<typeof addMapCamera>>(null);
  const settings = {
    bearing,
    bounds,
    center,
    duration,
    maxZoom,
    padding,
    pitch,
    revision,
    zoom,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: aimed once; later props go through `update`.
  useEffect(() => {
    const next = addMapCamera(context.controller, settings);
    if (!next) {
      return;
    }
    setCamera(next);
    return () => {
      next.remove();
      setCamera(null);
    };
  }, [context.controller]);

  useEffect(() => {
    camera?.update(settings);
  });

  return <span data-slot="map-camera" hidden />;
};
