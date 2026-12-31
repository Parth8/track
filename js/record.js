// A video made on the phone. Nothing is sent anywhere.
//
// Best: every frame is drawn on its own and handed to the phone's encoder (WebCodecs), however long each
// takes, so none is dropped: 1080 by 1920, 60 a second (30 on a slow one), H.264 High. Where a phone has no encoder to give
// a page, the canvas is filmed live instead (MediaRecorder), as well as it can be.

const LIVE = ["video/mp4;codecs=avc1.64002A", "video/mp4;codecs=avc1.4D402A", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
const liveKind = () => (typeof MediaRecorder === "function" && HTMLCanvasElement.prototype.captureStream ? LIVE.find((k) => MediaRecorder.isTypeSupported(k)) || null : null);
export const videoKind = () => typeof VideoEncoder === "function" || !!liveKind();

export const [WIDE, HIGH, FPS] = [1080, 1920, 60];
const RATE = 15e6; // the most it may use a second: moving grain and fine lines need it; still moments take far less
const rateFor = (seconds) => Math.round(Math.min(RATE, 1e9 / seconds)); // about 125 MB at most: it is put together in the phone's memory

/** The best H.264 this phone will make: High, else Main, else Baseline, at the level 1080p60 needs. Null when none. */
async function best(seconds) {
  if (typeof VideoEncoder !== "function") return null;
  for (const hardwareAcceleration of ["prefer-hardware", "no-preference"])
    for (const codec of ["avc1.64002A", "avc1.4D402A", "avc1.42E02A"]) {
      const config = { codec, width: WIDE, height: HIGH, framerate: FPS, bitrate: rateFor(seconds), bitrateMode: "variable", latencyMode: "quality", hardwareAcceleration, avc: { format: "avc" } };
      const ok = await VideoEncoder.isConfigSupported(config).catch(() => null);
      if (ok?.supported) return config;
    }
  return null;
}
/** A moment for the screen to answer a tap. */
const breath = () => new Promise((ok) => setTimeout(ok, 0));

/**
 * canvas: WIDE by HIGH. seconds: how long it lasts. draw(t): puts the moment t on the canvas, and may take
 * its time over it. on(0..1): how far it has got. → the video, or null when signal stopped it.
 */
export async function film(canvas, seconds, draw, { on, signal } = {}) {
  const config = await best(seconds);
  if (!config) return live(canvas, seconds, draw, { on, signal });
  const { ArrayBufferTarget, Muxer } = await import("mp4-muxer");
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, fastStart: "in-memory", video: { codec: "avc", width: WIDE, height: HIGH, frameRate: FPS } });
  let broke = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (broke = e) });
  encoder.configure(config);
  const count = Math.round(seconds * FPS);
  let rested = performance.now();
  const began = rested;
  let step = 1;
  try {
    for (let i = 0; i < count; i += step) {
      // A phone that would need minutes makes every other frame
      if (i === 40 && performance.now() - began > 40 * 55) step = 2;
      if (signal?.aborted) return null;
      if (broke) throw broke;
      await draw(i / FPS);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round((step * 1e6) / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      on?.(i / count);
      // Never far ahead of the encoder: its queue is made of whole pictures
      while (encoder.encodeQueueSize > 6 && !broke) await breath();
      if (performance.now() - rested > 40) (await breath(), (rested = performance.now()));
    }
    await encoder.flush();
    if (broke) throw broke;
    muxer.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

/** Filmed as it plays. */
async function live(canvas, seconds, draw, { on, signal }) {
  const type = liveKind();
  if (!type) throw new Error("no way to make a video");
  await draw(0);
  const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: rateFor(seconds) });
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const ended = new Promise((ok, no) => ((rec.onstop = ok), (rec.onerror = no)));
  rec.start(1000);
  let [t, last] = [0, 0];
  while (t < seconds && !signal?.aborted) {
    const now = await new Promise((ok) => requestAnimationFrame(ok));
    // Behind another app nothing is drawn: hold it rather than film a still
    if (last && now - last > 400) last = 0;
    t += Math.min(80, now - (last || now)) / 1000;
    last = now;
    await draw(Math.min(t, seconds));
    on?.(t / seconds);
  }
  rec.stop();
  await ended;
  return signal?.aborted ? null : new Blob(parts, { type: type.split(";")[0] });
}
