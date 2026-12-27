import { describe, expect, it, vi } from "vitest";
import { imageProviders, manualPhoto, providerOrder, safeProviderUrl, validPhotoCode, resolveProductImage, type ImageResult } from "./productImagePolicy";
const ean = "7891132165674";
describe("Mestre image policy", () => {
  it("uses saved order and does not re-enable explicitly disabled sources", () => {
    expect(providerOrder([...imageProviders].reverse(), ["cosmos","raia","mateus"])).toEqual(["mateus","raia","cosmos"]);
    expect(providerOrder(imageProviders, [])).toEqual([]);
  });
  it("matches Android migration of previously saved lists", () => {
    expect(providerOrder(["raia","cosmos","promofarma","carone","mateus","mercadolivre"],["raia","cosmos"])).toEqual(["raia","cosmos","varanda","ciawhisky"]);
    expect(providerOrder(null,null)).toEqual(imageProviders);
  });
  it("preserves exact manual overrides and intentional removals", () => {
    const photos = {[ean]:"https://example.org/ean.jpg", "123":"https://example.org/code.jpg"};
    expect(manualPhoto(photos,"123","0"+ean)).toContain("ean.jpg");
    expect(manualPhoto({...photos,[ean]:""},"123",ean)).toBeUndefined();
    expect(manualPhoto({"123":"https://user:password@example.org/a.jpg"},"123","")).toBeUndefined();
  });
  it("requires valid GTIN check digits", () => {
    for (const n of [ean,"7891132165407","7891132165421","7891132165445","7891132165834","7891132165858","7896045111824"]) expect(validPhotoCode(n)).toBe(true);
    expect(validPhotoCode("7891132165675")).toBe(false);
    expect(validPhotoCode("2040720002")).toBe(false);
    expect(validPhotoCode("0000000000000")).toBe(false);
  });
  it("accepts specific HTTPS provider hosts and paths only", () => {
    expect(safeProviderUrl("https://product-data.raiadrogasil.io/images/3483834.webp","raia")).toBe(true);
    expect(safeProviderUrl("https://product-data.raiadrogasil.io.evil.test/images/3483834.webp","raia")).toBe(false);
    expect(safeProviderUrl("https://ik.imagekit.io/other/products/image.png","mateus")).toBe(false);
    expect(safeProviderUrl("https://cdn-cosmos.bluesoft.com.br/products/"+ean,"cosmos")).toBe(false);
  });
});
describe("ordered exact photo pipeline", () => {
  it("manual saved photo wins without a network lookup", async () => {
    const official = vi.fn(), provider = vi.fn();
    const result = await resolveProductImage({ photos:{[ean]:"https://example.org/manual.jpg"}, sources:["raia","cosmos"] }, ["catalog.jpg"],"123",ean,{official,provider,canShow:async()=>true});
    expect(result).toBe("https://example.org/manual.jpg");
    expect(official).not.toHaveBeenCalled(); expect(provider).not.toHaveBeenCalled();
  });
  it("uses initial and official before external providers", async () => {
    const official = vi.fn(async()=>({images:["official.jpg"]})), provider = vi.fn();
    const result = await resolveProductImage({photos:{},sources:["raia","cosmos"]}, ["bad.jpg"],"123",ean,{official,provider,canShow:async u=>u==="official.jpg"});
    expect(result).toBe("official.jpg");expect(provider).not.toHaveBeenCalled();
  });
  it("proceeds in saved order and stops at the first rendered image, including binary Cosmos", async () => {
    const official = vi.fn(async()=>({images:[]}));
    const provider = vi.fn(async (source: string, _barcode: string): Promise<ImageResult> => source==="raia"?{images:["bad.jpg"]}:{images:[],blob:new Blob(["raster"],{type:"image/jpeg"})});
    const result = await resolveProductImage({photos:{},sources:["raia","cosmos","mateus"]},[],"123",ean,{official,provider,canShow:async u=>u==="blob:valid",createBlob:()=>"blob:valid",discardBlob:()=>{}});
    expect(result).toBe("blob:valid");
    expect(provider.mock.calls).toEqual([["raia",ean],["cosmos",ean]]);
  });
  it("does not send an ERP code as EAN or approximate names to external providers", async () => {
    const provider = vi.fn();
    await resolveProductImage({photos:{},sources:["cosmos"]},[],"2040720002","",{official:async()=>({images:[]}),provider,canShow:async()=>false});
    expect(provider).not.toHaveBeenCalled();
  });
  it("uses the verified official EAN when the page lacks it", async () => {
    const provider=vi.fn(async()=>({images:["photo.jpg"]}));
    const result = await resolveProductImage({photos:{},sources:["cosmos"]},[],"123","",{official:async()=>({images:[],barcode:ean}),provider,canShow:async()=>true});
    expect(result).toBe("photo.jpg");expect(provider.mock.calls[0]).toEqual(["cosmos",ean]);
  });
});

it("flags transient lookup failures for bounded mounted revalidation, not confirmed misses",async()=>{
 const transient=vi.fn();
 await resolveProductImage({photos:{},sources:["cosmos"]},[],"123",ean,{
  official:async()=>({images:[],temporary:true}),provider:async()=>({images:[]}),canShow:async()=>false,onTemporary:transient
 });
 expect(transient).toHaveBeenCalled();
 transient.mockClear();
 await resolveProductImage({photos:{},sources:["cosmos"]},[],"123",ean,{
  official:async()=>({images:[]}),provider:async()=>({images:[]}),canShow:async()=>false,onTemporary:transient
 });
 expect(transient).not.toHaveBeenCalled();
});
