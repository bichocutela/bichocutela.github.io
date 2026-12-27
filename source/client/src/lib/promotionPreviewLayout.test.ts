import { describe, expect, it } from "vitest";
import { categoryPreviewCount } from "./promotionPreviewLayout";
describe("promotion category previews", () => {
  it("preserves the three-card mobile swipe lane", () => {
    for (const width of [320, 360, 390, 600, 768]) expect(categoryPreviewCount(width, false)).toBe(3);
  });
  it("uses more of the actual content width on desktop", () => {
    expect(categoryPreviewCount(768, true)).toBe(3);
    expect(categoryPreviewCount(784, true)).toBe(4);
    expect(categoryPreviewCount(984, true)).toBe(5);
    expect(categoryPreviewCount(1184, true)).toBe(6);
    expect(categoryPreviewCount(1384, true)).toBe(7);
  });
  it("does not crowd cards near a breakpoint or request an unlimited number of products", () => {
    expect(categoryPreviewCount(983, true)).toBe(4);
    expect(categoryPreviewCount(1183, true)).toBe(5);
    expect(categoryPreviewCount(2560, true)).toBe(7);
    expect(categoryPreviewCount(NaN, true)).toBe(3);
    expect(categoryPreviewCount(0, true)).toBe(3);
  });
});
