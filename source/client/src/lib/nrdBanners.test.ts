import { describe, expect, it } from "vitest";
import { bannerDate, bannerFieldsFor, bannerSnapshot, bannerTransform, bannerUrls, decodePublicBanners, decodePublicVisibility, heroBanner, mergeThemeBanners, publicSettingsEndpoint, readBanners, scheduledBanner } from "./nrdBanners";

const row = (id: string, startDate: string, endDate = "") => ({
  id, url: `https://example.com/${id}.png`, startDate, endDate, isActive: true,
});
describe("fundos do Painel Mestre no PWA", () => {
  it("prioriza o agendamento do tema, depois o fundo padrão publicado", () => {
    const config = readBanners({
      appearanceThemeBackgrounds: { multicolor: [row("older", "2026-12-01"), row("today", "2026-12-08", "2026-12-08")] },
      appearanceDefaultThemeBackgrounds: { glass: { url: "https://example.com/glass.png" } },
    });
    expect(heroBanner(config, "multicolor", "2026-12-08")?.id).toBe("today");
    expect(heroBanner(config, "multicolor", "2026-12-09")?.id).toBe("older");
    expect(heroBanner(config, "glass", "2026-12-09")?.id).toBe("default-glass");
    expect(heroBanner(config, "red", "2026-12-09")).toBeNull();
  });

  it("separa o fundo de Consultar Preços e respeita a virada de Natal/RN", () => {
    const config = readBanners({
      appearanceThemeBackgrounds: { multicolor: [row("home", "2026-12-01")] },
      appearanceConsultationBackgrounds: [row("bad", ""), row("consultation", "2026-12-01", "2026-12-08")],
    });
    const before = bannerDate(new Date("2026-12-09T02:59:59Z"));
    const after = bannerDate(new Date("2026-12-09T03:00:00Z"));
    expect(before).toBe("2026-12-08");
    expect(scheduledBanner(config.consultation, before)?.id).toBe("consultation");
    expect(scheduledBanner(config.consultation, after)).toBeNull();
  });

  it("decodifica os fundos públicos do Firestore e ignora outros campos", () => {
    const fields = decodePublicBanners({ fields: {
      privateSetting: { stringValue: "ignored" },
      appearanceConsultationBackgrounds: { arrayValue: { values: [{ mapValue: { fields: {
        url: { stringValue: "https://example.com/banner.png" }, id: { stringValue: "dal" },
        isActive: { booleanValue: true }, startDate: { stringValue: "2026-12-08" },
        imageOffsetX: { doubleValue: 0.2 }, imageScale: { integerValue: "2" },
      } } }] } },
    } });
    expect(fields).not.toHaveProperty("privateSetting");
    expect(bannerSnapshot(readBanners(fields))).not.toHaveProperty("privateSetting");
    const active = scheduledBanner(readBanners(fields).consultation, "2026-12-08");
    expect(active?.id).toBe("dal");
    expect(bannerTransform(active!)).toContain("translate(10%, 0%) scale(2)");
  });

  it("usa uma imagem direta para o Drive e preserva resource keys e versões", () => {
    expect(bannerUrls("https://drive.google.com/uc?export=download&id=abc-01")[0])
      .toBe("https://lh3.googleusercontent.com/d/abc-01");
    expect(bannerUrls("https://drive.google.com/file/d/abc-01/view?resourcekey=share")[0]).toContain("resourcekey=share");
    expect(bannerUrls("https://lh3.googleusercontent.com/d/abc-01?v=2")).toEqual(["https://lh3.googleusercontent.com/d/abc-01?v=2"]);
    expect(bannerUrls("javascript:alert(1)")).toEqual([]);
  });
});

it("requests visibility separately from the selected theme and preserves explicit disabled switches", () => {
  expect(new URL(publicSettingsEndpoint(bannerFieldsFor("green"))).searchParams.getAll("mask.fieldPaths")).toEqual([
    "appearanceDefaultThemeBackgrounds.green", "appearanceThemeBackgrounds.green", "appearanceConsultationBackgrounds",
  ]);
  expect(decodePublicVisibility({ fields: {
    pwaShowPromotions: { booleanValue: false }, pwaShowPriceConsultation: { booleanValue: true },
    training: { booleanValue: true },
  } })).toEqual({ pwaShowPromotions: false, pwaShowPriceConsultation: true });
});

it("refreshes only the selected theme and consultation without wiping cached other themes", () => {
  const old = readBanners({
    appearanceThemeBackgrounds: { green: [row("old-green", "2026-12-01")], red: [row("red", "2026-12-01")] },
    appearanceDefaultThemeBackgrounds: { green: { url: "https://example.com/old.png" } },
  });
  const fresh = readBanners({
    appearanceThemeBackgrounds: { green: [row("green", "2026-12-13", "2026-12-13")] },
    appearanceConsultationBackgrounds: [row("prices", "2026-12-13")],
  });
  const merged = readBanners(bannerSnapshot(mergeThemeBanners(old, fresh, "green")));
  expect(heroBanner(merged, "green", "2026-12-13")?.id).toBe("green");
  expect(heroBanner(merged, "green", "2026-12-14")).toBeNull();
  expect(heroBanner(merged, "red", "2026-12-13")?.id).toBe("red");
  expect(scheduledBanner(merged.consultation, "2026-12-13")?.id).toBe("prices");
});

it("keeps Expressivo distinct from Glass Soft and a missing price flag distinct from false", () => {
  const config = readBanners({appearanceDefaultThemeBackgrounds: {
    expressive: {url:"https://example.com/expressive.webp"}, glass: {url:"https://example.com/soft.webp"},
  }});
  expect(heroBanner(config, "expressive", "2026-12-14")?.url).toContain("expressive.webp");
  expect(heroBanner(config, "glass", "2026-12-14")?.url).toContain("soft.webp");
  expect(decodePublicVisibility({fields:{appearanceTheme:{stringValue:"expressive"}}})).toEqual({appearanceTheme:"expressive"});
  expect(decodePublicVisibility({fields:{pwaShowPriceConsultation:{booleanValue:false}}})).toEqual({pwaShowPriceConsultation:false});
});
