import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, okAleti, type Uretim } from '@/lib/konu.ts';
import { ozdegerler } from '@/lib/ozdeger.ts';

const ACILAR = Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4);

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const a = girdi['a'] ?? 1.5;
  const s = girdi['s'] ?? 0.5;
  const d = girdi['d'] ?? 1.5;
  const { l1, l2, e1, e2 } = ozdegerler(a, s, d);
  const M = (x: number, y: number): [number, number] => [a * x + s * y, s * x + d * y];
  const oklar = (donmus: boolean): StatePatch =>
    Object.fromEntries(
      ACILAR.map((t, k) => {
        const [x, y] = donmus ? M(Math.cos(t), Math.sin(t)) : [Math.cos(t), Math.sin(t)];
        return [`ok-u${k}`, { x0: 0, y0: 0, x, y, renk: 'murekkep' }];
      }),
    );
  // Dönüşümden sonra yönü değişmeyen oklar, yani özvektör doğrultusundakiler, kırmızıya boyanır.
  const yonunuKoruyan: StatePatch = Object.fromEntries(
    ACILAR.flatMap((t, k) => {
      const [x, y] = M(Math.cos(t), Math.sin(t));
      const capraz = Math.cos(t) * y - Math.sin(t) * x;
      return Math.abs(capraz) < 1e-9 ? [[`ok-u${k}`, { renk: 'rota' }]] : [];
    }),
  );
  const uzat = 2.4;
  const deger = { a, s, d, l1, l2 };
  const steps: Step[] = [
    { id: 'oklar', duration: 700, patch: oklar(false) },
    { id: 'donusum', duration: 1400, patch: oklar(true) },
    { id: 'yon', patch: yonunuKoruyan },
    {
      id: 'ozvektor',
      duration: 1000,
      patch: {
        'kesik-d1': { x0: -uzat * e1[0], y0: -uzat * e1[1], x: uzat * e1[0], y: uzat * e1[1], renk: 'rota' },
        'kesik-d2': { x0: -uzat * e2[0], y0: -uzat * e2[1], x: uzat * e2[0], y: uzat * e2[1], renk: 'pirinc' },
        'ok-e1': { x0: 0, y0: 0, x: l1 * e1[0], y: l1 * e1[1], renk: 'rota', etiket: 'l1' },
        'ok-e2': { x0: 0, y0: 0, x: l2 * e2[0], y: l2 * e2[1], renk: 'pirinc', etiket: 'l2' },
      },
    },
    { id: 'ozdeger', duration: 600 },
    { id: 'ozet', duration: 500 },
  ];
  const uyari = Math.abs(l1 - l2) < 1e-9 ? 'esit' : undefined;
  return { timeline: { initial: { deger }, steps }, ...(uyari ? { uyari } : {}) };
}

export default konuTanimla({
  unite: 'matematik',
  slug: 'ozdeger',
  sira: 6,
  sahne: { tur: 'duzlem', duzlem: { xMin: -4.4, xMax: 4.4, yMin: -2.56 } },
  onKosul: ['matematik/matris-donusumu'],
  ilgili: ['etiketsiz/pca', 'matematik/nokta-carpim'],
  girdiler: [
    { id: 'a', min: 0.3, max: 1.6, adim: 0.1, varsayilan: 1.5 },
    { id: 's', min: -0.8, max: 0.8, adim: 0.1, varsayilan: 0.5 },
    { id: 'd', min: 0.3, max: 1.6, adim: 0.1, varsayilan: 1.5 },
  ],
  // Dönüşmüş birim okların uçları matrisin sütunlarıdır: (1, 0) okunun ucu (a, s), (0, 1) okunun ucu (s, d).
  aletler: [okAleti('u0', ['ok-u0'], 'a', 's'), okAleti('u2', ['ok-u2'], 's', 'd')],
  uret,
  defter: {
    hesapla: (g) => {
      const r = ozdegerler(g['a'] ?? 1.5, g['s'] ?? 0.5, g['d'] ?? 1.5);
      return [r.l1, r.l2];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'import math',
        '',
        'a, s, d = {a}, {s}, {d}',
        'orta = (a + d) / 2',
        'yari = (a - d) / 2',
        'fark = math.sqrt(yari ** 2 + s ** 2)',
        'l1, l2 = orta + fark, orta - fark',
        'print(l1, l2)',
      ],
      isaret: { oklar: [3], donusum: [3], yon: [3], ozvektor: [4, 5, 6, 7], ozdeger: [7, 8], ozet: [8] },
    },
    kutuphane: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'M = np.array([[{a}, {s}],',
        '              [{s}, {d}]])',
        'deger, vektor = np.linalg.eigh(M)',
        'print(deger)',
        'print(vektor)',
      ],
      isaret: { oklar: [3, 4], donusum: [3, 4], yon: [3, 4], ozvektor: [5, 7], ozdeger: [5, 6], ozet: [6, 7] },
    },
  },
});
