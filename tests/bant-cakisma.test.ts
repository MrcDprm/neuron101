import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { bantYerlesimi, cubukKutusu, kartKutusu, SAHNE, yaziKutusu } from '@/components/sahneler/BantSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { konuMetniSemasi } from '@/lib/metin-semasi';

const bantKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'bant');

describe.each(bantKonulari.map((y) => [y.yol, y] as const))('%s dizi bandı', (_, { konu, klasor }) => {
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 4; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: Math.round(g.min + ((g.max - g.min) * k) / 4 / g.adim) * g.adim });
  }

  it.each(['tr', 'en'] as const)('kartlar, çubuklar ve yazılar birbirine binmez ve sahnede kalır; %s', (dil) => {
    const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
    const metin = konuMetniSemasi.parse(parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? ''));
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const y = bantYerlesimi(d, metin.etiketler, { ...d['deger'], ...d['hesap'] }, dil);
        const gorunur = <T extends { opak: number }>(a: readonly T[]) => a.filter((p) => p.opak > 0.05);
        const sekiller: Shape[] = [
          ...gorunur(y.kartlar).map((k) => ({ id: k.id, parts: [rectPolygon(kartKutusu(k))] })),
          ...gorunur(y.cubuklar).map((c) => ({ id: c.id, parts: [rectPolygon(cubukKutusu(c, dil))] })),
          ...gorunur(y.yazilar).map((t) => ({ id: t.id, parts: [rectPolygon(yaziKutusu(t))] })),
        ];
        // Pencere ve seri kartların ya da çizginin üstünü bilerek örter; yalnızca sahnede kalmaları denetlenir.
        const zemin: Shape[] = [...gorunur(y.pencereler), ...gorunur(y.seriler)].map((p) => ({ id: p.id, parts: [rectPolygon({ x: p.x, y: p.y, width: p.w, height: p.h })] }));
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        expect(findOverlaps(sekiller), yer).toEqual([]);
        expect(outOfView([...sekiller, ...zemin], SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
      });
    }
  });
});
