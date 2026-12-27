/** A desktop preview shows one full row, matching card width and gap in PromotionsModal.css. */
export function categoryPreviewCount(contentWidth: number, desktop: boolean): number {
  if (!desktop || !Number.isFinite(contentWidth)) return 3;
  const cardWidth = 184;
  const gap = 16;
  const fit = Math.floor((Math.max(0, contentWidth) + gap) / (cardWidth + gap));
  return Math.max(3, Math.min(7, fit));
}
