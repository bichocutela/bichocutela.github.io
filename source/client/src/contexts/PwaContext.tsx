import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { pwaVisibilityFromRemote, type PwaVisibility } from "@/lib/pwaVisibility";

import { defaultLauncherSettings, readLauncherSettings, resolveLauncherIcon, type LauncherIcon } from "@/lib/launcherIcon";

const LauncherIconContext = createContext<LauncherIcon>(resolveLauncherIcon(defaultLauncherSettings));
const DEFAULT = pwaVisibilityFromRemote({});
const PwaContext = createContext<PwaVisibility>(DEFAULT);
export function PwaProvider({ children }: { children: ReactNode }) {
  const [visibility, setVisibility] = useState(DEFAULT);
  const [launcherSettings, setLauncherSettings] = useState(defaultLauncherSettings);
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
    void Promise.all([import("firebase/firestore"), import("@/lib/firebaseDb")]).then(([{ doc, onSnapshot }, { nrdDb }]) => {
      if (disposed) return;
      stop = onSnapshot(doc(nrdDb, "config", "appSettings"), snapshot => {
        const settings = snapshot.data() ?? {};
        setVisibility(pwaVisibilityFromRemote(settings));
        const launcher = readLauncherSettings(settings);
        if (launcher) setLauncherSettings(current => launcher.revision >= current.revision ? launcher : current);
      }, () => setVisibility(DEFAULT));
    }).catch(() => { if (!disposed) setVisibility(DEFAULT); });
    return () => { disposed = true; stop?.(); };
  }, []);
  return <PwaContext.Provider value={visibility}>
    <LauncherIconContext.Provider value={resolveLauncherIcon(launcherSettings, now)}>{children}</LauncherIconContext.Provider>
  </PwaContext.Provider>;
}
export const usePwaVisibility = () => useContext(PwaContext);
export const useLauncherIcon = () => useContext(LauncherIconContext);
