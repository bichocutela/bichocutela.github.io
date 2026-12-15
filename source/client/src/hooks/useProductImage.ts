import { useEffect, useMemo, useRef, useState } from "react";
import { lookupProductImages } from "@/lib/productImages";

/** Try catalog photos in order, then query the existing image service for this product. */
export function useProductImage<T extends HTMLElement>(
  images: readonly string[], code: string, barcode: string, name: string
) {
  const node = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const [fallback, setFallback] = useState<string[]>([]);
  const [lookedUp, setLookedUp] = useState(false);
  const imageKey = JSON.stringify(images);
  const initial = useMemo(() => Array.from(new Set<string>(JSON.parse(imageKey))), [imageKey]);
  const url = index < initial.length ? initial[index] : fallback[index - initial.length];
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: "120px" });
    if (node.current) observer.observe(node.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (url || !visible || lookedUp) return;
    let active = true;
    void lookupProductImages(code, barcode, name).then(urls => {
      if (!active) return;
      setFallback(urls.filter(candidate => !initial.includes(candidate)));
      setLookedUp(true);
    });
    return () => { active = false; };
  }, [url, visible, lookedUp, code, barcode, name, initial]);
  const onError = () => { setIndex(current => current === index ? current + 1 : current); };
  return { node, url, onError };
}
