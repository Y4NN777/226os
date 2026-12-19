import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { chosenCloth, motifPath, subjectsOf, Weave, weaveBands } from './weave';

describe('weave', () => {
  it('gives one name one cloth, and another name another', () => {
    expect(weaveBands('MzansiLM')).toEqual(weaveBands('MzansiLM'));
    expect(weaveBands('MzansiLM')).not.toEqual(weaveBands('Jobsika'));
  });

  it('is symmetrical and fills the whole width', () => {
    const bands = weaveBands('Open Stack', ['blockchain'], 640);
    const half = bands.filter((band) => band.x < 320);
    const total = bands.reduce((sum, band) => sum + band.width, 0);
    expect(total).toBeCloseTo(640, 3);
    for (const band of half) {
      const mirror = 640 - band.x - band.width;
      expect(bands.some((b) => Math.abs(b.x - mirror) < 0.001 && b.fill === band.fill)).toBe(true);
    }
  });

  it('keeps one colour and one motif per subject, whatever the name', () => {
    const chain = (name: string) =>
      new Set(
        weaveBands(name, ['blockchain'])
          .filter((band) => band.motif)
          .map((band) => `${band.fill} ${band.motif ?? ''}`),
      );
    expect(chain('A')).toEqual(chain('B'));
    expect(chain('A').size).toBe(1);
  });

  it('is the same as ever without a choice, and with the first cloth alone', () => {
    const own = { name: 'kora-sdk', subjects: ['code', 'payment'] };
    expect(chosenCloth('kora-sdk', ['code', 'payment'], undefined)).toEqual(own);
    expect(chosenCloth('kora-sdk', ['code', 'payment'], null)).toEqual(own);
    expect(chosenCloth('kora-sdk', ['code', 'payment'], { variant: 0 })).toEqual(own);
  });

  it('gives another cloth per number, and the chosen colour in place of the subjects', () => {
    const cloth = (variant: number) => {
      const { name, subjects } = chosenCloth('kora-sdk', ['code'], { variant });
      return JSON.stringify(weaveBands(name, subjects));
    };
    expect(new Set([0, 1, 2, 3, 4, 5, 998, 999].map(cloth)).size).toBe(8);
    expect(chosenCloth('kora-sdk', ['code'], { variant: 3, family: 'maps' }).subjects).toEqual([
      'maps',
    ]);
  });

  it('keeps a chosen cloth when only the capitals of the name differ', () => {
    expect(chosenCloth('Kora-SDK', [], { variant: 3 })).toEqual(
      chosenCloth('kora-sdk', [], { variant: 3 }),
    );
  });

  it('reads the subjects of known tags once each, and ignores the others', () => {
    expect(subjectsOf(['python', 'go', 'blockchain', 'unknown-tag'])).toEqual([
      'code',
      'blockchain',
    ]);
    expect(subjectsOf([])).toEqual([]);
  });

  it('draws each motif as a path', () => {
    const motifs = [
      'diamond',
      'dashes',
      'steps',
      'chevron',
      'points',
      'bars',
      'dots',
      'cross',
    ] as const;
    const paths = motifs.map((motif) => motifPath(motif, 10, 10, 4));
    expect(new Set(paths).size).toBe(motifs.length);
    for (const path of paths) expect(path).toMatch(/^M[\d.]/);
  });

  it('is decorative and has its own pattern id', () => {
    const { container } = render(
      <>
        <Weave name="a" />
        <Weave name="a" />
      </>,
    );
    const ids = [...container.querySelectorAll('pattern')].map((node) => node.id);
    expect(new Set(ids).size).toBe(2);
    for (const svg of container.querySelectorAll('svg')) {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });
});
