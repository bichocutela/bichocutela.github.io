const seasonPriority = ["christmas", "new_year", "carnival", "easter", "mothers_day", "sao_joao", "fathers_day", "summer"] as const;
type Season = (typeof seasonPriority)[number];
export type LauncherIcon = Season | "multicolor" | "multicolor_glass";
type Period = { theme: Season; startDate: string; endDate: string };
type LauncherSettings = {
  theme: LauncherIcon;
  startDate: string;
  endDate: string;
  calendarEnabled?: boolean;
  calendar?: Period[];
  revision: number;
};
export const launcherFallback: LauncherIcon = "multicolor_glass";
export const defaultLauncherSettings: LauncherSettings = { theme: "multicolor", startDate: "", endDate: "", revision: 0 };

const seasonSet = new Set<string>(seasonPriority);
const allowedThemes = new Set<string>(["multicolor", launcherFallback, ...seasonPriority]);
const numericRevision = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const trimmed = (value: unknown) => typeof value === "string" ? value.trim() : "";
const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function readPeriods(raw: unknown): Period[] | null {
  if (!Array.isArray(raw) || raw.length > seasonPriority.length) return null;
  const used = new Set<string>();
  const periods: Period[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const { theme, startDate, endDate } = entry;
    if (typeof theme !== "string" || !seasonSet.has(theme) || used.has(theme)
      || typeof startDate !== "string" || typeof endDate !== "string" || !validDate(startDate) || !validDate(endDate) || startDate > endDate) return null;
    used.add(theme);
    periods.push({ theme: theme as Season, startDate, endDate });
  }
  return periods;
}

/** Same public config/appSettings contract as the Android launcher. Invalid revisions leave the last good config in place. */
export function readLauncherSettings(raw: Record<string, unknown>): LauncherSettings | null {
  const theme = trimmed(raw.launcherIconTheme).toLowerCase();
  const manualRevision = numericRevision(raw.launcherIconRevision);
  const calendarRevision = numericRevision(raw.launcherIconCalendarRevision);
  const calendarFlag = raw.launcherIconCalendarEnabled;
  const calendar = raw.launcherIconCalendar == null ? undefined : readPeriods(raw.launcherIconCalendar);
  if (calendar === null) return null;
  return {
    theme: allowedThemes.has(theme) ? theme as LauncherIcon : "multicolor",
    startDate: trimmed(raw.launcherIconStartDate),
    endDate: trimmed(raw.launcherIconEndDate),
    calendarEnabled: typeof calendarFlag === "boolean" ? calendarFlag && calendarRevision >= manualRevision : undefined,
    calendar,
    revision: Math.max(manualRevision, calendarRevision, numericRevision(raw.launcherIconFitRevision)),
  };
}

const natalDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" });
function dateKey(format: Intl.DateTimeFormat, now: Date) {
  const parts = format.formatToParts(now);
  const part = (key: string) => parts.find(item => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
const localDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
const d = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
const move = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const iso = (date: Date) => date.toISOString().slice(0, 10);
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const q = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - q - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return d(year, Math.floor(n / 31), n % 31 + 1);
}
function defaultPeriods(year: number): Period[] {
  const easterSunday = easter(year), carnival = move(easterSunday, -47);
  const secondSunday = (month: number) => move(d(year, month, 1), (7 - d(year, month, 1).getUTCDay()) % 7 + 7);
  const mothers = secondSunday(5), fathers = secondSunday(8);
  const p = (theme: Season, first: Date, last: Date): Period => ({ theme, startDate: iso(first), endDate: iso(last) });
  return [
    p("christmas", d(year, 12, 1), d(year, 12, 25)),
    p("new_year", d(year, 12, 26), d(year + 1, 1, 2)),
    p("carnival", move(carnival, -4), move(carnival, 1)),
    p("easter", move(easterSunday, -7), easterSunday),
    p("mothers_day", move(mothers, -6), mothers),
    p("sao_joao", d(year, 6, 1), d(year, 6, 30)),
    p("fathers_day", move(fathers, -6), fathers),
    p("summer", d(year, 12, 21), d(year + 1, 3, 20)),
  ];
}

export function resolveLauncherIcon(settings: LauncherSettings, now = new Date()): LauncherIcon {
  const calendarIcon = () => {
    const today = dateKey(natalDate, now);
    const year = Number(today.slice(0, 4));
    const periods = settings.calendar ?? [...defaultPeriods(year - 1), ...defaultPeriods(year)];
    return seasonPriority.find(theme => periods.some(period => period.theme === theme && period.startDate <= today && today <= period.endDate)) ?? launcherFallback;
  };
  if (settings.calendarEnabled === true) return calendarIcon();
  const { startDate, endDate, theme } = settings;
  const today = dateKey(localDate, now);
  const manual = (!startDate || (validDate(startDate) && startDate <= today))
    && (!endDate || (validDate(endDate) && today <= endDate)) ? theme : undefined;
  if (settings.calendarEnabled === false) return manual ?? launcherFallback;
  return manual && manual !== "multicolor" ? manual : calendarIcon();
}
