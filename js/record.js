// A video made on the phone, from whatever a canvas shows. Nothing is sent anywhere.

const KINDS = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
export const videoKind = () => (typeof MediaRecorder === "function" && HTMLCanvasElement.prototype.captureStream ? KINDS.find((k) => MediaRecorder.isTypeSupported(k)) || null : null);

/** Whatever play() draws on canvas c while it runs, as a video. Null when it was stopped (play says false). */
export async function filmed(c, play) {
  const type = videoKind();
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 });
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const ended = new Promise((ok, no) => ((rec.onstop = ok), (rec.onerror = no)));
  // Behind another app nothing is drawn: hold it rather than film a still
  const away = () => (document.hidden ? rec.state === "recording" && rec.pause() : rec.state === "paused" && rec.resume());
  document.addEventListener("visibilitychange", away);
  rec.start(1000);
  const whole = await play();
  document.removeEventListener("visibilitychange", away);
  rec.stop();
  await ended;
  return whole ? new Blob(parts, { type: type.split(";")[0] }) : null;
}
