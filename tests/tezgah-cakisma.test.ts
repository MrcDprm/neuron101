import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { describe, expect, it } from 'vitest';
import { hucreYazisi, matrisKutusu, SAHNE, tezgahYerlesimi, type Kutu } from '@/components/sahneler/TezgahSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';

const kutu = (k: Kutu) => rectPolygon({ x: k.x, y: k.y, width: k.genislik, height: k.yukseklik });

const tezgahKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'tezgah');

describe.each(tezgahKonulari.map((y) => [y.yol, y] as const))('%s tezgahı', (_, { konu }) => {
  const girdiler = [varsayilanGirdi(konu)];
  const hepsi = (k: 'min' | 'max') => Object.fromEntries(konu.girdiler.map((g) => [g.id, g[k]]));
  girdiler.push(hepsi('min'), hepsi('max'));
  for (const g of konu.girdiler) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: g.min }, { ...varsayilanGirdi(konu), [g.id]: g.max });

  it('matrisler, işaretler ve ifade birbirine binmez ve sahnenin içinde kalır', () => {
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        for (const dil of ['tr', 'en'] as const) {
          const y = tezgahYerlesimi(d, dil);
          const sekiller: Shape[] = [
            ...y.matrisler.map((m) => ({ id: m.id, parts: [kutu(matrisKutusu(m))] })),
            // İşaretler, 26 piksellik × ve =, ortalanmış küçük bir kutu kaplar.
            ...y.isaretler.map((s) => ({ id: s.id, parts: [rectPolygon({ x: s.x - 9, y: s.y - 20, width: 18, height: 22 })] })),
          ];
          if (y.ifade) {
            // İfade yazısı: 16 piksel Martian Mono için karakter başına 0,68 em, bilerek geniş.
            sekiller.push({ id: 'ifade', parts: [rectPolygon({ x: y.ifade.x, y: y.ifade.y - 16, width: y.ifade.metin.length * 16 * 0.68, height: 21 })] });
          }
          const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
          // Hücredeki sayı, 18 piksel Martian Mono için karakter başına 0,68 em, hücrede iki yanda en az 6 piksel
          // boşluk bırakır. Daha dar boşlukta yan yana iki hücrenin sayıları tek bir sayı gibi okunur.
          for (const m of y.matrisler) {
            for (const c of m.hucreler) {
              // Maskeli hücre sayı yazmaz.
              if (c.deger === null || c.maske) continue;
              const yazi = hucreYazisi(m, c.deger, dil);
              // Küçük yazılı ısı hücresinde 12 piksel ve iki yanda 3 piksel.
              expect(yazi.length * (m.kucuk ? 12 : 18) * 0.68, `${yer}: ${m.id} ${yazi}`).toBeLessThanOrEqual(m.hucreGenislik - (m.kucuk ? 6 : 12));
            }
          }
          expect(findOverlaps(sekiller), yer).toEqual([]);
          expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
        }
      });
    }
  });
});
