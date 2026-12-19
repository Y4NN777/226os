import { useEffect } from 'react';

/**
 * Sets `document.title` to the localized page name followed by the product name, so each page
 * has a title that describes it (WCAG 2.2 success criterion 2.4.2 Page Titled,
 * https://www.w3.org/TR/WCAG22/#page-titled).
 */
export function usePageTitle(page: string) {
  useEffect(() => {
    document.title = `${page} · Open Stack`;
  }, [page]);
}
