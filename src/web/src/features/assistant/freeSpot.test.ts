import { describe, expect, it } from 'vitest';
import { freeSpot } from './freeSpot';

const button = { top: 800, bottom: 864, left: 1192, right: 1256 };
const control = (top: number, left = 1100, right = 1224) => ({
  top,
  bottom: top + 40,
  left,
  right,
});

describe('freeSpot', () => {
  it('stays in place when nothing is under the button', () => {
    expect(freeSpot(button, [], 60)).toBe(0);
    expect(freeSpot(button, [control(820, 300, 900), control(700)], 60)).toBe(0);
  });

  it('moves up just enough to leave a control free', () => {
    const shift = freeSpot(button, [control(820)], 60);
    expect(button.bottom - shift).toBeLessThanOrEqual(820 - 6);
    expect(shift).toBeLessThan(64);
  });

  it('finds the gap between two controls, or goes above them', () => {
    const shift = freeSpot(button, [control(820), control(770)], 60);
    expect(button.bottom - shift).toBeLessThanOrEqual(764);
  });

  it('stays in place when every spot is taken', () => {
    const wall = Array.from({ length: 30 }, (_, i) => control(i * 40));
    expect(freeSpot(button, wall, 60)).toBe(0);
  });
});
