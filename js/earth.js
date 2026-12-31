// The real earth, painted on the graphics chip: NASA's Blue Marble where it's day, its Black Marble
// (city lights) where it's night, and the air glowing round the edge. One picture for the globe on
// You and for the year film. Null where a phone can't, and the dotted ball in globe.js stands in.

const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `#version 300 es
precision highp float;
uniform vec2 size, mid, turn;   // turn: what faces you, lon and lat in radians
uniform vec3 sun;
uniform float r;
uniform sampler2D day, night;
out vec4 o;
const float PI = 3.14159265;
void main() {
  vec2 q = vec2(gl_FragCoord.x - mid.x, gl_FragCoord.y - (size.y - mid.y)) / r;
  float d2 = dot(q, q), d = sqrt(d2);
  float sl = sin(-turn.x), cl = cos(-turn.x), st = sin(turn.y), ct = cos(turn.y);
  vec3 v = vec3(q, sqrt(max(0., 1. - d2)));
  if (d > 1.) v = vec3(q / d, 0.);
  float y = v.y * ct + v.z * st, b = v.z * ct - v.y * st;
  vec3 n = vec3(v.x * cl - b * sl, y, v.x * sl + b * cl);
  float lit = dot(n, sun);
  float noon = smoothstep(-.14, .22, lit);
  vec3 air = mix(vec3(.12, .22, .62), vec3(.36, .7, 1.), smoothstep(-.3, .4, lit));
  if (d > 1.) { // the air beyond the edge
    float a = exp(-(d - 1.) * 17.) * mix(.28, .85, smoothstep(-.35, .3, lit));
    o = vec4(air * a, a);
    return;
  }
  vec2 uv = vec2(atan(n.x, n.z) / (2. * PI) + .5, .5 - asin(clamp(n.y, -1., 1.)) / PI);
  float lod = max(0., log2(float(textureSize(day, 0).x) / (2. * PI * r)));
  vec3 land = textureLod(day, uv, lod).rgb;
  vec3 town = textureLod(night, uv, lod).rgb;
  float gold = smoothstep(.2, .75, max(town.r, town.g));
  float sea = smoothstep(.02, .12, land.b - max(land.r, land.g * .92));
  vec3 c = pow(land, vec3(.82)) * 1.22;
  c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.28) * (.3 + .85 * max(0., lit));
  vec3 half_ = normalize(sun + vec3(sin(turn.x) * ct, st, cos(turn.x) * ct));
  c += sea * vec3(1., .93, .8) * pow(max(0., dot(n, half_)), 60.) * .4;       // the sun on the water
  vec3 dark = town * vec3(.42, .5, .95) + vec3(1., .74, .38) * gold * 1.25 + vec3(.012, .02, .055);
  c = mix(dark, c, noon);
  c += vec3(1., .42, .16) * exp(-pow((lit + .01) / .07, 2.)) * .08;           // dusk, all the way round
  float rim = pow(1. - v.z, 3.2);
  c += air * rim * mix(.35, 1.05, smoothstep(-.3, .3, lit));
  o = vec4(c, 1.) * smoothstep(1., 1. - 1.6 / r, d);
  float a = exp(-max(0., d - 1.) * 17.) * mix(.28, .85, smoothstep(-.35, .3, lit)) * (1. - o.a);
  o += vec4(air * a, a);
}`;

const picture = async (name) => {
  if (globalThis.createImageBitmap) return createImageBitmap(await fetch(`/earth/${name}.webp`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${name} ${r.status}`)))));
  return new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => i.decode().then(() => ok(i), () => ok(i));
    i.onerror = no;
    i.src = `/earth/${name}.webp`;
  });
};

/** Where the sun is overhead, as a direction from the middle of the earth. */
const toward = ([lon, lat]) => ((lon *= Math.PI / 180), (lat *= Math.PI / 180), [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]);

/**
 * size: "-large" for a day that stays sharp on a ball wider than a phone (its night is lights on black: one size does).
 * → { draw({ w, h, cx, cy, r, lon, lat, sun: [lon, lat] }) → a canvas w by h, end } or null.
 * Sizes in its own pixels; what faces you in degrees.
 */
export async function earth(size = "") {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const pictures = await Promise.all([picture(`day${size}`), picture("night")]).catch(() => null);
  if (!pictures) gl.getExtension("WEBGL_lose_context")?.loseContext(); // its memory back
  if (!pictures || gl.isContextLost()) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(["size", "mid", "turn", "sun", "r", "day", "night"].map((n) => [n, gl.getUniformLocation(prog, n)]));
  pictures.forEach((img, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    img.close?.(); // the chip has it now
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(i ? at.night : at.day, i);
  });
  return {
    draw({ w, h, cx, cy, r, lon, lat, sun }) {
      if (gl.isContextLost()) return null;
      [w, h] = [Math.round(w), Math.round(h)];
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      gl.viewport(0, 0, w, h);
      gl.uniform2f(at.size, w, h);
      gl.uniform2f(at.mid, cx, cy);
      gl.uniform2f(at.turn, (lon * Math.PI) / 180, (lat * Math.PI) / 180);
      gl.uniform3f(at.sun, ...toward(sun));
      gl.uniform1f(at.r, r);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
    end: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
