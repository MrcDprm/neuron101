import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { adKutusu, agYerlesimi, AGIRLIK_KUTU, DUGUM_R, SAHNE, vektorAdKutusu, vektorKutusu, yaziKutusu } from '@/components/sahneler/AgSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { konuMetniSemasi } from '@/lib/metin-semasi';

// Bütün girdi birleşimlerinin denendiği üst sınır.
const TAM_IZGARA = 200;
const agKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'ag');

describe.each(agKonulari.map((y) => [y.yol, y] as const))('%s ağ sahnesi', (_, { konu, klasor }) => {
  // Varsayılan girdi ve her girdinin uçları ile ara değerleri. Bütün birleşimler azsa hepsi denenir: bir girdinin
  // taşırdığı yazı ancak öteki girdinin belli bir değerinde çıkabilir.
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 4; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: g.min + ((g.max - g.min) * k) / 4 });
  }
  const degerler = konu.girdiler.map((g) => Array.from({ length: Math.round((g.max - g.min) / g.adim) + 1 }, (_, k) => g.min + k * g.adim));
  if (degerler.reduce((n, d) => n * d.length, 1) <= TAM_IZGARA) {
    const izgara = degerler.reduce<Record<string, number>[]>((liste, d, j) => liste.flatMap((o) => d.map((v) => ({ ...o, [konu.girdiler[j]!.id]: v }))), [{}]);
    girdiler.push(...izgara.map((o) => ({ ...varsayilanGirdi(konu), ...o })));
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
          ...y.vektorler.filter((v) => v.opak > 0.05).map((v) => ({ id: v.id, parts: [rectPolygon(vektorKutusu(v))] })),
          ...y.vektorler.filter((v) => v.opak > 0.05 && v.ad).map((v) => ({ id: `ad-${v.id}`, parts: [rectPolygon(vektorAdKutusu(v))] })),
        ];
        // Blok içindeki parçalarla bilerek örtüşür; yalnızca adının kutuya sığdığı ve sahnede kaldığı denetlenir.
        // Ad 14 piksel, karakter başına 0,6 em.
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        const bloklar = y.bloklar.filter((b) => b.opak > 0.05);
        for (const b of bloklar) expect(b.metin.length * 14 * 0.6, `${b.id} ${b.metin}`).toBeLessThanOrEqual(b.w - 8);
        // Bloklar birbirine binmez ve sahnede kalır.
        const blokSekilleri = bloklar.map((b) => ({ id: b.id, parts: [rectPolygon({ x: b.x, y: b.y, width: b.w, height: b.h })] }));
        expect(findOverlaps(blokSekilleri), `bloklar, ${yer}`).toEqual([]);
        expect(outOfView(blokSekilleri, SAHNE.genislik, SAHNE.yukseklik), `bloklar, ${yer}`).toEqual([]);
        // Okların iki ucu da sahnede.
        for (const o of y.oklar.filter((o) => o.opak > 0.05)) {
          for (const [x, yy] of [[o.x1, o.y1], [o.x2, o.y2]] as const) {
            expect(x >= 0 && x <= SAHNE.genislik && yy >= 0 && yy <= SAHNE.yukseklik, `${o.id} ${x},${yy}, ${yer}`).toBe(true);
          }
        }
        expect(findOverlaps(sekiller), yer).toEqual([]);
        expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
      });
    }
  });
});
