// When to look for a new version, and what to believe of the answer. Pure functions.

export const VERSION_URL = "https://raw.githubusercontent.com/clockworksfr/herdr-layout/main/mods/clockworks-side/VERSION";
const HOUR = 3600000;

// settings.json with the "Check for updates now" switch back off, and not a character more changed.
// Null when it isn't on.
export function switchedOff(text) {
  if (typeof text !== "string") return null;
  const off = text.replace(/("check_updates"\s*:\s*)true\b/g, "$1false");
  return off === text ? null : off;
}

export const DAY = 24 * HOUR;
export const LONGEST = 32; // characters: a version needs 14 at most

// "1.2.3" and nothing else, or null. Whatever else a file or the network says is dropped here.
export function parseVersion(text) {
  if (typeof text !== "string" || text.length > LONGEST) return null;
  return /^((?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3}))(?:\r?\n)?$/.exec(text)?.[1] ?? null;
}

export function isNewer(a, b) {
  const [x, y] = [a, b].map(v => parseVersion(v)?.split(".").map(Number));
  if (!x || !y) return false;
  const i = x.findIndex((n, at) => n !== y[at]);
  return i >= 0 && x[i] > y[i];
}

// What is remembered between checks, in shared state: { version, at, fails, skipped }.
export function readState(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const count = n => Number.isFinite(n) && n > 0 ? n : 0;
  return { version: parseVersion(s.version), at: count(s.at), fails: Math.floor(count(s.fails)), skipped: parseVersion(s.skipped) };
}

// Once a day; after a failure 1h, 2h, 4h… up to a day. A date in the future: the clock was changed.
export function isDue({ at, fails }, now) {
  return !at || at > now || now - at >= (fails ? Math.min(DAY, HOUR * 2 ** Math.min(fails - 1, 10)) : DAY);
}

// The version to announce, or null.
export function announced({ version, skipped }, installed) {
  return isNewer(version, installed) && !(skipped && !isNewer(version, skipped)) ? version : null;
}

export const shellQuote = text => `'${text.replace(/'/g, "'\\''")}'`;
