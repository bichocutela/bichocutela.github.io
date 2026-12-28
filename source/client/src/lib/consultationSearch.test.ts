import { describe, expect, it, vi } from "vitest";
import { collectDescription, consult, descriptionKey, descriptionSeeds, exactProduct, identifierRank } from "../../../../supabase/functions/product-consultation/search";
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
    expect(read).toHaveBeenCalledWith("description", "chocolate", 0, 250);
    expect((await consult(read, "Kit Kat#chocolate", 0, false)).items).toEqual([rows[3], rows[0]]);
  });

  it("faz uma segunda busca curta quando a origem distingue acentos", async () => {
    const rows = [{ code: "1", description: "Feijão Tio João" }, { code: "2", description: "Feijão Tio Joãozinho" }];
    const read = vi.fn(async (_field: string, seed: string) => ({ items: seed === "feij" ? rows : [], totalPages: 1 }));
    expect((await consult(read, "feijao#tiojoao", 0, true)).items).toEqual([rows[0]]);
    expect(read.mock.calls.map(call => call[1])).toContain("feij");
    expect(read.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("limita consultas comuns e preserva o limite na pesquisa com marca", async () => {
    const read = vi.fn(async (_field: string, _query: string, _page: number) => ({ items: [{ code: "1", description: "Chocolate KitKat" }], totalPages: 80 }));
    expect((await consult(read, "chocolate", 2, false)).partial).toBe(true);
    expect(read.mock.calls.length).toBeLessThanOrEqual(24);
    expect(read).toHaveBeenCalledWith("description", "chocolate", 0, 250);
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
    expect(read.mock.calls.map(call => call[1])).toEqual(expect.arrayContaining(["chocolate", "kitkat", "kit kat"]));
    expect(read.mock.calls.length).toBeLessThanOrEqual(24);
  });



  it("une produto e marca com ou sem acentos em qualquer ordem, mesmo em campos separados", async () => {
    const rows = [
      {code:"1",description:"Feijão Nordestão Carioca"},
      {code:"2",description:"Feijao Nordestao Preto"},
      {code:"3",description:"Feijão Carioca",brand:{name:"Nordestão"}},
      {code:"4",description:"Feijão Outra Marca"},
      {code:"5",description:"Arroz Nordestão"},
      {code:"6",description:"Feijão Nordestãozinho"},
    ];
    const read = vi.fn(async (_field:string,seed:string,page:number,size:number) => {
      const matching = rows.filter(r=>r.description.toLowerCase().includes(seed));
      return {items:matching.slice(page*size,(page+1)*size),totalPages:Math.ceil(matching.length/size)};
    });
    for (const query of ["feijao#nordestao","nordestao#feijao","FEIJÃO#NORDESTÃO","Nordestão#feijão"]) {
      const explicit = await collectDescription(read,query,false);
      expect(explicit.items.map(r=>r.code).sort()).toEqual(["1","2","3"]);
      expect((await collectDescription(read,query,true)).items.map(r=>r.code).sort()).toEqual(["1","2","3"]);
      expect(descriptionKey(query)).toBe(descriptionKey("feijao#nordestao"));
    }
  });

  it("encontra o produto em páginas posteriores e não para após achar uma grafia", async () => {
    const rows = [
      ...Array.from({length:270},(_,i)=>({code:"f"+i, description:"Feijao outra marca "+i})),
      ...Array.from({length:270},(_,i)=>({code:"n"+i, description:"Nordestao arroz "+i})),
      {code:"1",description:"Feijao Nordestao"},
      {code:"2",description:"Feijão Nordestão"}
    ];
    const read = vi.fn(async (_field:string,seed:string,page:number,size:number) => {
      const matching=rows.filter(r=>r.description.toLowerCase().includes(seed));
      return {items:matching.slice(page*size,(page+1)*size),totalPages:Math.ceil(matching.length/size)};
    });
    expect((await collectDescription(read,"nordestao#feijao",false)).items.map(r=>r.code).sort()).toEqual(["1","2"]);
    expect(read.mock.calls.some(call=>call[2]>0)).toBe(true);
  });

  it("mantém Dark e Kit Kat juntos, inclusive com ordem reversa e marca composta", async () => {
    const rows=[{code:"1",description:"Chocolate Kit Kat Dark"},{code:"2",description:"Chocolate KitKat Dark"},
      {code:"3",description:"Chocolate KitKater Dark"},{code:"4",description:"Chocolate Kit Kat branco"},
      {code:"5",description:"Chocolate Kit recheio Kat Dark"},{code:"6",description:"Chocolate Dark",brand:"Kit Kat"}];
    const read=vi.fn(async (_field:string,seed:string)=>({items:rows.filter(r=>r.description.toLowerCase().includes(seed)),totalPages:1}));
    for (const q of ["dark#kitkat","kitkat#dark","DARK#KIT KAT","kit kat#dark"])
      expect((await collectDescription(read,q,false)).items.map(r=>r.code).sort()).toEqual(["1","2","6"]);
  });

  it("une 242 produtos sem acento e 135 com acento, em todas as páginas", async () => {
    const rows = [
      ...Array.from({length:242}, (_, i) => ({ code: "s" + i, barCode: "s" + i, description: "Nordestao produto " + i })),
      ...Array.from({length:135}, (_, i) => ({ code: "a" + i, barCode: "a" + i, description: "Nordestão produto " + i })),
      { code: "outro", description: "Nordeste produto", barCode: "outro" },
    ];
    const read = vi.fn(async (_field: string, seed: string, page: number, size: number) => {
      const matched = rows.filter(row => row.description.toLowerCase().includes(seed));
      return { items: matched.slice(page*size,(page+1)*size), totalCount:matched.length,totalPages: Math.ceil(matched.length/size) };
    });
    const plain = await collectDescription(read, "nordestao", false);
    const accented = await collectDescription(read, "NORDESTÃO", false);
    expect(plain.partial).toBe(false);
    expect(plain.items).toHaveLength(377);
    expect(accented).toEqual(plain);
    expect(descriptionSeeds("nordestão")).toEqual(descriptionSeeds("nordestao"));
    const second = await consult(read, "Nordestão", 1, false);
    expect(second.items).toEqual(plain.items.slice(20,40));
    expect(second.totalCount).toBe(377);
  });

  it("funciona genericamente com cedilha e múltiplos acentos", async () => {
    const rows = ["Açúcar refinado", "Acucar refinado", "Açaí 500ml", "Acai 500ml", "Maçã verde", "Maca verde",
      "Café", "Cafe", "Pão de queijo", "Pao de queijo", "Feijão", "Feijao"]
      .map((description,i)=>({code:String(i),barCode:String(i),description}));
    const read = vi.fn(async (_field:string,seed:string)=>({items:rows.filter(r=>r.description.toLowerCase().includes(seed)),totalPages:1}));
    for (const [a,b] of [["acucar","açúcar"],["acai","açaí"],["maca","maçã"],["cafe","café"],["pao","pão"],["feijao","feijão"]]) {
      const left = await collectDescription(read,a,false);
      expect(left.items).toHaveLength(2);
      expect(left.partial).toBe(false);
      expect(await collectDescription(read,b,false)).toEqual(left);
    }
  });

  it("delimita o autocomplete e não afirma que uma consulta truncada está completa", async () => {
    const read = vi.fn(async () => ({items:[{code:"1",description:"Nordestão"}],totalPages:100}));
    const result = await consult(read,"nordestao",0,true);
    expect(result.partial).toBe(true);
    expect(read.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("mantém o resultado disponível e sinaliza falha de uma grafia alternativa", async () => {
    const read = vi.fn(async (_field:string, seed:string) => {
      if (seed !== "nordestao") throw Error("rate_limited");
      return {items:[{code:"1",description:"Nordestao"}],totalPages:1};
    });
    const result = await consult(read,"nordestão",0,false);
    expect(result.items).toEqual([{code:"1",description:"Nordestao"}]);
    expect(result.partial).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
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
