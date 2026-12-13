import { describe, expect, it } from "vitest";
import { notificationRegistrationNeedsRefresh } from "./notifications";

describe("assinatura web existente", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  it("repara inscrições ausentes ou legadas que não têm confirmação", () => {
    expect(notificationRegistrationNeedsRefresh(null, now - 1, now)).toBe(true);
    expect(notificationRegistrationNeedsRefresh("legado", 0, now)).toBe(true);
    expect(notificationRegistrationNeedsRefresh("legado", NaN, now)).toBe(true);
  });
  it("só renova de novo depois do prazo ou em caso de relógio inconsistente", () => {
    expect(notificationRegistrationNeedsRefresh("ok", now - 60_000, now)).toBe(false);
    expect(notificationRegistrationNeedsRefresh("ok", now - 43_200_000, now)).toBe(true);
    expect(notificationRegistrationNeedsRefresh("ok", now + 1000, now)).toBe(true);
  });
});
