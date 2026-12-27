export const imageProviders = ["cosmos", "promofarma", "raia", "carone", "mateus", "mercadolivre", "varanda", "ciawhisky"] as const;
export type ImageProvider = typeof imageProviders[number];
const isProvider = (x: unknown): x is ImageProvider => typeof x === "string" && (imageProviders as readonly string[]).includes(x);
export function providerOrder(order: unknown, enabled: unknown): ImageProvider[] {
  const unique = (value: unknown) => Array.isArray(value) ? Array.from(new Set(value.filter(isProvider))) : undefined;
  const list = unique(order), active = unique(enabled);
  const additions = list?.length ? (["carone", "mateus", "varanda", "ciawhisky"] as const).filter(x => !list.includes(x)) : [];
  const on = new Set([...(active ?? imageProviders), ...additions]);
  return [...(list?.length ? list : imageProviders), ...additions].filter(x => on.has(x));
}
export function validPhotoCode(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?:\d{8}|\d{11}|\d{12}|\d{13}|\d{14})$/.test(value) || /^0+$/.test(value)) return false;
  const code = value.length === 11 ? "0" + value : value;
  const digits = Array.from(code).map(Number).reverse();
  return (digits[0] + digits.slice(1).reduce((a, n, i) => a + n * (i % 2 ? 1 : 3), 0)) % 10 === 0;
}
const photoKey = (code: string) => code.trim().replace(/^0+/, "") || "0";
export function manualPhoto(photos: Record<string, unknown>, code: string, barcode: string): string | undefined {
  for (const id of [barcode, code]) {
    if (!id.trim()) continue;
    const key = photoKey(id);
    if (!Object.prototype.hasOwnProperty.call(photos, key)) continue;
    const raw = photos[key];
    if (typeof raw !== "string" || !raw) return undefined;
    try {
      const url = new URL(raw);
      return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : undefined;
    } catch { return undefined; }
  }
}
const hosts: Record<ImageProvider, string[]> = {
  cosmos: [], promofarma: ["promofarma.vteximg.com.br", "promofarma.vtexassets.com"],
  carone: ["tezegw.vteximg.com.br", "tezegw.vtexassets.com"], varanda: ["varanda.vteximg.com.br", "varanda.vtexassets.com"],
  raia: ["product-data.raiadrogasil.io", "img.drogaraia.com.br", "img.drogasil.com.br"],
  mateus: ["ik.imagekit.io"], mercadolivre: ["http2.mlstatic.com"], ciawhisky: ["images.tcdn.com.br"],
};
export function safeProviderUrl(value: unknown, source: ImageProvider | "official"): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    if (source === "official") return url.hostname === "produto-assets-vipcommerce-com-br.br-se1.magaluobjects.com" && /\.(jpg|jpeg|png|webp)$/i.test(url.pathname);
    if (!hosts[source].includes(url.hostname)) return false;
    if (["promofarma", "carone", "varanda"].includes(source)) return url.pathname.startsWith("/arquivos/ids/");
    if (source === "mateus") return url.pathname.startsWith("/glm5kjz1tud/products/");
    if (source === "ciawhisky") return url.pathname.startsWith("/img/img_prod/1306234/");
    return true;
  } catch { return false; }
}
export type ImageSettings = { sources: ImageProvider[]; photos: Record<string, unknown>; temporary?: boolean };
export type ImageResult = { images: string[]; barcode?: string; blob?: Blob; temporary?: boolean };
type Dependencies = {
  official: (code: string, barcode: string) => Promise<ImageResult>;
  provider: (source: ImageProvider, barcode: string) => Promise<ImageResult>;
  canShow: (url: string) => Promise<boolean>;
  createBlob?: (blob: Blob) => string;
  discardBlob?: (url: string) => void;
  stopped?: () => boolean;
  onTemporary?: () => void;
};
/** Query next source only when the previous actual image could not render. */
export async function resolveProductImage(settings: ImageSettings, initial: readonly string[], code: string, barcode: string, deps: Dependencies): Promise<string | undefined> {
  const tried = new Set<string>();
  const stopped = deps.stopped ?? (() => false);
  const pick = async (urls: (string | undefined)[]) => {
    for (const url of urls) {
      if (stopped()) return undefined;
      if (!url || tried.has(url)) continue;
      tried.add(url);
      if (await deps.canShow(url) && !stopped()) return url;
    }
  };
  if (settings.temporary) deps.onTemporary?.();
  const local = await pick([manualPhoto(settings.photos, code, barcode), ...initial]);
  if (local || stopped()) return local;
  const official = await deps.official(code, barcode);
  if (official.temporary) deps.onTemporary?.();
  const ean = validPhotoCode(barcode) ? barcode : official.barcode ?? "";
  const direct = await pick([manualPhoto(settings.photos, code, ean), ...official.images]);
  if (!direct && official.images.length) deps.onTemporary?.();
  if (direct || stopped() || !validPhotoCode(ean)) return direct;
  for (const source of settings.sources) {
    if (stopped()) break;
    const result = await deps.provider(source, ean);
    if (stopped()) break;
    if (result.temporary) deps.onTemporary?.();
    if (result.blob && deps.createBlob && deps.discardBlob) {
      const url = deps.createBlob(result.blob);
      const shown = await pick([url]); if (shown) return shown;
      deps.discardBlob(url); deps.onTemporary?.();
    }
    const candidate = await pick(result.images);
    if (candidate) return candidate;
    if (result.images.length) deps.onTemporary?.();
  }
}
