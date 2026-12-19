import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { toSlug } from './TagField';
import { tagOptions, topicLabel, topicOf, topicOptions, TOPIC_SLUGS } from './tagOptions';
import { TECH_LOGOS } from './techLogos';
import { TopicList, TopicTag } from './TopicTag';

describe('the topics', () => {
  it('are slugs the API accepts, with a label in both languages that is not the raw slug', () => {
    for (const slug of TOPIC_SLUGS) {
      expect(toSlug(slug)).toBe(slug);
      for (const locale of ['fr', 'en'] as const) {
        expect(topicLabel(slug, locale), slug).not.toBe('');
      }
    }
    expect(topicLabel('securite', 'fr')).toBe('Sécurité');
    expect(topicLabel('securite', 'en')).toBe('Security');
    expect(topicLabel('donnees', 'fr')).toBe('Données ouvertes');
    expect(topicLabel('ci-cd', 'en')).toBe('CI/CD');
  });

  it('cover every suggested tag, so that none is shown raw', () => {
    for (const { value } of tagOptions) expect(topicOf(value), value).toBeDefined();
    expect(topicOptions('en')).toContainEqual({ value: 'securite', label: 'Security' });
    expect(topicOptions('fr').map((option) => option.value)).toEqual(
      tagOptions.map((option) => option.value),
    );
  });

  it('know the English spelling of a French slug', () => {
    expect(topicLabel('security', 'fr')).toBe('Sécurité');
    expect(topicOf('Security')).toBe(topicOf('securite'));
  });

  it('leave an unknown identifier as its author wrote it', () => {
    expect(topicLabel('Mon-Truc', 'fr')).toBe('Mon-Truc');
    expect(topicOf('constructor')).toBeUndefined();
  });
});

describe('TopicTag', () => {
  it('shows the official logo of a technology, decorative beside its name', () => {
    setLanguages(['fr-FR']);
    const { container } = renderWithProviders(<TopicTag id="typescript" />);
    expect(screen.getByText('TypeScript')).toBeInTheDocument();
    const logo = container.querySelector('svg');
    expect(logo).toHaveAttribute('aria-hidden', 'true');
    expect(logo?.querySelector('path')).toHaveAttribute('d', TECH_LOGOS.typescript.path);
    expect(container.querySelector('.topic-dot')).toBeNull();
  });

  it('shows the dot of its family, not a logo, for a subject', () => {
    setLanguages(['en-US']);
    const { container } = renderWithProviders(<TopicTag id="securite" />);
    expect(screen.getByText('Security')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('.topic-dot')).toHaveAttribute('aria-hidden', 'true');
    expect(
      container.querySelector<HTMLElement>('.topic-tag')?.style.getPropertyValue('--topic'),
    ).toBe('#b23a2c');
  });

  it('carries the AGENTS.md mark on the agents subject, in the colour of the text', () => {
    setLanguages(['fr-FR']);
    const { container } = renderWithProviders(<TopicTag id="agents" />);
    expect(screen.getByText('Agents IA')).toBeInTheDocument();
    const path = container.querySelector('svg path');
    expect(path).toHaveAttribute('stroke', 'currentColor');
    expect(path).toHaveAttribute('fill', 'none');
  });

  it('guesses nothing about an unknown identifier', () => {
    setLanguages(['fr-FR']);
    const { container } = renderWithProviders(<TopicTag id="kalimba-x" />);
    expect(screen.getByText('kalimba-x')).toBeInTheDocument();
    expect(container.querySelector('svg, .topic-dot')).toBeNull();
    expect(container.querySelector('.topic-tag')).not.toHaveAttribute('style');
  });

  it('lists topics, as links when they filter', () => {
    setLanguages(['fr-FR']);
    renderWithProviders(
      <TopicList
        ids={['go', 'donnees']}
        label="Sujets"
        hrefFor={(id) => `/build?technology=${id}`}
      />,
    );
    const list = within(screen.getByRole('list', { name: 'Sujets' }));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    // The address keeps the identifier, the reader sees the name.
    expect(list.getByRole('link', { name: 'Données ouvertes' })).toHaveAttribute(
      'href',
      '/build?technology=donnees',
    );
  });
});
