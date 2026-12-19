import { describe, expect, it } from 'vitest';
import { AFRICA_COUNTRIES } from '../../components/countries';
import { CITIES } from './globeData';
import { countryPoint, placeCard, projectPoint, VIEW, wovenBands } from './mapPlaces';

describe('projectPoint', () => {
  it('uses the projection of the map: Dakar falls on its city', () => {
    const [x, y] = projectPoint(14.69, -17.44);
    const dakar = CITIES[4];
    expect(Math.hypot(x - dakar[0], y - dakar[1])).toBeLessThan(2);
  });
});

describe('countryPoint', () => {
  it('knows every country the API accepts, and nothing else', () => {
    for (const code of AFRICA_COUNTRIES) expect(countryPoint(code), code).not.toBeNull();
    expect(countryPoint('FR')).toBeNull();
    expect(countryPoint(null)).toBeNull();
  });
});

describe('wovenBands', () => {
  it('keeps the whole map in a few paths', () => {
    const bands = wovenBands();
    expect(bands.length).toBeGreaterThan(10);
    expect(bands.length).toBeLessThan(40);
    const marks = bands.reduce((sum, band) => sum + band.count, 0);
    expect(marks).toBe(1671);
    for (const band of bands) expect(band.d).not.toMatch(/NaN|undefined/);
  });
});

describe('placeCard', () => {
  const box = { width: 600, height: 636, drawingWidth: 600, drawingHeight: 636 };
  const card = { width: 216, height: 66 };
  const point = projectPoint(12.7, -1.4);

  it('joins the country to the edge of the card', () => {
    const place = placeCard({ box, card, point, spot: 0, overhang: 0 });
    expect(place).not.toBeNull();
    const [from, , to] = (place?.thread ?? '').split(/[MQ]| (?=[-\d.]+ [-\d.]+$)/).filter(Boolean);
    expect(from).toBe(`${point[0].toFixed(1)} ${point[1].toFixed(1)}`);
    expect(to).toBeDefined();
    expect(place?.x).toBeGreaterThanOrEqual(0);
    expect((place?.x ?? 0) + card.width).toBeLessThanOrEqual(box.width);
  });

  it('keeps the card inside a narrow map for every spot', () => {
    const narrow = { width: 312, height: 331, drawingWidth: 312, drawingHeight: 331 };
    for (let spot = 0; spot < 12; spot += 1) {
      const place = placeCard({
        box: narrow,
        card: { width: 184, height: 56 },
        point,
        spot,
        overhang: 0,
      });
      expect(place?.x).toBeGreaterThanOrEqual(0);
      expect((place?.x ?? 0) + 184).toBeLessThanOrEqual(312);
      expect((place?.y ?? 0) + 56).toBeLessThanOrEqual(331);
    }
  });

  it.each([
    ['no width', { ...box, width: 0 }],
    ['no height', { ...box, height: 0 }],
    ['no drawing', { ...box, drawingWidth: 0 }],
  ])('draws nothing in a box with %s, instead of a broken path', (_, empty) => {
    expect(placeCard({ box: empty, card, point, spot: 0, overhang: 0 })).toBeNull();
  });

  it('never divides by zero when the card sits right on the country', () => {
    const center = {
      width: 2 * ((point[0] - VIEW.x) * (600 / VIEW.width)),
      height: 10,
    };
    const place = placeCard({ box, card: center, point, spot: 0, overhang: 0 });
    expect(place?.thread ?? '').not.toMatch(/NaN|Infinity/);
  });
});
