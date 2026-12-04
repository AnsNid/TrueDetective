export interface TextBounds {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
}

export function isTextClipped(bounds: TextBounds, shortened = false): boolean {
  return bounds.clientWidth > 0 && bounds.clientHeight > 0 && (
    shortened || bounds.scrollWidth > bounds.clientWidth || bounds.scrollHeight > bounds.clientHeight
  );
}

interface Size {
  width: number;
  height: number;
}

interface AnchorBounds {
  left: number;
  top: number;
  bottom: number;
}

const VIEWPORT_INSET = 8;
const ANCHOR_GAP = 6;
const MAX_HEIGHT = 360;

export function placeOverflowPreview(anchor: AnchorBounds, card: Size, viewport: Size) {
  const margin = VIEWPORT_INSET;
  const height = Math.min(card.height, MAX_HEIGHT, Math.max(0, viewport.height - margin * 2));
  const width = Math.min(card.width, Math.max(0, viewport.width - margin * 2));
  const above = Math.max(0, anchor.top - ANCHOR_GAP - margin);
  const below = Math.max(0, viewport.height - anchor.bottom - ANCHOR_GAP - margin);
  const placeBelow = below >= height || below >= above;
  const room = placeBelow ? below : above;
  const maxHeight = room < Math.min(height, 96) ? height : Math.min(height, room);
  const top = placeBelow ? anchor.bottom + ANCHOR_GAP : anchor.top - ANCHOR_GAP - maxHeight;

  return {
    left: Math.max(margin, Math.min(anchor.left, viewport.width - margin - width)),
    top: Math.max(margin, Math.min(top, viewport.height - margin - maxHeight)),
    maxHeight,
  };
}
