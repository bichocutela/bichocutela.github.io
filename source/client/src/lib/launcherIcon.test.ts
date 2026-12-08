import { describe, expect, it } from "vitest";
import { defaultLauncherSettings, launcherFallback, readLauncherSettings, resolveLauncherIcon } from "./launcherIcon";

const resolve = (fields: Record<string, unknown>, date: string) =>
  resolveLauncherIcon(readLauncherSettings(fields)!, new Date(date));

describe("apresentação do ícone do Painel Mestre dentro do PWA", () => {
  it("trata a troca de Natal para Ano Novo na meia-noite de Natal, RN", () => {
    const recurring = { launcherIconCalendarEnabled: true, launcherIconCalendarRevision: 45 };
    expect(resolve(recurring, "2026-12-26T02:59:59Z")).toBe("christmas");
    expect(resolve(recurring, "2026-12-26T03:00:00Z")).toBe("new_year");
    expect(resolve(recurring, "2027-01-02T23:00:00Z")).toBe("new_year");
    expect(resolve(recurring, "2027-01-03T04:00:00Z")).toBe("summer");
  });

  it("calcula Carnaval, Páscoa, Mães e Pais nas datas móveis", () => {
    for (const [date, theme] of [
      ["2027-02-09T12:00:00Z", "carnival"],
      ["2027-03-28T12:00:00Z", "easter"],
      ["2027-05-09T12:00:00Z", "mothers_day"],
      ["2027-08-08T12:00:00Z", "fathers_day"],
    ]) expect(resolveLauncherIcon(defaultLauncherSettings, new Date(date))).toBe(theme);
  });

  it("não repete as datas personalizadas no ano seguinte", () => {
    const custom = {
      launcherIconCalendarEnabled: true,
      launcherIconCalendarRevision: 45,
      launcherIconCalendar: [{ theme: "christmas", startDate: "2026-12-05", endDate: "2026-12-25" }],
    };
    expect(resolve(custom, "2026-12-04T12:00:00Z")).toBe(launcherFallback);
    expect(resolve(custom, "2026-12-05T12:00:00Z")).toBe("christmas");
    expect(resolve(custom, "2027-12-05T12:00:00Z")).toBe(launcherFallback);
  });

  it("respeita o manual mais novo, e só volta ao Glass quando expira", () => {
    const settings = {
      launcherIconCalendarEnabled: true,
      launcherIconCalendarRevision: 40,
      launcherIconTheme: "sao_joao",
      launcherIconRevision: 45,
      launcherIconStartDate: "2026-12-21",
      launcherIconEndDate: "2026-12-22",
    };
    expect(resolve(settings, "2026-12-22T12:00:00Z")).toBe("sao_joao");
    expect(resolve(settings, "2026-12-23T12:00:00Z")).toBe(launcherFallback);
    expect(resolve({ ...settings, launcherIconCalendarRevision: 46 }, "2026-12-22T12:00:00Z")).toBe("christmas");
  });

  it("não usa uma configuração adulterada ou com datas impossíveis", () => {
    expect(readLauncherSettings({ launcherIconCalendar: [{ theme: "christmas", startDate: "2026-02-30", endDate: "2026-12-25" }] })).toBeNull();
    expect(readLauncherSettings({ launcherIconCalendar: [{ theme: "https://invalid.test/icon", startDate: "2026-02-01", endDate: "2026-12-25" }] })).toBeNull();
  });
});
