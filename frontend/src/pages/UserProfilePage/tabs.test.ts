import { describe, expect, it } from 'vitest';
import { DEFAULT_TAB, tabFromLocation, tabHref } from './tabs';

describe('profile tabs', () => {
  it('reads the tab from ?tab=', () => {
    expect(tabFromLocation('?tab=progress', '')).toBe('progress');
    expect(tabFromLocation('?tab=account&x=1', '')).toBe('account');
  });

  it('keeps old #achievements links working', () => {
    expect(tabFromLocation('', '#achievements')).toBe('achievements');
  });

  it('falls back to the default tab', () => {
    expect(tabFromLocation('', '')).toBe(DEFAULT_TAB);
    expect(tabFromLocation('?tab=nope', '#nope')).toBe(DEFAULT_TAB);
  });

  it('builds clean links', () => {
    expect(tabHref('activity')).toBe('/profile');
    expect(tabHref('achievements')).toBe('/profile?tab=achievements');
  });
});
