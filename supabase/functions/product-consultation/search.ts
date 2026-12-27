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

/** Every spelling of a Portuguese query uses the same upstream seeds. The
 * bounded anchor is expanded, then the complete folded name is checked locally.
 * Do not change display names or turn a partial provider scan into a total. */
const portugueseForms: Record<string, string> = {
  a: "aáàâã", e: "eéê", i: "ií", o: "oóôõ", u: "uúü", c: "cç",
};
export function descriptionKey(query: string) { return normalize(query); }
export function descriptionSeeds(query: string) {
  const key = descriptionKey(query);
  if (!key) return [];
  let best = "", variants = Infinity;
  for (const word of key.split(" ")) {
    for (let start = 0; start < word.length; start++) {
      let count = 1;
      for (let end = start; end < word.length; end++) {
        count *= portugueseForms[word[end]]?.length ?? 1;
        if (count > 10) break;
        const length = end - start + 1;
        if (length > best.length || (length === best.length && count < variants)) {
          best = word.slice(start, end + 1); variants = count;
        }
      }
    }
  }
  let seeds = [""];
  for (const ch of best) seeds = seeds.flatMap(prefix => [...(portugueseForms[ch] ?? ch)].map(letter => prefix + letter));
  return [...new Set([key, ...seeds.filter(Boolean)])];
}

export type DescriptionSnapshot = { items: Row[]; partial: boolean };
export async function collectDescription(read: ReadPage, query: string, preview: boolean): Promise<DescriptionSnapshot> {
  const key = descriptionKey(query);
  if (!key) return { items: [], partial: false };
  const seeds = descriptionSeeds(query);
  // Autocomplete remains bounded; explicit search can cover more pages. A
  // round-robin prevents a broad unaccented seed starving other spellings.
  const budget = preview ? (key.length <= 3 ? 1 : 6) : 24;
  const size = 250;
  const planned = seeds.map(seed => ({ seed, next: 0, total: 1 }));
  const found = new Map<string, Row>();
  let reads = 0, partial = false, failed = false;
  while (!failed && reads < budget && planned.some(p => p.next < p.total)) {
    for (const plan of planned) {
      if (reads >= budget) break;
      if (plan.next >= plan.total) continue;
      const index = plan.next++;
      reads++;
      let batch: Row;
      try { batch = await read("description", plan.seed, index, size); }
      catch (error) {
        if (reads === 1) throw error;
        failed = true; partial = true; break; // Do not retry a denied or unavailable source.
      }
      const rows = rowsOf(batch);
      const pages = Math.max(1, pageCount(batch));
      if (index === 0) plan.total = pages;
      else if (pages !== plan.total) throw new Error("upstream_changed");
      if (index + 1 < plan.total && !rows.length) throw new Error("upstream_incomplete");
      for (const row of rows) {
        if (!normalize(text(row.description)).includes(key)) continue;
        const id = text(row.id);
        const identity = rowKey(row);
        found.set(identity === '["",""]' ? id || text(row.description) : identity, row);
      }
    }
  }
  if (planned.some(p => p.next < p.total)) partial = true;
  return { items: [...found.values()].sort((a,b) => alphabetic(a,b) || text(a.code).localeCompare(text(b.code)) || text(a.barCode).localeCompare(text(b.barCode))), partial };
}
export function descriptionPage(snapshot: DescriptionSnapshot, page: number): Row {
  return { items: snapshot.items.slice(page * 20, (page + 1) * 20), pageIndex: page,
    totalPages: Math.ceil(snapshot.items.length / 20), totalCount: snapshot.items.length, partial: snapshot.partial };
}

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

  if (!query.includes("#")) return descriptionPage(await collectDescription(read, query, preview), page);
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
    const brand = normalize(qualifiers[0]);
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
