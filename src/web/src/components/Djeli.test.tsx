import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Djeli } from './Djeli';

describe('Djeli', () => {
  it('gives every head its own clip paths, so removing one never changes another', () => {
    const { container } = render(
      <>
        <Djeli />
        <Djeli state="thinking" />
        <Djeli state="doubt" />
      </>,
    );
    const ids = [...container.querySelectorAll('clipPath')].map((node) => node.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    // The ids go inside url(#…): letters, digits, dashes and underscores only.
    for (const id of ids) expect(id).toMatch(/^[\w-]+$/);
    for (const svg of container.querySelectorAll('svg')) {
      const own = [...svg.querySelectorAll('clipPath')].map((node) => `url(#${node.id})`);
      const used = [...svg.querySelectorAll('g[clip-path]')].map((n) =>
        n.getAttribute('clip-path'),
      );
      expect(used.sort()).toEqual(own.sort());
    }
  });

  it('is decorative by default, and an image with a name when it is the only label', () => {
    const { container, rerender } = render(<Djeli />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
    rerender(<Djeli label="Djéli" />);
    expect(screen.getByRole('img', { name: 'Djéli' })).not.toHaveAttribute('aria-hidden');
  });

  it('carries its state for the stylesheet', () => {
    const { container, rerender } = render(<Djeli className="big" />);
    expect(container.querySelector('svg')).toHaveClass('dj', 'big');
    expect(container.querySelector('svg')).toHaveAttribute('data-state', 'normal');
    rerender(<Djeli state="thinking" />);
    expect(container.querySelector('svg')).toHaveAttribute('data-state', 'thinking');
  });

  it('has a small form in one colour, for a button or a line of text', () => {
    const { container } = render(<Djeli size="mini" />);
    expect(container.querySelector('svg')).toHaveClass('dj', 'dj-mini');
    expect(container.querySelectorAll('clipPath')).toHaveLength(0);
    expect(container.querySelectorAll('path')).toHaveLength(3);
  });
});
