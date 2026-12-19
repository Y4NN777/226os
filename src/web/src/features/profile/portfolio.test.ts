import { describe, expect, it } from 'vitest';
import { portfolioLink } from './portfolio';

describe('portfolioLink', () => {
  it.each([
    ['https://awa.dev', 'awa.dev'],
    ['https://www.awa.dev/travaux?x=1', 'awa.dev'],
    ['https://awa.github.io/', 'awa.github.io'],
  ])('reads the host of %s', (url, host) => {
    expect(portfolioLink(url)).toEqual({ href: new URL(url).href, host });
  });

  it.each([
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'JavaScript:alert(1)//https://awa.dev',
    'data:text/html,x',
    'http://awa.dev',
    '//awa.dev',
    'awa.dev',
    '',
    null,
    undefined,
  ])('gives no link for %s', (url) => {
    expect(portfolioLink(url)).toBeNull();
  });
});
