import { afterEach, expect, it, vi } from "vitest";
import { fetchPublicCatalog } from "./publicCatalog";

const row = (id: string) => ({
  name: `projects/appcodigo-7f245/databases/(default)/documents/products/${id}`,
  fields: { name: {stringValue: "Produto"}, code: {stringValue: id}, timestamp: {integerValue: "89"} },
});
afterEach(() => vi.unstubAllGlobals());
it("loads all pages and preserves the string code", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({documents:[row("001")],nextPageToken:"next"}))
    .mockResolvedValueOnce(Response.json({documents:[row("002")]}));
  vi.stubGlobal("fetch", fetch);
  expect(await fetchPublicCatalog(new AbortController().signal)).toMatchObject([{code:"001",timestamp:89},{code:"002"}]);
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get("pageToken")).toBe("next");
});
it("rejects an incomplete read instead of replacing the last cache", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({documents:[row("001")],nextPageToken:"next"}))
    .mockResolvedValueOnce(new Response(null,{status:503})));
  await expect(fetchPublicCatalog(new AbortController().signal)).rejects.toThrow("Catálogo indisponível");
});
