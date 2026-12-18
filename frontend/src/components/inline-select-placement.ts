type VerticalBounds = { top: number; bottom: number };

/** Keep the list inside the visible drawer area, not inside the current field group. */
export function inlineSelectPlacement(anchor: VerticalBounds, viewport: VerticalBounds, count: number) {
  if (anchor.bottom <= viewport.top || anchor.top >= viewport.bottom) return null;
  const below = Math.max(0, viewport.bottom - anchor.bottom - 8);
  const before = Math.max(0, anchor.top - viewport.top - 8);
  const desired = Math.min(240, count * 40 + 12);
  const above = below < desired && before > below;
  return { above, maxHeight: Math.min(desired, above ? before : below) };
}
