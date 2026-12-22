// Simpel rate-limiting pr. IP i hukommelsen (nulstilles ved kolde starter), samme princip som api/chords.js.
export function createLimiter(max, windowMs = 60_000) {
  const hits = new Map(); // ip -> {count, windowStart}
  return (req) => {
    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
    const now = Date.now();
    const rec = hits.get(ip);
    if (!rec || now - rec.windowStart >= windowMs) {
      if (hits.size > 5000) hits.clear();
      hits.set(ip, { count: 1, windowStart: now });
      return false;
    }
    rec.count += 1;
    return rec.count > max;
  };
}
