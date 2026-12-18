type ButtonBounds = { left: number; top: number; width: number; height: number };

/** Returns the button's center and a radius that covers every viewport corner. */
export function getThemeReveal(bounds: ButtonBounds | null, viewportWidth: number, viewportHeight: number) {
  const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
  const x = clamp(bounds ? bounds.left + bounds.width / 2 : viewportWidth / 2, viewportWidth);
  const y = clamp(bounds ? bounds.top + bounds.height / 2 : viewportHeight / 2, viewportHeight);
  // Round upwards and include one pixel to avoid a thin edge on high-DPI screens.
  const radius = Math.ceil(Math.hypot(Math.max(x, viewportWidth - x), Math.max(y, viewportHeight - y))) + 1;
  return { x, y, radius };
}
