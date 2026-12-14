import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { appearanceThemeField, bannerDate, bannerFieldsFor, bannerSnapshot, decodePublicBanners, decodePublicVisibility, mergeThemeBanners, publicSettingsDocument, publicSettingsEndpoint, readBanners, visibilityFields } from "@/lib/nrdBanners";
import { THEME_KEYS, type ThemeKey } from "@/lib/nrd";
import { pwaVisibilityFromRemote, type PwaVisibility } from "@/lib/pwaVisibility";

import { defaultLauncherSettings, readLauncherSettings, resolveLauncherIcon, type LauncherIcon } from "@/lib/launcherIcon";

const LauncherIconContext = createContext<LauncherIcon>(resolveLauncherIcon(defaultLauncherSettings));
const DEFAULT = pwaVisibilityFromRemote({});
const PwaContext = createContext<PwaVisibility & { priceKnown: boolean; remoteTheme?: ThemeKey }>({ ...DEFAULT, priceKnown: false });
export const retryPublicSettings = () => window.dispatchEvent(new Event("nrd-public-settings-retry"));
const BANNER_CACHE_KEY = "nrd-pwa-public-banners-v1";
function cachedBanners() {
  try { return readBanners(JSON.parse(localStorage.getItem(BANNER_CACHE_KEY) ?? "{}")); }
  catch { return readBanners({}); }
}
const BannerContext = createContext({
  settings: readBanners({}), today: bannerDate(), selectTheme: (_theme: ThemeKey) => {},
});
async function fetchPublicSettings(fields: readonly string[], controller: AbortController, timeoutMs: number) {
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(publicSettingsEndpoint(fields), { signal: controller.signal, cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.name === publicSettingsDocument && data?.updateTime ? data : null;
  } finally { window.clearTimeout(timeout); }
}
function cachedTheme(): ThemeKey {
  try {
    const theme = JSON.parse(localStorage.getItem("nrd-pwa-preferences-v2") ?? "{}")?.theme as ThemeKey;
    if (THEME_KEYS.includes(theme)) return theme;
  } catch { /* default theme */ }
  return "multicolor";
}
export function PwaProvider({ children }: { children: ReactNode }) {
  const [visibility, setVisibility] = useState(DEFAULT);
  const [priceKnown, setPriceKnown] = useState(false);
  const [remoteTheme, setRemoteTheme] = useState<ThemeKey>();
  const applySettings = useCallback((raw: Record<string, unknown>, authoritative: boolean) => {
    const incoming = pwaVisibilityFromRemote(raw);
    setVisibility(previous => ({
      priceConsultation: authoritative || typeof raw.pwaShowPriceConsultation === "boolean" ? incoming.priceConsultation : previous.priceConsultation,
      promotions: authoritative || typeof raw.pwaShowPromotions === "boolean" ? incoming.promotions : previous.promotions,
    }));
    if (authoritative || typeof raw.pwaShowPriceConsultation === "boolean") setPriceKnown(true);
    const theme = raw.appearanceTheme as ThemeKey;
    if (THEME_KEYS.includes(theme)) setRemoteTheme(theme);
    else if (authoritative) setRemoteTheme(undefined);
  }, []);
  const [launcherSettings, setLauncherSettings] = useState(defaultLauncherSettings);
  const [banners, setBanners] = useState(cachedBanners);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const [theme, selectTheme] = useState<ThemeKey>(cachedTheme);
  const liveAt = useRef(0);
  const bannerState = useRef(banners);
  const saveBanners = useCallback((next: ReturnType<typeof readBanners>, onlyTheme?: ThemeKey) => {
    const merged = onlyTheme ? mergeThemeBanners(bannerState.current, next, onlyTheme) : next;
    bannerState.current = merged;
    setBanners(merged);
    try { localStorage.setItem(BANNER_CACHE_KEY, JSON.stringify(bannerSnapshot(merged))); } catch { /* cache optional */ }
  }, []);
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void Promise.all([import("firebase/firestore"), import("@/lib/firebaseDb")]).then(([{ doc, onSnapshot }, { nrdDb }]) => {
      if (disposed) return;
      stop = onSnapshot(doc(nrdDb, "config", "appSettings"), { includeMetadataChanges: true }, snapshot => {
        if (disposed || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        const settings = snapshot.data() ?? {};
        liveAt.current = Date.now();
        saveBanners(readBanners(settings));
        applySettings(settings, true);
        const launcher = readLauncherSettings(settings);
        if (launcher) setLauncherSettings(current => launcher.revision >= current.revision ? launcher : current);
      }, () => {
        liveAt.current = 0;
        retryPublicSettings();
      });
    }).catch(() => { /* REST fallback runs independently */ });
    return () => { disposed = true; stop?.(); };
  }, [applySettings, saveBanners]);

  // Menu settings must survive a theme change while the large schedule is loading.
  usePublicSettingsFallback(
    flagsMask, liveAt, useCallback(data => applySettings(decodePublicVisibility(data), false), [applySettings]), 15_000,
  );
  const imageFields = useMemo(() => bannerFieldsFor(theme), [theme]);
  usePublicSettingsFallback(
    imageFields, liveAt, useCallback(data => saveBanners(readBanners(decodePublicBanners(data)), theme), [saveBanners, theme]), 22_000,
  );
  return <PwaContext.Provider value={{ ...visibility, priceKnown, remoteTheme }}>
    <LauncherIconContext.Provider value={resolveLauncherIcon(launcherSettings, now)}>
      <BannerContext.Provider value={{ settings: banners, today: bannerDate(now), selectTheme }}>{children}</BannerContext.Provider>
    </LauncherIconContext.Provider>
  </PwaContext.Provider>;
}
export const usePwaVisibility = () => useContext(PwaContext);
export const useLauncherIcon = () => useContext(LauncherIconContext);
export function useNrdBanners(theme?: ThemeKey) {
  const { settings, today, selectTheme } = useContext(BannerContext);
  useEffect(() => { if (theme) selectTheme(theme); }, [theme, selectTheme]);
  return { settings, today };
}

const flagsMask = [...visibilityFields, appearanceThemeField];
function usePublicSettingsFallback(fields: readonly string[], liveAt: { current: number }, apply: (data: unknown) => void, timeoutMs: number) {
  useEffect(() => {
    let disposed = false;
    let pending: AbortController | undefined;
    let lastAttempt = -Infinity;
    async function load(force = false) {
      const startedAt = Date.now();
      if (disposed || pending || (!force && document.visibilityState === "hidden")) return;
      if (!force && (startedAt - liveAt.current < 60_000 || startedAt - lastAttempt < 5_000)) return;
      lastAttempt = startedAt;
      const controller = new AbortController();
      pending = controller;
      try {
        const data = await fetchPublicSettings(fields, controller, timeoutMs);
        if (!disposed && data && liveAt.current < startedAt) apply(data);
      } catch { /* A failed request is not an instruction to turn off the menu. */ }
      finally { pending = undefined; }
    }
    if (Date.now() - liveAt.current >= 60_000) void load(true);
    const timer = window.setInterval(() => void load(), 30_000);
    const retry = () => { void load(true); };
    const foreground = () => { void load(); };
    window.addEventListener("online", retry);
    window.addEventListener("focus", foreground);
    window.addEventListener("nrd-public-settings-retry", retry);
    document.addEventListener("visibilitychange", foreground);
    return () => {
      disposed = true; pending?.abort(); window.clearInterval(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", foreground);
      window.removeEventListener("nrd-public-settings-retry", retry);
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [fields, liveAt, apply, timeoutMs]);
}
