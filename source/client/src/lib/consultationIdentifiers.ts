import type { Product } from "./nrd";
import type { ConsultationHint } from "./productConsultation";

const rank = (value: string, query: string) =>
  !/^\d+$/.test(value) || !query ? Infinity :
    value === query ? 0 : value.startsWith(query) ? 1 : value.endsWith(query) ? 2 : value.includes(query) ? 3 : Infinity;

export function queryIdentifiers(item: ConsultationHint, query: string) {
  const digits = /^\d+$/.test(query.trim()) ? query.trim() : "";
  return [
    { label: item.catalog ? "Código do catálogo" : "Código interno", value: item.code },
    { label: "EAN", value: item.barcode },
  ].filter(({ value }) => value).map(field => ({
    ...field, start: digits ? field.value.indexOf(digits) : -1, length: digits.length,
  })).sort((a, b) => Number(b.start >= 0) - Number(a.start >= 0));
}

export function matchingConsultationHints(
  query: string, remote: ConsultationHint[], known: Iterable<ConsultationHint>, local: Product[],
) {
  if (!/^\d{1,14}$/.test(query)) return [];
  const blocked = new Set(remote.map(p => JSON.stringify([p.code, p.barcode])));
  const allRows = Array.from(known);
  const knownIds = new Set([...allRows, ...remote].flatMap(p => [p.code, p.barcode]).filter(Boolean));
  for (const p of local) {
    if (!knownIds.has(p.code)) allRows.push({ code: p.code, barcode: "", description: p.name, catalog: true });
  }
  return allRows.flatMap(row => {
    const value = Math.min(rank(row.code, query), rank(row.barcode, query));
    const key = JSON.stringify([row.code, row.barcode]);
    if (!Number.isFinite(value) || blocked.has(key)) return [];
    blocked.add(key);
    return [{ row, value }];
  }).sort((a, b) => a.value - b.value || a.row.description.localeCompare(b.row.description, "pt-BR"))
    .slice(0, 20).map(({ row }) => row);
}
