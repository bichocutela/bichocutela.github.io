import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { bannerDate, bannerFieldsFor, bannerSnapshot, decodePublicBanners, decodePublicVisibility, mergeThemeBanners, publicSettingsDocument, publicSettingsEndpoint, readBanners, visibilityFields } from "@/lib/nrdBanners";
import { THEME_KEYS, type ThemeKey } from "@/lib/nrd";
import { pwaVisibilityFromRemote, type PwaVisibility } from "@/lib/pwaVisibility";

import { defaultLauncherSettings, readLauncherSettings, resolveLauncherIcon, type LauncherIcon } from "@/lib/launcherIcon";

const LauncherIconContext = createContext<LauncherIcon>(resolveLauncherIcon(defaultLauncherSettings));
const DEFAULT = pwaVisibilityFromRemote({});
const PwaContext = createContext<PwaVisibility>(DEFAULT);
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
        setVisibility(pwaVisibilityFromRemote(settings));
        const launcher = readLauncherSettings(settings);
        if (launcher) setLauncherSettings(current => launcher.revision >= current.revision ? launcher : current);
      }, () => {
        liveAt.current = 0;
        window.dispatchEvent(new Event("nrd-public-settings-retry"));
      });
    }).catch(() => { /* REST fallback runs independently */ });
    return () => { disposed = true; stop?.(); };
  }, [saveBanners]);

  useEffect(() => {
    let disposed = false;
    let lastAttempt = -Infinity;
    let pending: AbortController[] = [];
    async function recover(force = false) {
      if (disposed || pending.length || (!force && document.visibilityState === "hidden")) return;
      const startedAt = Date.now();
      if (startedAt - liveAt.current < 60_000 || startedAt - lastAttempt < 10_000) return;
      lastAttempt = startedAt;
      const flags = new AbortController(), images = new AbortController();
      pending = [flags, images];
      const usable = () => !disposed && liveAt.current < startedAt;
      // Button visibility must not wait for the larger banner schedule.
      await Promise.allSettled([
        fetchPublicSettings(visibilityFields, flags, 12_000).then(data => {
          if (data && usable()) setVisibility(pwaVisibilityFromRemote(decodePublicVisibility(data)));
        }),
        fetchPublicSettings(bannerFieldsFor(theme), images, 18_000).then(data => {
          if (data && usable()) saveBanners(readBanners(decodePublicBanners(data)), theme);
        }),
      ]);
      pending = [];
    }
    void recover(true);
    const retry = window.setInterval(() => { void recover(); }, 60_000);
    const restore = () => { void recover(); };
    window.addEventListener("online", restore);
    window.addEventListener("focus", restore);
    window.addEventListener("nrd-public-settings-retry", restore);
    document.addEventListener("visibilitychange", restore);
    return () => {
      disposed = true;
      pending.forEach(request => request.abort());
      window.clearInterval(retry);
      window.removeEventListener("online", restore);
      window.removeEventListener("focus", restore);
      window.removeEventListener("nrd-public-settings-retry", restore);
      document.removeEventListener("visibilitychange", restore);
    };
  }, [theme, saveBanners]);
  return <PwaContext.Provider value={visibility}>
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
