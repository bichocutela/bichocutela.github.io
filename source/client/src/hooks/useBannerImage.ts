import { useEffect, useState } from "react";
import { bannerUrls } from "@/lib/nrdBanners";

/** Try the direct Drive image first, then fallbacks; never render an error page as a banner. */
export function useBannerImage(url: string | undefined) {
  const [loaded, setLoaded] = useState<{ key: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    const sources = bannerUrls(url);
    let stopped = false;
    let attempt = 0;
    let timer: number | undefined;
    let image: HTMLImageElement | null = null;
    const next = () => {
      if (stopped || attempt >= sources.length) return;
      const src = sources[attempt++];
      const pending = new Image();
      image = pending;
      const clear = () => { window.clearTimeout(timer); pending.onload = pending.onerror = null; };
      pending.referrerPolicy = "no-referrer";
      pending.onload = () => {
        clear();
        if (!stopped && pending.naturalWidth > 0) setLoaded({ key: url, src });
      };
      const fail = () => { clear(); next(); };
      pending.onerror = fail;
      timer = window.setTimeout(fail, 7_000);
      pending.src = src;
    };
    next();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      if (image) image.onload = image.onerror = null;
    };
  }, [url]);
  return loaded?.key === url ? loaded?.src : undefined;
}
