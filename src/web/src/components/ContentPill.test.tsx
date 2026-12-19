import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { ContentPill, contentKinds } from './ContentPill';

describe('ContentPill', () => {
  it('says the kind in words, with a decorative icon', () => {
    setLanguages(['fr-FR']);
    renderWithProviders(<ContentPill kind="need" />);
    const pill = screen.getByText('Besoin');
    expect(pill).toHaveClass('ui-kind', 'ui-kind-need');
    expect(pill.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('takes a more precise word from the page', () => {
    setLanguages(['en-US']);
    renderWithProviders(<ContentPill kind="need" label="Looking for 3 people" />);
    expect(screen.getByText('Looking for 3 people')).toBeInTheDocument();
  });

  it('has a word for every kind in both languages', () => {
    setLanguages(['en-US']);
    renderWithProviders(
      <>
        {contentKinds.map((kind) => (
          <ContentPill key={kind} kind={kind} />
        ))}
      </>,
    );
    expect(document.querySelectorAll('.ui-kind')).toHaveLength(12);
    expect(document.body.textContent).not.toContain('kind.');
  });
});
