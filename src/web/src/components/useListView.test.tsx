import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useListView } from './useListView';

describe('useListView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens projects and people as cards, and what is read as a list', () => {
    const viewOf = (page: Parameters<typeof useListView>[0]) =>
      renderHook(() => useListView(page)).result.current[0];
    expect([viewOf('build'), viewOf('connect')]).toEqual(['cards', 'cards']);
    expect([viewOf('discover'), viewOf('learn'), viewOf('solve')]).toEqual([
      'list',
      'list',
      'list',
    ]);
  });

  it('changes at once, and remembers the choice for this page only', () => {
    const { result } = renderHook(() => useListView('discover'));
    act(() => {
      result.current[1]('cards');
    });
    expect(result.current[0]).toBe('cards');
    expect(localStorage.getItem('tiseo.view.discover')).toBe('cards');
    expect(localStorage.getItem('tiseo.view.solve')).toBeNull();
    expect(renderHook(() => useListView('discover')).result.current[0]).toBe('cards');
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('tiseo.view.build', 'grid');
    expect(renderHook(() => useListView('build')).result.current[0]).toBe('cards');
  });
});
