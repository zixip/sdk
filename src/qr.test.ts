import { describe, expect, test } from 'bun:test';
import { QrCodeDataType, encode } from 'uqr';
import { layoutSvg, qrLayout, textWidthEm, validLogoSrc } from './qr.ts';

const LOGO = `data:image/png;base64,${'iVBORw0KGgo'.padEnd(400, 'A')}=`;

describe('qrLayout', () => {
  const value = 'HTTPS://ZIXIP.TO/Q/7K3M9P2XK';

  test('square modules cover exactly the dark data modules', () => {
    const l = qrLayout(value, { modules: 'square', margin: 4 });
    const n = l.n;
    const covered = new Set<string>();
    for (const s of l.modules) {
      expect(s.kind).toBe('rect');
      if (s.kind !== 'rect') continue;
      for (let i = 0; i < s.w; i++) covered.add(`${s.x - 4 + i},${s.y - 4}`);
    }
    const inFinder = (x: number, y: number) =>
      [
        [0, 0],
        [n - 7, 0],
        [0, n - 7],
      ].some(([fx = 0, fy = 0]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
    let expected = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dark = (l.matrix[y]?.[x] ?? false) && !inFinder(x, y);
        expect(covered.has(`${x},${y}`)).toBe(dark);
        if (dark) expected++;
      }
    }
    expect(covered.size).toBe(expected);
  });

  test('dots and rounded draw one shape per dark module', () => {
    const dots = qrLayout(value, { modules: 'dots' });
    const rounded = qrLayout(value, { modules: 'rounded' });
    expect(dots.modules.length).toBe(rounded.modules.length);
    expect(dots.modules.every((s) => s.kind === 'circle')).toBe(true);
    // An isolated module is fully round; a module inside a block keeps square corners.
    expect(rounded.modules.some((s) => s.kind === 'rect' && s.r.every((r) => r === 0.5))).toBe(
      true,
    );
    expect(rounded.modules.some((s) => s.kind === 'rect' && s.r.every((r) => r === 0))).toBe(true);
  });

  test('finder styles', () => {
    expect(qrLayout(value, { finders: 'circle' }).finders[0]?.outer.kind).toBe('circle');
    const sq = qrLayout(value, { finders: 'square' }).finders[0]?.outer;
    expect(sq?.kind === 'rect' && sq.r[0]).toBe(0);
  });

  test('ECC defaults to M; a logo forces H and clears only data modules near the center', () => {
    expect(qrLayout(value).ecc).toBe('M');
    const plain = qrLayout(value, { ecc: 'H', modules: 'dots' });
    const withLogo = qrLayout(value, { ecc: 'L', modules: 'dots', logo: { src: LOGO, size: 0.3 } });
    expect(withLogo.ecc).toBe('H');
    expect(withLogo.version).toBeGreaterThanOrEqual(4);
    expect(withLogo.logo).not.toBeNull();
    // Same symbol as an H code of that version, minus the cleared area.
    const raw = encode(value, { ecc: 'H', border: 0, minVersion: 4 });
    const centers = new Set(
      withLogo.modules.map((s) => (s.kind === 'circle' ? `${s.cx - 4.5},${s.cy - 4.5}` : '')),
    );
    let clearedData = 0;
    let data = 0;
    for (let y = 0; y < raw.size; y++) {
      for (let x = 0; x < raw.size; x++) {
        const type = raw.types[y]?.[x];
        if (type === QrCodeDataType.Data) data++;
        if (!raw.data[y]?.[x] || type === QrCodeDataType.Position) continue;
        if (!centers.has(`${x},${y}`)) {
          expect(type).toBe(QrCodeDataType.Data);
          clearedData++;
        }
      }
    }
    expect(clearedData).toBeGreaterThan(0);
    // Dark modules cleared stay well under H's 30% recovery budget.
    expect(clearedData / data).toBeLessThan(0.15);
    expect(plain.logo).toBeNull();
  });

  test('invalid logo sources are ignored', () => {
    expect(validLogoSrc('https://example.com/a.png')).toBe(false);
    expect(validLogoSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(validLogoSrc(`data:image/png;base64,${'A'.repeat(150_001)}`)).toBe(false);
    expect(validLogoSrc(LOGO)).toBe(true);
    expect(qrLayout(value, { logo: { src: 'javascript:alert(1)', size: 0.2 } }).logo).toBeNull();
  });

  test('frames make the drawing taller and fit the text', () => {
    const plain = qrLayout(value);
    for (const style of ['box', 'banner'] as const) {
      const l = qrLayout(value, { frame: { style, text: 'Scan me', color: '#0F766E' } });
      expect(l.height).toBeGreaterThan(l.width);
      expect(l.width).toBeGreaterThanOrEqual(plain.width);
      expect(l.frame?.text).toBe('Scan me');
      const f = l.frame;
      if (!f) throw new Error('no frame');
      expect(textWidthEm(f.text) * f.fontSize).toBeLessThanOrEqual(l.width);
      expect(f.textY).toBeLessThanOrEqual(l.height);
    }
    const long = qrLayout(value, {
      frame: { style: 'banner', text: 'W'.repeat(40), color: '#000000' },
    });
    expect(long.frame?.text.length).toBe(30);
    expect(textWidthEm(long.frame?.text ?? '') * (long.frame?.fontSize ?? 0)).toBeLessThanOrEqual(
      long.width,
    );
    // A blank CTA is no frame.
    expect(
      qrLayout(value, { frame: { style: 'box', text: '  ', color: '#000000' } }).frame,
    ).toBeNull();
  });
});

describe('layoutSvg', () => {
  test('layoutSvg without size scales to its container', () => {
    const svg = layoutSvg(qrLayout('hi'));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).not.toContain(' width="');
  });
});

describe('center text, fonts, backdrop and transparency', () => {
  const value = 'https://zixip.com/menu';
  const BACKDROP = `data:image/jpeg;base64,${'/9j/4AAQ'.padEnd(800, 'A')}`;

  test('center text clears the middle like a logo, forces H, and is drawn in the code color', () => {
    const l = qrLayout(value, { fg: '#111111', bg: '#FFFFFF', center: '  ZIXIP  ' });
    expect(l.ecc).toBe('H');
    expect(l.version).toBeGreaterThanOrEqual(4);
    expect(l.center?.text).toBe('ZIXIP');
    expect(l.center!.w).toBeLessThan(l.n * 0.45);
    // No module is drawn inside the text's box.
    const box = l.center!;
    const inside = l.modules.filter(
      (m) =>
        m.kind === 'circle' &&
        m.cx > box.x &&
        m.cx < box.x + box.w &&
        m.cy > box.y &&
        m.cy < box.y + box.h,
    );
    expect(inside).toEqual([]);
    const svg = layoutSvg(l);
    expect(svg).toContain('fill="#111111">ZIXIP</text>');
    // Capped at 12 characters; a logo wins over center text.
    expect(qrLayout(value, { center: 'A'.repeat(20) }).center?.text).toHaveLength(12);
    expect(qrLayout(value, { center: 'HI', logo: { src: LOGO, size: 0.2 } }).center).toBeNull();
  });

  test('fonts change the family and the fitted size; sans stays as before', () => {
    const frame = { style: 'banner' as const, text: 'Scan me', color: '#0F766E' };
    const sans = layoutSvg(qrLayout(value, { frame }));
    expect(sans).toContain('font-family="Helvetica, Arial, sans-serif"');
    const serif = layoutSvg(qrLayout(value, { frame, font: 'serif' }));
    expect(serif).toContain('font-family="&#39;Times New Roman&#39;, Times, serif"');
    const mono = qrLayout(value, { frame: { ...frame, text: 'SCAN ME NOW PLEASE' }, font: 'mono' });
    expect(mono.font).toBe('mono');
    expect(textWidthEm('abc', 'mono')).toBeCloseTo(1.8);
    expect(textWidthEm('W', 'serif')).toBeCloseTo(1);
  });

  test('a backdrop sits under a veil of the background color; never without a background', () => {
    const l = qrLayout(value, { bg: '#FFFFFF', backdrop: { src: BACKDROP, veil: 0.2 } });
    expect(l.backdrop).toMatchObject({ x: 0, y: 0, size: l.width, veil: 0.5 });
    const svg = layoutSvg(l);
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(svg).toContain('fill="#FFFFFF" fill-opacity="0.5"');
    expect(qrLayout(value, { backdrop: { src: BACKDROP, veil: 0.9 } }).backdrop).toBeNull();
    expect(
      qrLayout(value, { bg: '#FFFFFF', backdrop: { src: 'https://x.example/a.jpg', veil: 0.9 } })
        .backdrop,
    ).toBeNull();
  });

  test('transparent: no background rect, and a box frame becomes a ring', () => {
    const l = qrLayout(value, { frame: { style: 'box', text: 'Scan me', color: '#0F766E' } });
    expect(l.bg).toBeUndefined();
    expect(l.frame?.fills).toHaveLength(1);
    expect(l.frame?.fills[0]?.hole).toBeDefined();
    const svg = layoutSvg(l);
    expect(svg).not.toContain('<rect width=');
    expect(svg).toContain('fill="#0F766E" fill-rule="evenodd"');
  });
});
