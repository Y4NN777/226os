/** The sides of a box on the screen, as `getBoundingClientRect` gives them. */
export interface Box {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Air kept between the button and a control, in px. */
const MARGIN = 6;
/** How far each try moves up, in px. */
const STEP = 8;

/**
 * How far up a fixed button has to move so that it covers no control. It stays in place when the
 * place is free, and when nothing free is left under `ceiling`.
 */
export function freeSpot(button: Box, controls: readonly Box[], ceiling: number): number {
  const isFree = (shift: number) =>
    controls.every(
      (box) =>
        box.right + MARGIN <= button.left ||
        box.left - MARGIN >= button.right ||
        box.bottom + MARGIN <= button.top - shift ||
        box.top - MARGIN >= button.bottom - shift,
    );
  for (let shift = 0; button.top - shift >= ceiling; shift += STEP) {
    if (isFree(shift)) return shift;
  }
  return 0;
}
