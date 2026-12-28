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
export function hashGroups(query: string): string[] {
  return [...new Set(query.split("#").map(normalize).filter(Boolean))].sort();
}
export function descriptionKey(query: string) {
  return query.includes("#") ? "#" + hashGroups(query).join("#") : normalize(query);
}
export function descriptionSeeds(query: string) {
  const key = normalize(query);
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


/** The order of the groups is not meaningful. Search the canonical names,
 * then their accent anchors and spaced compound alternatives, interleaved
 * so a common product name cannot exhaust the budget before the brand. */
export function hashSeeds(groups: string[]): string[] {
  const lists = groups.map(group => descriptionSeeds(group));
  const compoundAliases = new Map([["kitkat", ["kit kat"]], ["tiojoao", ["tio joao", "tio joão"]]]);
  const combined = [...groups];
  for (const list of lists) if (list[1]) combined.push(list[1]);
  for (const group of groups) {
    const compact = group.replaceAll(" ", "");
    combined.push(...(compoundAliases.get(compact) ?? []));
    if (group.includes(" ")) combined.push(compact);
    else if (group.length >= 6) combined.push(group.slice(0, 4));
  }
  for (let i = 1; i < Math.max(...lists.map(list => list.length)); i++)
    for (const list of lists) if (list[i]) combined.push(list[i]);
  return [...new Set(combined.filter(Boolean))];
}

export type DescriptionSnapshot = { items: Row[]; partial: boolean };
export async function collectDescription(read: ReadPage, query: string, preview: boolean): Promise<DescriptionSnapshot> {
  const key = normalize(query);
  const isHash = query.includes("#");
  const groups = isHash ? hashGroups(query) : [];
  if (!key || (isHash && groups.length < 2)) return { items: [], partial: false };
  const seeds = isHash ? hashSeeds(groups) : descriptionSeeds(query);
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
        if (isHash ? !matchesHashGroups(row, groups) : !normalize(text(row.description)).includes(key)) continue;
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

function matchesHashGroups(item: Row, groups: string[]) {
  const description = text(item.description);
  const brands = [item.brand, item.brandName, item.manufacturer, item.manufacturerName]
    .map(value => typeof value === "object" && value ? text((value as Row).name ?? (value as Row).description) : text(value));
  const descMatches = (group: string) => matchesCompound(description, group);
  const brandMatches = (group: string) => brands.some(value => matchesCompound(value, group));
  // Both terms are required, regardless of which appeared first. Exact word
  // compounds protect Kit Kat from KitKater and avoid matching separated parts.
  // A partial product word remains valid when a separate explicit brand matches.
  const hasExplicitBrand = groups.some(brandMatches);
  const productMatches = (group: string) => descMatches(group) ||
    (hasExplicitBrand && tokens(group).every(word => tokens(description).some(candidate => candidate.includes(word))));
  return groups.some(productMatches) && groups.every(group => productMatches(group) || brandMatches(group));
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

  return descriptionPage(await collectDescription(read, query, preview), page);
}
