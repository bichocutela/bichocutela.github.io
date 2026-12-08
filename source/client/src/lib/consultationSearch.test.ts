import { describe, expect, it, vi } from "vitest";
import { consult, exactProduct, identifierRank } from "../../../../supabase/functions/product-consultation/search";
import { matchingConsultationHints, queryIdentifiers } from "./consultationIdentifiers";

describe("Consultar Preços no PWA", () => {
  it("une os dois filtros, aceita início, fim e meio e não devolve códigos parecidos", async () => {
    const q = "789284082";
    const exact = { code: q, barCode: q + "0000", description: "Exato" };
    const start = { code: "01", barCode: q + "2743", description: "Toddy" };
    const end = { code: "00" + q, description: "Sufixo" };
    const middle = { code: "101", barCode: "00" + q + "59", description: "Meio" };
    const unrelated = { code: "789284802", description: "Parecido" };
    const read = vi.fn(async (field: string) => ({
      items: field === "code" ? [exact, end] : [exact, start, middle, unrelated], totalPages: 1,
    }));
    const result = await consult(read, q, 0, true);
    expect(result.items).toEqual([exact, start, end, middle]);
    expect(read.mock.calls.map(call => call[0])).toEqual(["code", "barCode"]);
  });

  it("aceita a resposta do campo disponível sem esconder que a outra falhou", async () => {
    const result = await consult(async (field) => {
      if (field === "barCode") throw new Error("temporário");
      return { items: [{ code: "00173" }], totalPages: 1 };
    }, "017", 0, false);
    expect(result.items).toEqual([{ code: "00173" }]);
    expect(result.partial).toBe(true);
    expect(identifierRank("00173", "017")).toBe(3);
  });

  it("combina nome e marca, mesmo com espaço no nome da marca ou campo separado", async () => {
    const rows = [
      { code: "1", description: "Chocolate Kit Kat 41g" },
      { code: "2", description: "Biscoito Kit Kat" },
      { code: "3", description: "Chocolate KitKater" },
      { code: "4", description: "Chocolate ao leite", brand: { name: "KitKat" } },
      { code: "5", description: "Chocolate Kit recheio Kat" },
    ];
    const read = vi.fn(async () => ({ items: rows, totalPages: 1 }));
    const result = await consult(read, "chocolate#kitkat", 0, false);
    expect(result.items).toEqual([rows[3], rows[0]]);
    expect(read).toHaveBeenCalledWith("description", "chocolate", 0, 100);
  });

  it("faz uma segunda busca curta quando a origem distingue acentos", async () => {
    const rows = [{ code: "1", description: "Feijão Tio João" }, { code: "2", description: "Feijão Tio Joãozinho" }];
    const read = vi.fn(async (_field: string, seed: string) => ({ items: seed === "feij" ? rows : [], totalPages: 1 }));
    expect((await consult(read, "feijao#tiojoao", 0, true)).items).toEqual([rows[0]]);
    expect(read.mock.calls.map(call => call[1])).toEqual(["feijao", "feij"]);
  });

  it("preserva a pesquisa comum e não consulta mais páginas do que o limite na pesquisa com marca", async () => {
    const read = vi.fn(async (_field: string, _query: string, _page: number) => ({ items: [{ code: "1", description: "Chocolate KitKat" }], totalPages: 80 }));
    await consult(read, "chocolate", 2, false);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith("description", "chocolate", 2, 20);
    read.mockClear();
    expect((await consult(read, "chocolate#kitkat", 0, true)).partial).toBe(true);
    expect(read.mock.calls.every(call => call[2] === 0)).toBe(true);
  });

  it("usa a marca como semente quando o nome genérico ocupa muitas páginas", async () => {
    const row = { code: "8", description: "Chocolate Kit Kat 41g" };
    const read = vi.fn(async (_field: string, seed: string) => ({
      items: seed === "kit kat" ? [row] : [{ code: "7", description: "Chocolate Garoto" }],
      totalPages: seed === "chocolate" ? 80 : 1,
    }));
    expect((await consult(read, "chocolate#kitkat", 0, false)).items).toEqual([row]);
    expect(read.mock.calls.map(call => call[1])).toEqual(["chocolate", "kitkat", "kit kat"]);
  });

  it("nunca escolhe um preço de outro EAN ou de um código ambíguo", () => {
    const a = { code: "001", barCode: "7890123" }, b = { code: "001", barCode: "7890124" };
    expect(exactProduct([a, b], "001", "7890124")).toBe(b);
    expect(exactProduct([a], "001", "7890124")).toBeNull();
    expect(exactProduct([a, b], "001", "")).toBeNull();
  });

  it("destaca onde o trecho bateu e mantém sugestões locais sem preço", () => {
    const stored = { code: "2036932", barcode: "7892840822743", description: "Toddy" };
    const fields = queryIdentifiers(stored, "92840");
    expect(fields.map(field => [field.label, field.start])).toEqual([["EAN", 2], ["Código interno", -1]]);
    const local = [{ id: "p", code: "00192840", name: "Produto local", searchName: "", category: "", unit: "un" }];
    const hints = matchingConsultationHints("92840", [stored], [stored], local);
    expect(hints).toEqual([{ code: "00192840", barcode: "", description: "Produto local", catalog: true }]);
  });
});
