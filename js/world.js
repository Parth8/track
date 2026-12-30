// Land and borders, as the site ships them (data/world.json).

/** data/world.json (whole `unit`ths of a degree: tenths in copies phones saved before it said, each point a step from the last) → [[lon, lat], ...] lines. */
export function decodeWorld(json) {
  const unit = json?.unit > 0 ? json.unit : 10;
  const decode = (flat) => {
    const pts = [];
    let [x, y] = [0, 0];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      x += flat[i];
      y += flat[i + 1];
      pts.push([x / unit, y / unit]);
    }
    return pts;
  };
  const list = (v) => (Array.isArray(v) ? v.filter((l) => Array.isArray(l) && l.length >= 4).map(decode) : []);
  return { land: list(json?.land), borders: list(json?.borders) };
}
