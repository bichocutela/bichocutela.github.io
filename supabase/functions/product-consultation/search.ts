type Row = Record<string, unknown>;
type ReadPage = (field: "code" | "barCode" | "description", value: string, page: number, size: number) => Promise<Row>;

export function rowsOf(payload: Row): Row[] {
  if (!Array.isArray(payload.items)) throw new Error("upstream_invalid");
  return payload.items.filter((item): item is Row => Boolean(item && typeof item === "object"));
}

const text = (value: unknown) => String(value ?? "").trim();
const pageCount = (payload: Row) => Math.max(0, Math.trunc(Number(payload.totalPages) || 0));
const rowKey = (item: Row) => JSON.stringify([text(item.code), text(item.barCode)]);
const alphabetic = (a: Row, b: Row) => text(a.description).localeCompare(text(b.description), "pt-BR", { sensitivity: "base", numeric: true });

export function identifierRank(value: string, digits: string) {
  if (!/^\d+$/.test(digits) || !/^\d+$/.test(value)) return Infinity;
  return value === digits ? 0 : value.startsWith(digits) ? 1 : value.endsWith(digits) ? 2 : value.includes(digits) ? 3 : Infinity;
}

export function exactProduct(rows: Row[], code: string, barcode: string) {
  const matches = rows.filter((row) => (!code || text(row.code) === code) && (!barcode || text(row.barCode) === barcode));
  return matches.length === 1 ? matches[0] : null;
}

const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();
const tokens = (value: string) => normalize(value).split(" ").filter(Boolean);
function matchesCompound(haystack: string, needle: string) {
  const words = tokens(haystack);
  const target = normalize(needle).replaceAll(" ", "");
  if (!target) return false;
  return words.some((_, start) => {
    let joined = "";
    for (let i = start; i < words.length && joined.length < target.length; i++) {
      joined += words[i];
      if (!target.startsWith(joined)) return false;
    }
    return joined === target;
  });
}

function qualifiersMatch(item: Row, product: string, qualifiers: string[]) {
  const description = text(item.description);
  const brand = [item.brand, item.brandName, item.manufacturer, item.manufacturerName]
    .map(value => typeof value === "object" && value ? text((value as Row).name ?? (value as Row).description) : text(value));
  const productWords = tokens(product);
  return productWords.length > 0 && productWords.every(word => tokens(description).some(candidate => candidate.includes(word)))
    && qualifiers.every(qualifier => [description, ...brand].some(value => matchesCompound(value, qualifier)));
}

/** Uses only the requested page for codes; automatic text previews are bounded separately. */
export async function consult(read: ReadPage, query: string, page: number, preview: boolean): Promise<Row> {
  if (/^\d+$/.test(query)) {
    const fields = [8, 12, 13, 14].includes(query.length) ? ["barCode", "code"] as const : ["code", "barCode"] as const;
    const pages: Row[] = [];
    let failure: unknown;
    for (const field of fields) {
      try {
        const result = await read(field, query, page, 20);
        rowsOf(result);
        pages.push(result);
      } catch (error) {
        failure ??= error;
      }
    }
    if (pages.length === 0) throw failure;
    const rank = (item: Row) => Math.min(identifierRank(text(item.code), query), identifierRank(text(item.barCode), query));
    const unique = new Map<string, Row>();
    for (const item of pages.flatMap(rowsOf)) {
      if (Number.isFinite(rank(item)) && !unique.has(rowKey(item))) unique.set(rowKey(item), item);
    }
    const items = [...unique.values()].sort((a, b) => rank(a) - rank(b) || alphabetic(a, b));
    return { items, pageIndex: page, totalPages: Math.max(...pages.map(pageCount)), totalCount: items.length,
      partial: pages.length !== fields.length };
  }

  if (!query.includes("#")) return await read("description", query, page, 20);
  const [product, ...rawQualifiers] = query.split("#").map(value => value.trim());
  const qualifiers = rawQualifiers.filter(Boolean);
  if (!product || !qualifiers.length) return { items: [], pageIndex: 0, totalPages: 0, totalCount: 0 };
  const seed = normalize(product);
  if (!seed) return { items: [], pageIndex: 0, totalPages: 0, totalCount: 0 };
  const scanLimit = preview ? 1 : 6;
  const size = preview ? 30 : 100;
  const found = new Map<string, Row>();
  let limited = false;

  const firstPages = new Map<string, Row>();
  async function collect(value: string, limit = scanLimit) {
    const first = firstPages.get(value) ?? await read("description", value, 0, size);
    firstPages.set(value, first);
    const total = Math.max(1, pageCount(first));
    for (let index = 0; index < Math.min(total, limit); index++) {
      const batch = index === 0 ? first : await read("description", value, index, size);
      for (const item of rowsOf(batch)) {
        if (qualifiersMatch(item, product, qualifiers)) {
          const key = rowKey(item) === '["",""]' ? text(item.id ?? item.description) : rowKey(item);
          found.set(key, item);
        }
      }
    }
    return { truncated: total > limit, empty: rowsOf(first).length === 0 };
  }

  const first = await collect(seed, 1);
  if (!found.size && first.empty && seed.length > 4) {
    limited = (await collect(seed.slice(0, 4), preview ? 1 : 2)).truncated || limited;
  }
  if (first.truncated || !found.size) {
    // A common name (e.g. chocolate) can fill many ACP pages before the requested brand.
    // Narrow it upstream by querying the brand as a separate seed, then require both terms locally.
    const brand = qualifiers[0].toLowerCase();
    const variants = new Map([["kitkat", ["kit kat"]], ["tiojoao", ["tio joão", "tio joao"]]]);
    const seeds = new Set([brand, ...(variants.get(normalize(brand).replaceAll(" ", "")) ?? [])]);
    seeds.delete(seed);
    for (const candidate of seeds) {
      if (candidate.length < 3) continue;
      limited = (await collect(candidate, preview ? 1 : 2)).truncated || limited;
    }
  }
  if (first.truncated) {
    if (!preview && !found.size) limited = (await collect(seed)).truncated || limited;
    else limited = true;
  }
  const matches = [...found.values()].sort(alphabetic);
  return { items: matches.slice(page * 20, (page + 1) * 20), pageIndex: page,
    totalPages: Math.ceil(matches.length / 20), totalCount: matches.length, partial: limited };
}
