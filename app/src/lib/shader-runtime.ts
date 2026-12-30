import type { Effect, Frame, Gpu, ShaderSource, Surface } from "vgpu";

/**
 * Runs WGSL fragment shaders on WebGPU (vgpu) for the shader components.
 * Framework-free: React, Vue, Svelte and Solid all install this file as is.
 *
 * - vgpu, and its WGSL preparer (`@vgpu/wgsl`), load on the first mount,
 *   never with the page. Each shader's WGSL is prepared once (parsed and
 *   reflected, about a millisecond) and shared by every mount of it.
 * - Every shader on the page shares one GPU device and one frame loop.
 * - A shader animates only while it's on screen. With reduced motion it
 *   draws one still frame.
 * - Without WebGPU, the root keeps its CSS background (`data-state` is
 *   "unsupported").
 *
 * A shader's WGSL declares `struct Params { resolution: vec2f, time: f32,
 * … }` at `@group(0) @binding(0) var<uniform> u`, and `fs_main`. The
 * runtime also fills `pointer: vec2f`, `pointer_active: f32` (eases 0–1
 * while the pointer is over it) and `pixel_ratio: f32` when declared.
 * Resolution and pointer are in device pixels from the top left, like
 * `@builtin(position)`; `pixel_ratio` is device pixels per CSS pixel.
 * Colours are sRGB in 0–1, and each is also set on the root as
 * `--shader-<field>` (underscores as dashes) for the CSS still.
 */

export interface ShaderOptions {
  /** `Params` fields that are colours (`vec3f`), as any CSS colour. */
  colors?: Record<string, string | undefined>;
  /** The WGSL source. */
  fragment: string;
  /** Whether `u.pointer` follows the pointer (it eases; touch is ignored). */
  interactive?: boolean;
  /** Holds the current frame. */
  paused?: boolean;
  /** Render scale, 0.25–1, of the device pixels (capped at 2×). */
  quality?: number;
  /** Time scale: 1 is normal speed, 0 holds the frame. */
  speed?: number;
  /** The moment (s) drawn first, and the only one with reduced motion. */
  still?: number;
  /** A fixed moment (s): draw it and don't animate. */
  time?: number;
  /** The shader's own `Params` fields. */
  uniforms?: Record<string, number | readonly number[]>;
}

export interface ShaderHandle {
  destroy: () => void;
}

type Vgpu = typeof import("vgpu");
type Rgb = [number, number, number];

interface Shared {
  gpu: Gpu;
  /** WGSL text as the shader source vgpu runs (`prepareShader`). */
  prepare: (wgsl: string) => ShaderSource;
  vgpu: Vgpu;
}

interface Instance {
  dispose: () => void;
  draw: (frame: Frame) => void;
  dropping: boolean;
  fragment: string;
  handle: ShaderHandle;
  inView: boolean;
  refresh: () => void;
  retheme: () => void;
  update: (options: ShaderOptions) => void;
}

const reduced = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// One device per page, loaded on first use; null without WebGPU.
let shared: Promise<Shared | null> | null = null;
const acquire = () => {
  shared ??= (async () => {
    if (!("gpu" in navigator)) {
      return null;
    }
    try {
      const [vgpu, { prepareShader }] = await Promise.all([
        import("vgpu"),
        import("@vgpu/wgsl/prepare"),
      ]);
      return { gpu: await vgpu.init(), prepare: prepareShader, vgpu };
    } catch {
      return null;
    }
  })();
  return shared;
};

// Each WGSL source prepared once: the same shader mounted twice shares it.
const prepared = new Map<string, ShaderSource>();
const shaderOf = (context: Shared, fragment: string) => {
  let source = prepared.get(fragment);
  if (!source) {
    source = context.prepare(fragment);
    prepared.set(fragment, source);
  }
  return source;
};

// Every animating shader, drawn by one loop.
const running = new Set<Instance>();
let loop: { stop: () => void } | null = null;
const sync = (context: Shared) => {
  if (running.size > 0 && !loop) {
    loop = context.vgpu.frameLoop(context.gpu, (frame) => {
      for (const instance of running) {
        instance.draw(frame);
      }
    });
  } else if (running.size === 0 && loop) {
    loop.stop();
    loop = null;
  }
};

// One observer each for the page: on screen or not, resized (a held frame
// must redraw: vgpu only resizes inside a frame), and theme switches.
const byRoot = new WeakMap<Element, Instance>();
const mounted = new Set<Instance>();
let io: IntersectionObserver | null = null;
let ro: ResizeObserver | null = null;
let themes: MutationObserver | null = null;
const watch = (root: Element, instance: Instance) => {
  io ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const found = byRoot.get(entry.target);
      if (found) {
        found.inView = entry.isIntersecting;
        found.refresh();
      }
    }
  });
  ro ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      byRoot.get(entry.target)?.refresh();
    }
  });
  themes ??= new MutationObserver(() => {
    for (const each of mounted) {
      each.retheme();
    }
  });
  byRoot.set(root, instance);
  mounted.add(instance);
  io.observe(root);
  ro.observe(root);
  themes.observe(document.documentElement, {
    attributeFilter: ["class", "style", "data-theme"],
  });
};

/** Any CSS colour (vars, oklch, color-mix) as sRGB 0–1, resolved on `el`. */
const rgbOf = (el: HTMLElement, css: string): Rgb => {
  el.style.color = css;
  const computed = getComputedStyle(el).color;
  el.style.color = "";
  const probe = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (!probe) {
    return [0, 0, 0];
  }
  probe.fillStyle = computed;
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
};

const rgbAll = (el: HTMLElement, colors: ShaderOptions["colors"]) => {
  const out: Record<string, Rgb> = {};
  for (const [name, css] of Object.entries(colors ?? {})) {
    if (css) {
      out[name] = rgbOf(el, css);
    }
  }
  return out;
};

const PARAMS = /struct\s+Params\s*\{([^}]*)\}/;
const FIELD = /(\w+)\s*:/g;

/** The fields the shader's `Params` declares: only those are set. */
const fieldsOf = (fragment: string) =>
  new Set(
    [...(fragment.match(PARAMS)?.[1] ?? "").matchAll(FIELD)].map(
      (match) => match[1] ?? ""
    )
  );

/** Colour props as CSS variables on the root, for the CSS still. */
const exposeColors = (root: HTMLElement, colors: ShaderOptions["colors"]) => {
  for (const [name, css] of Object.entries(colors ?? {})) {
    const property = `--shader-${name.replaceAll("_", "-")}`;
    if (css) {
      root.style.setProperty(property, css);
    } else {
      root.style.removeProperty(property);
    }
  }
};

const byCanvas = new WeakMap<HTMLCanvasElement, Instance>();

const start = (
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  first: ShaderOptions
): Instance => {
  let options = first;
  let context: Shared | null = null;
  let surface: Surface | null = null;
  let effect: Effect | null = null;
  let colors = rgbAll(canvas, first.colors);
  let [clock, last, ratio] = [first.still ?? 0, 0, 1];
  const fields = fieldsOf(first.fragment);
  const scaleOf = (quality: number | undefined) =>
    Math.min(Math.max(quality ?? 1, 0.25), 1);
  let scale = scaleOf(first.quality);
  exposeColors(root, first.colors);
  const pointer = { active: 0, tx: -1, ty: -1, x: -1, y: -1 };
  const off = new AbortController();
  const state = (value: string) => {
    root.dataset["state"] = value;
  };

  const animating = () =>
    options.time === undefined &&
    !options.paused &&
    (options.speed ?? 1) !== 0 &&
    !reduced() &&
    instance.inView;

  const now = () => {
    if (options.time !== undefined) {
      return options.time;
    }
    return reduced() ? (options.still ?? 0) : clock;
  };

  // The uniforms, every field, with the pointer eased toward its target
  // (the centre when it's away).
  const values = () => {
    const [w, h] = surface?.size ?? [1, 1];
    const [tx, ty] = pointer.tx < 0 ? [w / 2, h / 2] : [pointer.tx, pointer.ty];
    // At first, and while an effect is still invisible (entering), jump to
    // the pointer: easing from the centre would draw it part-way across.
    if (pointer.x < 0 || (pointer.tx >= 0 && pointer.active < 0.02)) {
      [pointer.x, pointer.y] = [tx, ty];
    }
    pointer.x += (tx - pointer.x) * 0.12;
    pointer.y += (ty - pointer.y) * 0.12;
    pointer.active += ((pointer.tx < 0 ? 0 : 1) - pointer.active) * 0.12;
    const all: Record<string, unknown> = {
      ...options.uniforms,
      ...colors,
      pixel_ratio: ratio,
      pointer: [pointer.x, pointer.y],
      pointer_active: pointer.active,
      resolution: [w, h],
      time: now(),
    };
    return Object.fromEntries(
      Object.entries(all).filter(([name]) => fields.has(name))
    );
  };

  // One frame, after the current one: vgpu resizes surfaces inside a
  // frame, and a frame can't open another.
  let queued = false;
  const drawSoon = (ready: Shared) => {
    if (queued) {
      return;
    }
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (surface && effect && !running.has(instance)) {
        ready.vgpu.frame(ready.gpu, (frame) => instance.draw(frame));
      }
    });
  };

  // The canvas as a vgpu surface at the screen's pixel ratio (capped at 2)
  // times `quality`; it redraws on resize.
  const mountSurface = (ready: Shared) => {
    ratio = Math.min(devicePixelRatio || 1, 2) * scale;
    const made = ready.vgpu.surface(ready.gpu, canvas, { dpr: ratio });
    surface = made;
    made.onResize(() => instance.refresh());
    return made;
  };

  const fail = (error: unknown) => {
    console.warn("[shader]", error);
    instance.dispose();
    state("unsupported");
  };

  const instance: Instance = {
    dispose: () => {
      running.delete(instance);
      mounted.delete(instance);
      if (context) {
        sync(context);
      }
      io?.unobserve(root);
      ro?.unobserve(root);
      byCanvas.delete(canvas);
      off.abort();
      effect?.dispose();
      surface?.dispose();
      [surface, effect, context] = [null, null, null];
    },
    draw: (frame) => {
      if (!(surface && effect)) {
        return;
      }
      const t = performance.now();
      if (running.has(instance)) {
        const dt = Math.min(t - (last || t), 100) / 1000;
        clock += dt * (options.speed ?? 1);
      }
      last = t;
      try {
        effect.set({ u: values() });
        frame.pass(surface, effect);
      } catch (error) {
        fail(error);
      }
    },
    dropping: false,
    fragment: first.fragment,
    handle: {
      // Let go at the end of the task: a re-run right after keeps it.
      destroy: () => {
        instance.dropping = true;
        queueMicrotask(() => {
          if (instance.dropping) {
            instance.dispose();
          }
        });
      },
    },
    inView: false,
    // Animate while it should; otherwise draw one frame (the still, a fixed
    // time, a new colour or size while held).
    refresh: () => {
      const ready = context;
      if (!(ready && surface && effect)) {
        return;
      }
      if (animating()) {
        if (!running.has(instance)) {
          last = 0;
          running.add(instance);
        }
      } else {
        running.delete(instance);
        drawSoon(ready);
      }
      sync(ready);
      state(animating() ? "live" : "still");
    },
    retheme: () => {
      colors = rgbAll(canvas, options.colors);
      instance.refresh();
    },
    update: (next) => {
      options = next;
      colors = rgbAll(canvas, next.colors);
      exposeColors(root, next.colors);
      if (scaleOf(next.quality) !== scale && context && surface) {
        scale = scaleOf(next.quality);
        surface.dispose();
        surface = null;
        mountSurface(context);
      }
      instance.refresh();
    },
  };

  const move = (event: PointerEvent) => {
    if (!options.interactive || event.pointerType === "touch") {
      return;
    }
    const box = root.getBoundingClientRect();
    const [w, h] = surface?.size ?? [box.width, box.height];
    pointer.tx = ((event.clientX - box.left) / box.width) * w;
    pointer.ty = ((event.clientY - box.top) / box.height) * h;
  };
  const leave = () => {
    pointer.tx = -1;
  };
  root.addEventListener("pointermove", move, { signal: off.signal });
  root.addEventListener("pointerleave", leave, { signal: off.signal });

  state("loading");
  acquire().then(async (found) => {
    if (off.signal.aborted) {
      return;
    }
    if (!found) {
      state("unsupported");
      return;
    }
    context = found;
    try {
      const made = mountSurface(found);
      effect = found.vgpu.effect(found.gpu, shaderOf(found, options.fragment), {
        label: root.dataset["slot"] ?? "shader",
        set: { u: values() },
      });
      await effect.compile({ colors: [made.format] });
    } catch (error) {
      fail(error);
      return;
    }
    if (!off.signal.aborted) {
      watch(root, instance);
    }
  });

  return instance;
};

/**
 * Mounts a shader on `canvas` (inside `root`), or updates the one already
 * there: calling it again with new options never restarts it, unless the
 * WGSL changed. `destroy` lets go at the end of the current task.
 */
export const mountShader = (
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  options: ShaderOptions
): ShaderHandle => {
  const existing = byCanvas.get(canvas);
  if (existing && existing.fragment === options.fragment) {
    existing.dropping = false;
    existing.update(options);
    return existing.handle;
  }
  existing?.dispose();
  const instance = start(root, canvas, options);
  byCanvas.set(canvas, instance);
  return instance.handle;
};
