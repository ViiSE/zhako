export type PanelWidthSpec = Readonly<{
  min: number;
  max: number;
  defaultWidth: number;
  wideWidth: number;
}>;

export const CHAT_PANEL_WIDTH: PanelWidthSpec = {
  min: 280,
  max: 640,
  defaultWidth: 320,
  wideWidth: 520,
};

export const MUSIC_PANEL_WIDTH: PanelWidthSpec = {
  min: 280,
  max: 640,
  defaultWidth: 320,
  wideWidth: 520,
};

export const SOUNDBOARD_PANEL_WIDTH: PanelWidthSpec = {
  min: 280,
  max: 640,
  defaultWidth: 300,
  wideWidth: 520,
};

export const CHAT_WIDTH_MIN = CHAT_PANEL_WIDTH.min;
export const CHAT_WIDTH_MAX = CHAT_PANEL_WIDTH.max;
export const CHAT_WIDTH_DEFAULT = CHAT_PANEL_WIDTH.defaultWidth;
export const CHAT_WIDTH_WIDE = CHAT_PANEL_WIDTH.wideWidth;

/** The grid needs at least ~360 px next to the panel on desktop. */
export function maxPanelWidth(spec: PanelWidthSpec, viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth)) return spec.max;
  return Math.max(spec.min, Math.min(spec.max, Math.round(viewportWidth) - 360));
}

export function clampPanelWidth(
  value: unknown,
  spec: PanelWidthSpec,
  viewportWidth = spec.max + 360,
): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return spec.defaultWidth;
  return Math.min(maxPanelWidth(spec, viewportWidth), Math.max(spec.min, Math.round(parsed)));
}

export function panelWideThreshold(spec: PanelWidthSpec): number {
  return (spec.defaultWidth + spec.wideWidth) / 2;
}

export function isPanelWide(current: number, spec: PanelWidthSpec): boolean {
  return current >= panelWideThreshold(spec);
}

export function togglePanelWidth(
  current: number,
  spec: PanelWidthSpec,
  viewportWidth: number,
): number {
  return current < panelWideThreshold(spec)
    ? clampPanelWidth(spec.wideWidth, spec, viewportWidth)
    : clampPanelWidth(spec.defaultWidth, spec, viewportWidth);
}

/** Chat wrappers kept for existing callers and tests. */
export function maxChatWidth(viewportWidth: number): number {
  return maxPanelWidth(CHAT_PANEL_WIDTH, viewportWidth);
}

export function clampChatWidth(value: unknown, viewportWidth = CHAT_WIDTH_MAX + 360): number {
  return clampPanelWidth(value, CHAT_PANEL_WIDTH, viewportWidth);
}

export function toggleChatWidth(current: number, viewportWidth: number): number {
  return togglePanelWidth(current, CHAT_PANEL_WIDTH, viewportWidth);
}
