import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { describe, expect, it } from 'vitest';
import { ALAN, DILIM_YAZISI, grafikYerlesimi, IBRE_BOYU, SAHNE, SERIT, UST_YAZI_PAYI, ustYazisi } from '@/components/sahneler/GrafikSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { etiketMetinleri } from './etiket-metinleri';

const grafikKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'grafik');

describe.each(grafikKonulari.map((y) => [y.yol, y] as const))('%s grafiği', (_, { klasor, konu }) => {
  const metinler = etiketMetinleri(klasor);
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 6; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: g.min + ((g.max - g.min) * k) / 6 });
  }

  it('çentik yazıları birbirine binmez, çubuklar alanın içinde, her şey sahnede', () => {
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const y = grafikYerlesimi(d);
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        // Çentik yazısı: 11 piksel Martian Mono için karakter başına 0,68 em, iki yanda birer piksel pay.
        const centikler: Shape[] = y.centikler.map((c) => {
          const genislik = String(c.deger).length * 11 * 0.68 + 2;
          return { id: `centik-${c.deger}`, parts: [rectPolygon({ x: c.x - genislik / 2, y: ALAN.y + ALAN.yukseklik + 8, width: genislik, height: 13 })] };
        });
        expect(findOverlaps(centikler), yer).toEqual([]);
        expect(outOfView(centikler, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
        for (const c of y.cubuklar) {
          expect(c.y, `${yer}: ${c.id}`).toBeGreaterThanOrEqual(ALAN.y - 0.5);
          expect(c.x, `${yer}: ${c.id}`).toBeGreaterThanOrEqual(ALAN.x - 0.5);
          expect(c.x + c.genislik, `${yer}: ${c.id}`).toBeLessThanOrEqual(ALAN.x + ALAN.genislik + 0.5);
        }
      });
    }
  });
  it('çubuk üstü sayılar, çubuk adları, rulet şeridi ve ibre birbirine binmez', () => {
    const tabanY = ALAN.y + ALAN.yukseklik;
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const y = grafikYerlesimi(d);
        const yer = `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`;
        const sekiller: Shape[] = [];
        for (const c of y.cubuklar) {
          const orta = c.x + c.genislik / 2;
          if (c.ust !== null) {
            // Çubuk üstü sayı: 11 piksel Martian Mono, karakter başına 0,68 em.
            const genislik = ustYazisi(c, 'tr').length * 11 * 0.68 + 2;
            sekiller.push({ id: `ust-${c.id}`, parts: [rectPolygon({ x: orta - genislik / 2, y: c.y - UST_YAZI_PAYI - 11, width: genislik, height: 13 })] });
          }
          const ad = metinler[c.etiket];
          if (ad) {
            // Çubuk adı: 13 piksel italik, karakter başına 0,62 em.
            const genislik = ad.length * 13 * 0.62;
            sekiller.push({ id: `ad-${c.id}`, parts: [rectPolygon({ x: orta - genislik / 2, y: tabanY + 7, width: genislik, height: 17 })] });
          }
        }
        if (y.dilimler.length) {
          sekiller.push({ id: 'serit', parts: [rectPolygon({ x: SERIT.x, y: SERIT.y, width: SERIT.genislik, height: SERIT.yukseklik })], allow: ['ibre'] });
          for (const dl of y.dilimler) {
            expect(dl.x, `${yer}: ${dl.id}`).toBeGreaterThanOrEqual(SERIT.x - 0.5);
            expect(dl.x + dl.genislik, `${yer}: ${dl.id}`).toBeLessThanOrEqual(SERIT.x + SERIT.genislik + 0.5);
            // Harf yazılan dilimde harf dilimin içine sığar.
            const harf = metinler[dl.etiket];
            if (harf && dl.genislik >= DILIM_YAZISI) expect(harf.length * 11 * 0.68, `${yer}: ${dl.id}`).toBeLessThanOrEqual(dl.genislik);
          }
        }
        if (y.ibre) sekiller.push({ id: 'ibre', parts: [rectPolygon({ x: y.ibre.x - IBRE_BOYU / 2, y: SERIT.y + 3 - IBRE_BOYU, width: IBRE_BOYU, height: IBRE_BOYU })] });
        expect(findOverlaps(sekiller), yer).toEqual([]);
        expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
      });
    }
  });
});
