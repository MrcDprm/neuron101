import { findOverlaps, outOfView, rectPolygon, resolveStates, type Shape } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { CUBUK_BOYU, CUBUK_DEGER, CUBUK_ETIKET, pikselYerlesimi, SAHNE, yaziKutusu } from '@/components/sahneler/PikselSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { konuMetniSemasi } from '@/lib/metin-semasi';

const pikselKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'piksel');

describe.each(pikselKonulari.map((y) => [y.yol, y] as const))('%s piksel sahnesi', (_, { konu, klasor }) => {
  // Varsayılan girdi, her hazır seçenek ve her uçtaki seçim; ızgara girdileri hazır seçenekten dolar.
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler.filter((x) => !x.gizli)) {
    for (let v = g.min; v <= g.max; v += g.adim) girdiler.push(konu.uyarla?.(varsayilanGirdi(konu), { ...varsayilanGirdi(konu), [g.id]: v }) ?? { ...varsayilanGirdi(konu), [g.id]: v });
  }

  it.each(['tr', 'en'] as const)('ızgaralar, çubuklar ve yazılar birbirine binmez ve sahnede kalır; %s', (dil) => {
    const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
    const metin = konuMetniSemasi.parse(parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? ''));
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        const y = pikselYerlesimi(d, metin.etiketler, { ...d['deger'], ...d['hesap'] }, dil);
        const sekiller: Shape[] = [
          ...y.izgaralar.map((z) => ({ id: z.id, parts: [rectPolygon({ x: z.x, y: z.y, width: z.n * z.h, height: z.m * z.h })] })),
          // Çubuk, solundaki rakam ve sağındaki yüzdeyle birlikte.
          ...y.cubuklar.map((c) => ({ id: c.id, parts: [rectPolygon({ x: c.x, y: c.y, width: CUBUK_ETIKET + c.uzunluk + CUBUK_DEGER, height: CUBUK_BOYU })] })),
          ...y.yazilar.map((t) => ({ id: t.id, parts: [rectPolygon(yaziKutusu(t))] })),
          ...y.resimler.map((r) => ({ id: r.id, parts: [rectPolygon({ x: r.x, y: r.y, width: r.w, height: r.h })] })),
          // Eşik çizgisi histogramın 4 piksel üstüne taşar.
          ...y.histogramlar.map((h) => ({ id: h.id, parts: [rectPolygon({ x: h.x, y: h.y - 4, width: h.w, height: h.h + 4 })] })),
          ...y.tensorler.map((t) => ({ id: t.id, parts: [rectPolygon({ x: t.x, y: t.y, width: t.w, height: t.h })] })),
          ...(y.aktarim ? [{ id: 'aktarim', parts: [rectPolygon({ x: y.aktarim.x, y: y.aktarim.y, width: y.aktarim.w, height: y.aktarim.h })] }] : []),
        ];
        // Büyütecin karesi bilerek görüntünün üstündedir, büyütülmüş hali de izgara-buyutec olarak denetlenir; kare
        // için yalnızca sahnede kaldığına bakılır.
        if (y.buyutec) {
          const b = y.buyutec;
          expect(b.x >= 0 && b.y >= 0 && b.x + b.s <= SAHNE.genislik && b.y + b.s <= SAHNE.yukseklik, 'büyüteç karesi sahnede').toBe(true);
        }
        const yer = `girdi ${JSON.stringify(girdi).slice(0, 80)}, adım ${i + 1}`;
        expect(findOverlaps(sekiller), yer).toEqual([]);
        expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
      });
    }
  });
});
