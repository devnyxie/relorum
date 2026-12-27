export interface PanelLayout {
  // Room for bars and shares.
  wide: boolean;
  // No room for "so far" on the opened month's name.
  compact: boolean;
  // Width of the opened month and its distance to the list, in px.
  block: number;
  gap: number;
}

export const isWide = (cardWidth: number) => cardWidth >= 640;

const NARROW_GAP = 12;
// Fits the longest category name beside a four-digit amount.
const NARROW_LIST = 164;
const NARROW_MOST = 128;
const SO_FAR_ROOM = 84;

// On a phone the month keeps its width from the river, `monthWidth`, as far as the list leaves room.
export function panelLayout(cardWidth: number, monthWidth: number): PanelLayout {
  if (isWide(cardWidth)) return { wide: true, compact: false, block: Math.min(280, cardWidth * 0.31), gap: 32 };
  const block = Math.max(0, Math.min(monthWidth, NARROW_MOST, cardWidth - NARROW_GAP - NARROW_LIST));
  return { wide: false, compact: block < SO_FAR_ROOM, block, gap: NARROW_GAP };
}
