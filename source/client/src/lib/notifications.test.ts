import { it, expect } from "vitest";
import "../../public/nrd-notification-policy.js";
const policy = (globalThis as any).NrdNotificationPolicy;
const data = {
  type: "NEW_ENCARTE",
  encarteId: "44",
  encarteName: "Encarte FDS",
  startDate: "2026-10-24T00:00:00",
  endDate: "2026-10-25T23:59:59",
};
const now = Date.parse("2026-10-24T12:00:00Z");
it("matches Android simple and detailed modes with a single stable notification ID", () => {
  expect(policy.content({ data }, { encarteMode: "OFF" }, now)).toBeNull();
  const simple = policy.content({ data }, { encarteMode: "SIMPLE" }, now),
    detailed = policy.content({ data }, { encarteMode: "DETAILED" }, now);
  expect(simple.title).toBe("Novo encarte disponível");
  expect(detailed.title).toBe("Novo Encarte: Encarte FDS");
  expect(detailed.body).toContain("24/10 a 25/10");
  expect(simple.id).toBe(detailed.id);
  expect(detailed.url).toBe("/?encarte=44");
});
it("suppresses expired, future and disabled notifications before they enter history", () => {
  expect(
    policy.content(
      { data },
      { encarteMode: "SIMPLE" },
      Date.parse("2026-10-26T12:00:00Z")
    )
  ).toBeNull();
  expect(
    policy.content(
      { data },
      { encarteMode: "SIMPLE" },
      Date.parse("2026-10-23T12:00:00Z")
    )
  ).toBeNull();
  expect(
    policy.content({ data }, { enabled: false, encarteMode: "DETAILED" }, now)
  ).toBeNull();
  expect(
    policy.content(
      { data: { type: "CODE_CHANGED" } },
      { codeChanged: false },
      now
    )
  ).toBeNull();
});
it("does not navigate notifications to untrusted external destinations", () => {
  expect(
    policy.content(
      { data: { type: "NEW_PRODUCT", url: "https://evil.test" } },
      {},
      now
    ).url
  ).toBe("/");
});

it("shows the same product and code events without treating private events as public", () => {
  expect(policy.content({ data: { type: "NEW_PRODUCT", title: "Produto adicionado", productCode: "00123" } }, {}, now)?.url)
    .toBe("/?product=00123");
  for (const type of ["CODE_CHANGED", "INFO_CHANGED", "NAME_CHANGED"]) {
    expect(policy.content({ data: { type } }, {}, now)?.type).toBe(type);
    expect(policy.content({ data: { type } }, { codeChanged: false }, now)).toBeNull();
  }
  for (const type of ["SCHEDULE_CHANGED", "NEW_MAIL_DOCUMENTS", "STORE_OFFER_ALERT", "UNKNOWN"]) {
    expect(policy.content({ data: { type, title: "Privado" } }, {}, now)).toBeNull();
  }
  expect(policy.content({ data: { title: "Sem tipo" } }, {}, now)).toBeNull();
});

it("respects training and promotion opt-in preferences", () => {
  const training = { data: { type: "NEW_TRAINING", trainingId: "intro" } };
  expect(policy.content(training, {}, now)).toBeNull();
  expect(policy.content(training, { trainingEnabled: true }, now)?.url).toBe("/?treinamento=intro");
  const promotion = { data: { type: "PROMOTION_UPDATED" } };
  expect(policy.content(promotion, {}, now)?.url).toBe("/?promocoes=1");
  expect(policy.content(promotion, { promotionUpdated: false }, now)).toBeNull();
});

it("never delivers Android update notices even with an opt-in from an older PWA", () => {
  expect(policy.normalize({ appUpdate: true, productAdded: false }).appUpdate).toBe(false);
  expect(policy.normalize({ appUpdate: true, productAdded: false }).productAdded).toBe(false);
  expect(policy.content({ data: { type: "APP_UPDATE" } }, { appUpdate: true }, now)).toBeNull();
});

it("excludes prior Android update notices from the PWA history", async () => {
  const { isPwaHistoryNotification } = await import("./notificationHistory");
  expect(["NEW_PRODUCT", "APP_UPDATE", "CODE_CHANGED", "NEW_ENCARTE"].filter(isPwaHistoryNotification))
    .toEqual(["NEW_PRODUCT", "CODE_CHANGED", "NEW_ENCARTE"]);
});
