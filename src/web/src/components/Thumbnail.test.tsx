import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { contentIcons } from './ContentPill';
import { TECH_LOGOS } from './techLogos';
import { Illustration, Thumbnail } from './Thumbnail';

const draw = (ui: Parameters<typeof render>[0]) => {
  const { container } = render(ui);
  return container.firstElementChild as HTMLElement;
};
const markPath = (root: HTMLElement) =>
  root.querySelector('.thumb-mark path')?.getAttribute('d') ?? '';
const signPath = (kind: keyof typeof contentIcons) => {
  const Sign = contentIcons[kind];
  return draw(<Sign />)
    .querySelector('path')
    ?.getAttribute('d');
};

describe('Thumbnail', () => {
  it('gives the same content the same cloth, and another content another one', () => {
    const cloth = (name: string, tags: string[]) =>
      draw(<Thumbnail name={name} tags={tags} kind="article" />).querySelector('.thumb-cloth')
        ?.innerHTML;
    expect(cloth('Relire', ['agents'])).toBe(cloth('Relire', ['agents']));
    expect(cloth('Relire', ['agents'])).not.toBe(cloth('Mesurer', ['agents']));
    expect(cloth('Relire', ['agents'])).not.toBe(cloth('Relire', ['securite']));
  });

  it('wears the cover its author chose, small and large, and keeps its medallion', () => {
    const look = { name: 'Relire', tags: ['python'], kind: 'understand' } as const;
    const cover = { variant: 14, family: 'maps' } as const;
    for (const draws of [
      [<Thumbnail key="own" {...look} />, <Thumbnail key="chosen" {...look} cover={cover} />],
      [<Illustration key="own" {...look} />, <Illustration key="chosen" {...look} cover={cover} />],
    ]) {
      const [own, chosen] = draws.map(draw);
      expect(own?.querySelector('[fill="#1a7a70"]')).toBeNull();
      expect(chosen?.querySelector('[fill="#1a7a70"]')).not.toBeNull();
      expect(markPath(chosen as HTMLElement)).toBe(markPath(own as HTMLElement));
    }
  });

  it('holds the official logo of the first subject that has one', () => {
    const root = draw(
      <Thumbnail name="Tester" tags={['tests', 'python', 'go']} kind="understand" />,
    );
    expect(markPath(root)).toBe(TECH_LOGOS.python.path);
  });

  it('holds the sign of the kind when no subject has a logo', () => {
    expect(markPath(draw(<Thumbnail name="Relire" tags={['equipe']} kind="question" />))).toBe(
      signPath('question'),
    );
    expect(markPath(draw(<Thumbnail name="Relire" kind="resource" />))).toBe(signPath('resource'));
  });

  it('is woven in the given subjects when the content has no tag of its own', () => {
    const root = draw(<Thumbnail name="Nimba" subjects={['maps']} kind="resource" />);
    expect(root.querySelector('[fill="#1a7a70"]')).not.toBeNull();
  });

  it('is hidden from screen readers and loads nothing', () => {
    const root = draw(<Thumbnail name="Relire" tags={['go']} kind="article" />);
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root.querySelector('img, image, [id]')).toBeNull();
    expect(root).toHaveTextContent('');
  });

  it('stays light in a list of fifty rows', () => {
    const tags = [['agents', 'api', 'reseau'], ['python'], [], ['securite', 'docker'], ['data']];
    const { container } = render(
      Array.from({ length: 50 }, (_, i) => (
        <Thumbnail
          key={i}
          name={`Contenu numéro ${String(i)}`}
          tags={tags[i % 5] ?? []}
          kind="question"
        />
      )),
    );
    expect(container.querySelectorAll('*').length).toBeLessThanOrEqual(50 * 12);
  });
});

describe('Illustration', () => {
  it('keeps the sign of the kind in its medallion, even when a subject has a logo', () => {
    const root = draw(<Illustration name="Relire" tags={['python']} kind="understand" />);
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(markPath(root)).toBe(signPath('understand'));
  });

  it('is wide and low as a banner', () => {
    const root = draw(<Illustration name="Relire" kind="apply" isBanner />);
    expect(root).toHaveClass('is-banner');
    expect(root.querySelector('.thumb-cloth')).toHaveAttribute('viewBox', '0 0 1200 150');
  });
});
