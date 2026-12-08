import { useEffect, useState, type CSSProperties } from "react";
import { useNrdBanners } from "@/contexts/PwaContext";
import { useBannerImage } from "@/hooks/useBannerImage";
import { bannerTransform, scheduledBanner } from "@/lib/nrdBanners";

const LOCAL_FALLBACK = "/manus-storage/nrd-banner-multicolor-original_62abf744.jpg";
const ANDROID_BANNER_CACHE_KEY = "nrd-consultation-banner-android-v1";
const ANDROID_BANNER_PARTS = Array.from({ length: 7 }, (_, index) =>
  `https://raw.githubusercontent.com/bichocutela/NRDLOJAS-v2/main/app/src/main/assets/acp_banner/banner_${String(index).padStart(2, "0")}.b64`,
);

async function loadAndroidBundledBanner() {
  const cached = window.sessionStorage.getItem(ANDROID_BANNER_CACHE_KEY);
  if (cached?.startsWith("data:image/webp;base64,")) return cached;

  const parts = await Promise.all(ANDROID_BANNER_PARTS.map(async (url) => {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error(`banner ${response.status}`);
    return (await response.text()).replace(/\s+/g, "");
  }));
  const dataUrl = `data:image/webp;base64,${parts.join("")}`;
  try { window.sessionStorage.setItem(ANDROID_BANNER_CACHE_KEY, dataUrl); } catch { /* cache opcional */ }
  return dataUrl;
}

export default function SyncedConsultationBanner() {
  const { settings, today } = useNrdBanners();
  const background = scheduledBanner(settings.consultation, today);
  const remoteImage = useBannerImage(background?.url);
  const [androidFallback, setAndroidFallback] = useState(LOCAL_FALLBACK);

  useEffect(() => {
    if (remoteImage || androidFallback !== LOCAL_FALLBACK) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void loadAndroidBundledBanner().then((url) => { if (alive) setAndroidFallback(url); }).catch(() => undefined);
    }, 2_500);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [remoteImage, androidFallback]);

  const imageStyle: CSSProperties = remoteImage && background ? {
    objectFit: "cover", opacity: 1, transformOrigin: "center", transform: bannerTransform(background),
  } : { objectFit: "contain", opacity: 1, transform: "none" };

  return <div className="pc-banner" style={{ aspectRatio: "3 / 1", minHeight: 0, background: "#fff" }}>
    <img src={remoteImage ?? androidFallback} alt="Banner Consultar Preços" referrerPolicy="no-referrer" style={imageStyle} />
  </div>;
}
