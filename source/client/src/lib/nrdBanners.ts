import { isThemeBackgroundAvailable, normalizeIsoDate, THEME_KEYS, type ThemeBackground, type ThemeKey } from "./nrd";

export const bannerFields = ["appearanceDefaultThemeBackgrounds", "appearanceThemeBackgrounds", "appearanceConsultationBackgrounds"] as const;
export const appearanceThemeField = "appearanceTheme";
export const visibilityFields = ["pwaShowPromotions", "pwaShowPriceConsultation"] as const;
export const publicSettingsDocument = "projects/appcodigo-7f245/databases/(default)/documents/config/appSettings";
export function publicSettingsEndpoint(fields: readonly string[]) {
  const query = new URLSearchParams(fields.map(field => ["mask.fieldPaths", field]));
  return `https://firestore.googleapis.com/v1/${publicSettingsDocument}?${query}`;
}
export function bannerFieldsFor(theme: ThemeKey) {
  return [`${bannerFields[0]}.${theme}`, `${bannerFields[1]}.${theme}`, bannerFields[2]];
}

export type Banner = ThemeBackground & { imageScale: number; imageOffsetX: number; imageOffsetY: number; imageStretchX: number; imageStretchY: number };
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const str = (value: unknown) => typeof value === "string" ? value.trim() : "";
const bounded = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

function banner(value: unknown, defaultId = ""): Banner | null {
  const item = record(value);
  const id = defaultId || str(item.id);
  const url = str(item.url);
  if (!id || !/^https?:\/\//.test(url)) return null;
  return {
    id, url, label: str(item.label) || "Fundo personalizado", isActive: item.isActive === true,
    startDate: str(item.startDate), endDate: str(item.endDate),
    imageScale: bounded(item.imageScale, 1, 0.5, 3),
    imageOffsetX: bounded(item.imageOffsetX, 0, -1, 1),
    imageOffsetY: bounded(item.imageOffsetY, 0, -1, 1),
    imageStretchX: bounded(item.imageStretchX, 1, 0.5, 2.5),
    imageStretchY: bounded(item.imageStretchY, 1, 0.5, 2.5),
  };
}

function banners(value: unknown) {
  return Array.isArray(value) ? value.map(item => banner(item)).filter((item): item is Banner => Boolean(item)) : [];
}

export function readBanners(raw: Record<string, unknown>) {
  const defaults: Partial<Record<ThemeKey, Banner>> = {};
  const schedules: Partial<Record<ThemeKey, Banner[]>> = {};
  const defaultConfig = record(raw.appearanceDefaultThemeBackgrounds);
  const scheduleConfig = record(raw.appearanceThemeBackgrounds);
  for (const theme of THEME_KEYS) {
    const current = banner(defaultConfig[theme], `default-${theme}`);
    if (current) defaults[theme] = current;
    schedules[theme] = banners(scheduleConfig[theme]);
  }
  return { defaults, schedules, consultation: banners(raw.appearanceConsultationBackgrounds) };
}

const natal = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" });
export function bannerDate(now = new Date()) {
  const parts = natal.formatToParts(now);
  const part = (key: string) => parts.find(item => item.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function scheduledBanner(items: Banner[], today: string) {
  return items.filter(item => isThemeBackgroundAvailable(item, today))
    .sort((a, b) => (normalizeIsoDate(b.startDate) ?? "").localeCompare(normalizeIsoDate(a.startDate) ?? ""))[0] ?? null;
}

export function heroBanner(settings: ReturnType<typeof readBanners>, theme: ThemeKey, today: string) {
  return scheduledBanner(settings.schedules[theme] ?? [], today) ?? settings.defaults[theme] ?? null;
}

export function bannerUrls(url: string): string[] {
  try {
    const original = new URL(url);
    if (original.protocol !== "https:" && original.protocol !== "http:") return [];
    if (original.hostname === "drive.google.com" || original.hostname === "docs.google.com") {
      const id = original.searchParams.get("id") ?? original.pathname.match(/\/file\/d\/([\w-]+)/)?.[1];
      if (id && /^[\w-]+$/.test(id)) {
        const resource = original.searchParams.get("resourcekey");
        const thumb = `https://drive.google.com/thumbnail?id=${id}&sz=w1600${resource ? `&resourcekey=${encodeURIComponent(resource)}` : ""}`;
        return resource ? [thumb, original.href] : [`https://lh3.googleusercontent.com/d/${id}`, original.href, thumb];
      }
    }
    return [original.href];
  } catch { return []; }
}

export function bannerTransform(item: Banner) {
  return `translate(${item.imageOffsetX * 50}%, ${item.imageOffsetY * 50}%) scale(${item.imageScale}) scaleX(${item.imageStretchX}) scaleY(${item.imageStretchY})`;
}

export function firestoreValue(value: unknown): unknown {
  const item = record(value);
  if ("stringValue" in item) return item.stringValue;
  if ("booleanValue" in item) return item.booleanValue;
  if ("integerValue" in item || "doubleValue" in item) return Number(item.integerValue ?? item.doubleValue);
  if ("arrayValue" in item) {
    const list = record(item.arrayValue).values;
    return Array.isArray(list) ? list.map(firestoreValue) : [];
  }
  if ("mapValue" in item) return Object.fromEntries(Object.entries(record(record(item.mapValue).fields)).map(([key, entry]) => [key, firestoreValue(entry)]));
  return null;
}

export function decodePublicBanners(payload: unknown) {
  const fields = record(record(payload).fields);
  return Object.fromEntries(bannerFields.map(field => [field, firestoreValue(fields[field])]));
}

export function decodePublicVisibility(payload: unknown) {
  const fields = record(record(payload).fields);
  return Object.fromEntries([...visibilityFields, appearanceThemeField].flatMap(field => field in fields ? [[field, firestoreValue(fields[field])]] : []));
}

export function mergeThemeBanners(previous: ReturnType<typeof readBanners>, next: ReturnType<typeof readBanners>, theme: ThemeKey) {
  const defaults = { ...previous.defaults };
  if (next.defaults[theme]) defaults[theme] = next.defaults[theme];
  else delete defaults[theme];
  return { defaults, schedules: { ...previous.schedules, [theme]: next.schedules[theme] ?? [] }, consultation: next.consultation };
}

// Keep the existing cache format so desktop installations can reuse saved themes.
export function bannerSnapshot(settings: ReturnType<typeof readBanners>) {
  return {
    appearanceDefaultThemeBackgrounds: settings.defaults,
    appearanceThemeBackgrounds: settings.schedules,
    appearanceConsultationBackgrounds: settings.consultation,
  };
}
