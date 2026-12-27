import { doc, getDoc } from "firebase/firestore";
import { nrdDb } from "./firebaseDb";
import { providerOrder, validPhotoCode, safeProviderUrl, type ImageProvider, type ImageSettings, type ImageResult } from "./productImagePolicy";
const env = (import.meta as ImportMeta & { env?: Record<string, string> }).env ?? {};
let settingsCache: { value: ImageSettings; until: number } | undefined;
let settingsPending: Promise<ImageSettings> | undefined;
function readConfig(name: string) {
  return Promise.race([
    getDoc(doc(nrdDb, "config", name)).then(s => s.data() ?? {}),
    new Promise<never>((_, reject) => setTimeout(() => reject(Error("Config indisponível")), 5000)),
  ]);
}
/** Shared by all visible cards: no per-product Firestore requests. */
export function getProductImageSettings(): Promise<ImageSettings> {
  if (settingsCache && settingsCache.until > Date.now()) return Promise.resolve(settingsCache.value);
  if (settingsPending) return settingsPending;
  settingsPending = Promise.allSettled([readConfig("product_image_sources"), readConfig("product_photos")]).then(([policy, manual]) => {
    const previous = settingsCache?.value;
    const sources = policy.status === "fulfilled" ? providerOrder(policy.value.order, policy.value.enabled) : previous?.sources ?? [];
    const photos = manual.status === "fulfilled" && manual.value.photos && typeof manual.value.photos === "object" && !Array.isArray(manual.value.photos)
      ? manual.value.photos as Record<string, unknown> : manual.status === "fulfilled" ? {} : previous?.photos ?? {};
    const value = { sources, photos, temporary: policy.status !== "fulfilled" || manual.status !== "fulfilled" };
    settingsCache = { value, until: Date.now() + (policy.status === "fulfilled" && manual.status === "fulfilled" ? 60000 : 15000) };
    return value;
  }).finally(() => { settingsPending = undefined; });
  return settingsPending;
}
type Entry = { value: ImageResult; until: number };
const cache = new Map<string, Entry>(), pending = new Map<string, Promise<ImageResult>>();
let active = 0;
const queue: (() => void)[] = [];
async function slot() {
  if (active >= 2) await new Promise<void>(resolve => queue.push(resolve));
  else active++;
  return () => { const next = queue.shift(); if (next) next(); else active--; };
}
const empty = (): ImageResult => ({ images: [] });
function lookUp(source: ImageProvider | "official", code: string, barcode: string): Promise<ImageResult> {
  const key = JSON.stringify([source, code, barcode]);
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.value);
  const old = pending.get(key);
  if (old) return old;
  const request = (async () => {
    const release = await slot();
    let value = empty(), success = false;
    try {
      const response = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/nrd-product-image`, {
        method: "POST",
        headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(source === "official" ? { source, code, barcode, description: "" } : { source, barcode }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error("Imagem indisponível");
      const contentType = response.headers.get("content-type")?.split(";")[0];
      if (source === "cosmos" && contentType && ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(contentType)) {
        const blob = await response.blob();
        if (blob.size > 0 && blob.size <= 2_000_000) value = { images: [], blob };
      } else {
        const data = await response.json();
        value = {
          images: Array.isArray(data.images) ? data.images.filter((url: unknown) => safeProviderUrl(url, source)).slice(0, 3) : [],
          barcode: source === "official" && validPhotoCode(data.barcode) ? data.barcode : undefined,
        };
      }
      success = true;
      return value;
    } catch { value = { images: [], temporary: true }; return value; }
    finally {
      if (value.blob) {
        const blobs = Array.from(cache.entries()).filter(([, entry]) => entry.value.blob);
        if (blobs.length >= 4) cache.delete(blobs[0][0]);
      }
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { value, until: Date.now() + (success ? (value.images.length || value.blob ? 600000 : 3600000) : 60000) });
      pending.delete(key); release();
    }
  })();
  pending.set(key, request);
  return request;
}
export function lookupOfficialImages(code: string, barcode: string): Promise<ImageResult> {
  code = /^\d{1,30}$/.test(code) ? code : "";
  barcode = validPhotoCode(barcode) ? barcode : "";
  if (!code && !barcode) return Promise.resolve(empty());
  return lookUp("official", code, barcode);
}
export function lookupProviderImages(source: ImageProvider, barcode: string): Promise<ImageResult> {
  if (!validPhotoCode(barcode)) return Promise.resolve(empty());
  return lookUp(source, "", barcode);
}
