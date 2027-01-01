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
        { id: 'menu01', type: 'menu', hidden: true, props: { title: 'Menu', sections: [] } },
      ],
    });
    await zixip.pages.editMenu(PAGE, {
      sections: [{ name: 'Coffee', items: [{ name: 'Latte' }] }],
    });
    expect(puts[0]!.doc.blocks[1]).toEqual({
      id: 'menu01',
      type: 'menu',
      hidden: true,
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

  test('setTheme sets a brand color, and default takes it off', async () => {
    const { zixip, puts } = rig(base);
    await zixip.pages.setTheme(PAGE, { brand: '#E8590C' });
    expect(puts[0]!.doc.theme).toEqual({ preset: 'paper', font: 'serif', brand: '#E8590C' });
    const branded = rig({ ...base, theme: { ...base.theme, brand: '#E8590C' } });
    await branded.zixip.pages.setTheme(PAGE, { brand: 'default' });
    expect(branded.puts[0]!.doc.theme).toEqual({ preset: 'paper', font: 'serif' });
  });

  test('theme artwork and layout can be customized or reset independently', async () => {
    const look = {
      header: 'illustrated',
      coverArt: 'grove',
      coverHeight: 'tall',
      avatarStyle: 'logo',
      cardStyle: 'flat',
      cardCorners: 'small',
      spacing: 'compact',
      singleColumn: true,
      showDetails: false,
    } as const;
    const initial = rig(base);
    await initial.zixip.pages.setTheme(PAGE, look);
    expect(initial.puts[0]!.doc.theme).toEqual({ ...base.theme, ...look });
    const styled = rig({ ...base, theme: initial.puts[0]!.doc.theme });
    await styled.zixip.pages.setTheme(PAGE, {
      header: 'default',
      coverArt: 'default',
      singleColumn: false,
    });
    const saved = styled.puts[0]!.doc.theme;
    expect(saved.header).toBeUndefined();
    expect(saved.coverArt).toBeUndefined();
    expect(saved).toMatchObject({ singleColumn: false, spacing: 'compact', showDetails: false });
  });

  test('setTheme sets a background, button color and fonts; default takes each away', async () => {
    const { zixip, puts } = rig(base);
    const look = {
      background: { type: 'gradient', from: '#FDE68A', to: '#FBCFE8', angle: 135 },
      buttonColor: '#1E3A8A',
      fill: 'shadow',
      headingFont: 'playfair-display',
      bodyFont: 'inter',
    } as const;
    await zixip.pages.setTheme(PAGE, look);
    expect(puts[0]!.doc.theme).toEqual({ preset: 'paper', font: 'serif', ...look });
    const styled = rig({ ...base, theme: { ...base.theme, ...look } });
    await styled.zixip.pages.setTheme(PAGE, {
      background: 'default',
      buttonColor: 'default',
      headingFont: 'default',
      bodyFont: 'default',
    });
    expect(styled.puts[0]!.doc.theme).toEqual({ preset: 'paper', font: 'serif', fill: 'shadow' });
  });
});
