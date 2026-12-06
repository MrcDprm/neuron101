import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { adKutusu, agYerlesimi, AGIRLIK_KUTU, DUGUM_R, SAHNE, yaziKutusu } from '@/components/sahneler/AgSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { konuMetniSemasi } from '@/lib/metin-semasi';

const agKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'ag');

describe.each(agKonulari.map((y) => [y.yol, y] as const))('%s ağ sahnesi', (_, { konu, klasor }) => {
  // Varsayılan girdi ve her girdinin uçları ile ara değerleri.
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 4; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: g.min + ((g.max - g.min) * k) / 4 });
  }

  it.each(['tr', 'en'] as const)('düğümler, adları, ağırlık kutuları ve yazılar birbirine binmez ve sahnede kalır; %s', (dil) => {
    const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
    const metin = konuMetniSemasi.parse(parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? ''));
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const y = agYerlesimi(d, metin.etiketler, { ...d['deger'], ...d['hesap'] }, dil);
        const sekiller: Shape[] = [
          // Vurgu halkası düğümün çevresinde 6 piksel daha yer kaplar.
          ...y.dugumler.map((n) => ({ id: `dugum-${n.id}`, parts: [rectPolygon({ x: n.x - DUGUM_R - 6, y: n.y - DUGUM_R - 6, width: DUGUM_R * 2 + 12, height: DUGUM_R * 2 + 12 })] })),
          ...y.dugumler.filter((n) => n.ad).map((n) => ({ id: `ad-${n.id}`, parts: [rectPolygon(adKutusu(n))] })),
          ...y.kenarlar.filter((k) => k.kutu).map((k) => ({
            id: `kutu-${k.id}`,
            parts: [rectPolygon({ x: k.kx - AGIRLIK_KUTU.genislik / 2, y: k.ky - AGIRLIK_KUTU.yukseklik / 2, width: AGIRLIK_KUTU.genislik, height: AGIRLIK_KUTU.yukseklik })],
          })),
          ...y.yazilar.filter((t) => t.opak > 0.05).map((t) => ({ id: t.id, parts: [rectPolygon(yaziKutusu(t))] })),
        ];
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        expect(findOverlaps(sekiller), yer).toEqual([]);
        expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
      });
    }
  });
});
