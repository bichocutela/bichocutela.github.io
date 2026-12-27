import { useEffect, useMemo, useRef, useState } from "react";
import { getProductImageSettings, lookupOfficialImages, lookupProviderImages } from "@/lib/productImages";
import { resolveProductImage } from "@/lib/productImagePolicy";

function canDisplay(url: string): Promise<boolean> {
  return new Promise(resolve => {
    const image = new Image();
    let done = false;
    const finish = (success: boolean) => {
      if (done) return;
      done = true; clearTimeout(timer);
      image.onload = null; image.onerror = null;
      resolve(success);
    };
    const timer = setTimeout(() => { finish(false); image.removeAttribute("src"); }, 9000);
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0);
    image.onerror = () => finish(false);
    image.src = url;
  });
}
export function useProductImage<T extends HTMLElement>(images: readonly string[], code: string, barcode: string, name: string) {
  const node = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string>();
  const [retry, setRetry] = useState(0);
  const retryAttempts = useRef(0);
  const failures = useRef(new Set<string>());
  const failedBlob = useRef(false);
  const imageKey = JSON.stringify(images);
  const initial = useMemo(() => Array.from(new Set<string>(JSON.parse(imageKey))), [imageKey]);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setVisible(true); observer.disconnect();
    }, { rootMargin: "120px" });
    if (node.current) observer.observe(node.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    let temporary = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const blobs = new Set<string>();
    const failed = failures.current;
    void (async () => {
      let resolved = false;
      try {
        const config = await getProductImageSettings();
        if (!active) return;
        const selected = await resolveProductImage(config, initial, code, barcode, {
          official: lookupOfficialImages, provider: lookupProviderImages,
          canShow: candidate => !failed.has(candidate) && !(candidate.startsWith("blob:") && failedBlob.current) && active ? canDisplay(candidate) : Promise.resolve(false),
          createBlob: blob => { const value = URL.createObjectURL(blob); blobs.add(value); return value; },
          discardBlob: value => { URL.revokeObjectURL(value); blobs.delete(value); },
          stopped: () => !active,
          onTemporary: () => { temporary = true; },
        });
        resolved = !!selected;
        if (active) setUrl(selected);
      } catch { temporary = true; if (active) setUrl(undefined); }
      if (active && temporary && !resolved && retryAttempts.current < 2) {
        timer = setTimeout(() => { if (active) { retryAttempts.current++; setRetry(n => n + 1); } }, 65000);
      }
    })();
    return () => { active = false; clearTimeout(timer); blobs.forEach(blob => URL.revokeObjectURL(blob)); };
  }, [visible, initial, code, barcode, name, retry]);
  const onError = () => {
    if (!url) return;
    failures.current.add(url);
    setUrl(undefined);
    if (url.startsWith("blob:")) failedBlob.current = true;
    if (retry < 8) setRetry(n => n + 1);
  };
  return { node, url, onError };
}
