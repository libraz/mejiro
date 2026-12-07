import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '../../..');

/**
 * Framework-free reader sources each adapter carries its own copy of. They are
 * not part of the core's public surface, so the copies are kept identical here.
 */
const SHARED_SOURCES = [
  'imeKey.ts',
  'pageFurniture.ts',
  'readerEvents.ts',
  'readerLifecycle.ts',
  'readerNavigation.ts',
  'readerTheme.ts',
];

function sourceOf(pkg: string, name: string): Promise<string> {
  return readFile(resolve(repoRoot, 'packages', pkg, 'src', name), 'utf8');
}

describe('framework-free reader sources', () => {
  it.each(SHARED_SOURCES)('%s is identical in the React and Vue adapters', async (name) => {
    expect(await sourceOf('mejiro-react', name)).toBe(await sourceOf('mejiro-vue', name));
  });

  it.each(SHARED_SOURCES)('%s imports no framework', async (name) => {
    expect(await sourceOf('mejiro-react', name)).not.toMatch(/from '(react|vue)(\/[^']*)?'/u);
  });
});
