/** Page helpers: editShop / editMenu / editForm / setTheme read the page and publish it whole. */
import { describe, expect, test } from 'bun:test';
import { Zixip } from './index.ts';
import type { PageDoc } from './types.ts';

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const PAGE = '0193a5b4-0000-7000-8000-0000000000aa';

function rig(doc: PageDoc) {
  const puts: { doc: PageDoc; title: string }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    if (init.method === 'PUT') {
      puts.push(JSON.parse(init.body as string) as { doc: PageDoc; title: string });
      return Response.json({ page: { id: PAGE, versionNo: 2 } });
    }
    expect(url).toEndWith(`/orgs/${ORG}/pages/${PAGE}`);
    return Response.json({ page: { id: PAGE, title: 'Cafe Luna', doc, share: [] } });
  };
  return { zixip: new Zixip({ apiKey: 'zx_live_x', orgId: ORG, fetch }), puts };
}

const base: PageDoc = {
  v: 1,
  theme: { preset: 'paper', font: 'serif' },
  blocks: [{ id: 'head01', type: 'header', props: { name: 'Cafe', bio: '', avatar: null } }],
};

describe('page helpers', () => {
  test('editShop adds a shop at the end with the defaults', async () => {
    const { zixip, puts } = rig(base);
    const done = await zixip.pages.editShop(PAGE, {
      checkout: { via: 'whatsapp', whatsapp: '+573001234567' },
    });
    expect(done.versionNo).toBe(2);
    const shop = puts[0]!.doc.blocks[1]!;
    expect(shop).toMatchObject({
      id: done.blockId,
      type: 'shop',
      props: { source: 'all', contact: 'optional', checkout: { via: 'whatsapp' } },
    });
    expect(puts[0]!.title).toBe('Cafe Luna');
  });

  test('editMenu changes the only menu, keeping what it leaves out', async () => {
    const { zixip, puts } = rig({
      ...base,
      blocks: [
        ...base.blocks,
        { id: 'menu01', type: 'menu', props: { title: 'Menu', sections: [] } },
      ],
    });
    await zixip.pages.editMenu(PAGE, {
      sections: [{ name: 'Coffee', items: [{ name: 'Latte' }] }],
    });
    expect(puts[0]!.doc.blocks[1]).toEqual({
      id: 'menu01',
      type: 'menu',
      props: {
        title: 'Menu',
        sections: [{ name: 'Coffee', items: [{ name: 'Latte', price: '', note: '' }] }],
      },
    });
  });

  test('editForm needs blockId when the page has two forms', async () => {
    const form = { title: '', intro: '', submit: '', success: '', consent: '', fields: [] };
    const { zixip } = rig({
      ...base,
      blocks: [
        { id: 'form01', type: 'form', props: form },
        { id: 'form02', type: 'form', props: form },
      ],
    });
    // oxlint-disable-next-line typescript/await-thenable -- bun's `rejects` matchers are async
    await expect(zixip.pages.editForm(PAGE, { title: 'Hi' })).rejects.toThrow('pass blockId');
  });

  test('setTheme changes only what it is given; icon default removes the favicon', async () => {
    const { zixip, puts } = rig({ ...base, theme: { ...base.theme, icon: { type: 'photo' } } });
    await zixip.pages.setTheme(PAGE, { preset: 'night', icon: 'default' });
    expect(puts[0]!.doc.theme).toEqual({ preset: 'night', font: 'serif' });
  });
});
