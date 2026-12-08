import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { bannerDate, bannerEndpoint, bannerSnapshot, decodePublicBanners, readBanners } from "@/lib/nrdBanners";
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
const BannerContext = createContext({ settings: readBanners({}), today: bannerDate() });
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
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    let liveAt = 0;
    let readAt = 0;
    let request: AbortController | undefined;
    const storeBanners = (raw: Record<string, unknown>) => {
      setBanners(readBanners(raw));
      try { localStorage.setItem(BANNER_CACHE_KEY, JSON.stringify(bannerSnapshot(raw))); } catch { /* cache optional */ }
    };
    async function recover(force = false) {
      if (disposed || request || (!force && document.visibilityState === "hidden")) return;
      const now = Date.now();
      if (now - liveAt < 5 * 60_000 || now - readAt < 30_000) return;
      const controller = new AbortController();
      request = controller;
      readAt = now;
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        const response = await fetch(bannerEndpoint, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const data = decodePublicBanners(await response.json());
        if (!disposed && liveAt < now) storeBanners(data);
      } catch { /* retain last valid config until either public transport returns */ }
      finally { window.clearTimeout(timeout); request = undefined; }
    }
    const start = window.setTimeout(() => { void recover(true); }, 700);
    const retry = window.setInterval(() => { void recover(); }, 60_000);
    const restore = () => { void recover(); };
    window.addEventListener("online", restore);
    document.addEventListener("visibilitychange", restore);
    void Promise.all([import("firebase/firestore"), import("@/lib/firebaseDb")]).then(([{ doc, onSnapshot }, { nrdDb }]) => {
      if (disposed) return;
      stop = onSnapshot(doc(nrdDb, "config", "appSettings"), { includeMetadataChanges: true }, snapshot => {
        const settings = snapshot.data() ?? {};
        if (!snapshot.metadata.fromCache) {
          liveAt = Date.now();
          storeBanners(settings);
        }
        setVisibility(pwaVisibilityFromRemote(settings));
        const launcher = readLauncherSettings(settings);
        if (launcher) setLauncherSettings(current => launcher.revision >= current.revision ? launcher : current);
      }, () => { liveAt = 0; void recover(); setVisibility(DEFAULT); });
    }).catch(() => { if (!disposed) setVisibility(DEFAULT); });
    return () => {
      disposed = true; stop?.(); request?.abort();
      window.clearTimeout(start); window.clearInterval(retry);
      window.removeEventListener("online", restore);
      document.removeEventListener("visibilitychange", restore);
    };
  }, []);
  return <PwaContext.Provider value={visibility}>
    <LauncherIconContext.Provider value={resolveLauncherIcon(launcherSettings, now)}>
      <BannerContext.Provider value={{ settings: banners, today: bannerDate(now) }}>{children}</BannerContext.Provider>
    </LauncherIconContext.Provider>
  </PwaContext.Provider>;
}
export const usePwaVisibility = () => useContext(PwaContext);
export const useLauncherIcon = () => useContext(LauncherIconContext);
export const useNrdBanners = () => useContext(BannerContext);
