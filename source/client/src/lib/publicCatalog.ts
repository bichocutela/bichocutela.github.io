import { productFromRemote, type Product } from "./nrd";
import { firestoreValue, publicSettingsDocument } from "./nrdBanners";

type RestPage = { documents?: { name: string; fields?: Record<string, unknown> }[]; nextPageToken?: string };
const collection = publicSettingsDocument.replace(/config\/appSettings$/, "products");
const visibleFields = ["code", "name", "searchName", "category", "unit", "imageUrl", "searchCount", "timestamp"];

export async function fetchPublicCatalog(signal: AbortSignal): Promise<Product[]> {
  const products = new Map<string, Product>();
  const pageTokens = new Set<string>();
  let token = "";
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ pageSize: "500" });
    for (const field of visibleFields) params.append("mask.fieldPaths", field);
    if (token) params.set("pageToken", token);
    const response = await fetch(`https://firestore.googleapis.com/v1/${collection}?${params}`, { signal, cache: "no-store" });
    if (!response.ok) throw Error("Catálogo indisponível");
    const data: RestPage = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data) || (data.documents !== undefined && !Array.isArray(data.documents))) throw Error("Resposta inválida");
    for (const row of data.documents ?? []) {
      if (typeof row.name !== "string" || !row.name.startsWith(collection + "/")) throw Error("Produto inválido");
      const id = row.name.slice(collection.length + 1);
      const raw = Object.fromEntries(Object.entries(row.fields ?? {}).map(([key, value]) => [key, firestoreValue(value)]));
      const product = productFromRemote(id, raw);
      if (product) products.set(id, product);
    }
    if (!data.nextPageToken) return Array.from(products.values());
    if (pageTokens.has(data.nextPageToken)) break;
    token = data.nextPageToken;
    pageTokens.add(token);
  }
  throw Error("Catálogo incompleto");
}
