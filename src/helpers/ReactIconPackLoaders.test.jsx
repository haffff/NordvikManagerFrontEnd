/* global globalThis */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { GiSkullCrossedBones } from 'react-icons/gi';
import { ICON_PACK_LOADERS } from './ReactIconPackLoaders';
import { ICON_PACKS } from './iconPacks';
import { extractIcons, packJson } from '../../vite/reactIconPacks.js';

// The packs are data files the build writes, not bundled modules: each icon must come out
// exactly as react-icons' own component draws it.
describe('react-icons packs as data', () => {
  it('reads every icon of every pack (a changed file format fails here, not in a game)', () => {
    for (const pack of ICON_PACKS) {
      expect(() => packJson(pack)).not.toThrow();
    }
    expect(Object.keys(JSON.parse(packJson('gi'))).length).toBeGreaterThan(4000);
  });

  it('refuses a pack that is not one of them', () => {
    expect(() => packJson('../../secrets')).toThrow(/Unknown react-icons pack/);
  });

  it('reads the generated module format', () => {
    const icons = extractIcons(
      '// THIS FILE IS AUTO GENERATED\r\nimport { GenIcon } from \'../lib\';\r\n'
      + 'export function XyA (props) {\r\n  return GenIcon({"tag":"svg","attr":{"viewBox":"0 0 1 1"},"child":[]})(props);\r\n};\r\n'
    );
    expect(icons).toEqual({ XyA: { tag: 'svg', attr: { viewBox: '0 0 1 1' }, child: [] } });
  });

  it('draws an icon as the pack itself does', async () => {
    const pack = await ICON_PACK_LOADERS.gi();

    expect(renderToStaticMarkup(<pack.GiSkullCrossedBones size={18} color="white" />))
      .toBe(renderToStaticMarkup(<GiSkullCrossedBones size={18} color="white" />));
    expect(pack.GiSkullCrossedBones.displayName).toBe('GiSkullCrossedBones');
    expect(renderToStaticMarkup(<pack.GiSkullCrossedBones />)).toMatch(/^<svg[^>]*><path d=/);
  });

  it('fetches a pack once, and again after a failed try', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await ICON_PACK_LOADERS.wi();
    await ICON_PACK_LOADERS.wi();
    expect(spy.mock.calls.filter(([url]) => String(url).endsWith('/wi.json'))).toHaveLength(1);

    spy.mockResolvedValueOnce(new Response('nope', { status: 404 }));
    await expect(ICON_PACK_LOADERS.vsc()).rejects.toThrow('404');
    await expect(ICON_PACK_LOADERS.vsc()).resolves.toHaveProperty('VscAccount');
    spy.mockRestore();
  });
});
