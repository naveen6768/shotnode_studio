// Appearance store (harvested paper/night pattern): one small JSON file decides
// chrome + accent; the shell page reads it pre-paint via the injected value and
// keeps it applied with [data-chrome]/[data-accent] on <html>.
import fs from "node:fs";
import path from "node:path";

export const CHROMES = ["paper", "night", "system"];
export const ACCENTS = ["default", "sunset", "ocean", "mono"];

export function themeFile(userDataDir) {
  return path.join(userDataDir, "theme.json");
}

export function loadTheme(userDataDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(themeFile(userDataDir), 'utf8'));
    return normalize(raw);
  } catch {
    return { chrome: "system", accent: "default" };
  }
}

export function saveTheme(userDataDir, theme) {
  const clean = normalize(theme);
  const file = themeFile(userDataDir);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 1));
  fs.renameSync(tmp, file);
  return clean;
}

function normalize(raw) {
  const chrome = CHROMES.includes(raw?.chrome) ? raw.chrome : "system";
  const accent = ACCENTS.includes(raw?.accent) ? raw.accent : "default";
  return { chrome, accent };
}

/** Resolved (not "system") chrome — for window backgroundColor before first paint. */
export function resolvedChrome(theme, nativeTheme) {
  if (theme.chrome === "system") return nativeTheme.shouldUseDarkColors ? "night" : "paper";
  return theme.chrome;
}

export const BACKGROUND_BY_CHROME = { paper: "#f2f0ed", night: "#201e1b" };
