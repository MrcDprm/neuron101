import { resolveStates, type SceneState } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { doldur } from '@/lib/bicim';
import { EKSEN_DONDURMA } from '@/lib/etiketsiz-veri';
import { konuMetniSemasi } from '@/lib/metin-semasi';
import { aciOf, pca, standartlastir, standarttanDeger, yondekiVaryans, yonOf, type Yon } from '@/lib/pca';
import { tohumluUretec } from '@/lib/rastgele';
import { DONDURMA, SINIR } from '@/lib/veri';
import pcaKonusu, { hesapla, TUTAMAC } from '../icerik/07-etiketsiz/pca/konu';

const V = EKSEN_DONDURMA;
const M = DONDURMA.x.length;
const sabit = (a: number) => Array<number>(M).fill(a);

// Konunun girdileri: yön açısı ve günlerin değerleri, x0 … x7 ve y0 … y7.
const girdiOf = (x: readonly number[], y: readonly number[], aci = 0) => ({
  aci,
  ...Object.fromEntries(x.map((v, i) => [`x${i}`, v])),
  ...Object.fromEntries(y.map((v, i) => [`y${i}`, v])),
});

// Kovaryansı tam sıfır olan veriler. Birincide standart değerler tam sayıdır; ötekilerde hesap 1e-16 boyunda
// yuvarlama farkları bırakır ve sıcaklığın varyansı 1'in hemen altında çıkar.
const ILISKISIZ: (readonly [number[], number[]])[] = [
  [[10, 10, 30, 30, 10, 10, 30, 30], [20, 40, 20, 40, 20, 40, 20, 40]],
  [[29, 26, 13, 18, 18, 26, 13, 29], [47, 47, 47, 47, 61, 61, 61, 61]],
  [[21, 32, 32, 14, 14, 21, 16, 16], [55, 55, 15, 55, 15, 15, 15, 55]],
  [[18, 18, 16, 31, 33, 31, 16, 33], [16, 20, 16, 20, 20, 16, 20, 16]],
];

// Uç veriler: sabit özellikler, ters ilişki ve iki özellikte de ötekilerden çok uzak bir gün. Sonuncusunda bazı
// yönlerde dikin ayağı grafiğin dışına düşer.
const OZEL: (readonly [readonly number[], readonly number[]])[] = [
  [DONDURMA.x, DONDURMA.y],
  [DONDURMA.x, [...DONDURMA.y].reverse()],
  [sabit(20), DONDURMA.y],
  [DONDURMA.x, sabit(40)],
  [sabit(20), sabit(40)],
  [[...sabit(8).slice(1), 34], [...sabit(64).slice(1), 10]],
  [[...sabit(8).slice(1), 34], [...sabit(10).slice(1), 64]],
  ...ILISKISIZ,
];

// Girdilerin sınırları içinde rastgele günler.
const RASTGELE = Array.from({ length: 60 }, (_, t) => {
  const u = tohumluUretec(t + 1);
  const gunler = () => Array.from({ length: M }, () => u.tamsayi(SINIR.xMin, SINIR.xMax));
  return [gunler(), Array.from({ length: M }, () => u.tamsayi(SINIR.yMin, SINIR.yMax))] as const;
});
const VERILER = [...OZEL, ...RASTGELE];

// Konunun metni, konular testindeki gibi mdx dosyasının ön bilgisinden.
function metinOf(dil: 'tr' | 'en') {
  const ham = readFileSync(new URL(`../icerik/07-etiketsiz/pca/${dil}.mdx`, import.meta.url), 'utf8');
  const on = /^---\r?\n([\s\S]*?)\r?\n---/.exec(ham);
  if (!on?.[1]) throw new Error(`pca/${dil}.mdx: ön bilgi yok`);
  return konuMetniSemasi.parse(parse(on[1]));
}

function korelasyon(x: readonly number[], y: readonly number[]) {
  const ox = x.reduce((t, a) => t + a, 0) / M;
  const oy = y.reduce((t, a) => t + a, 0) / M;
  let [sxy, sxx, syy] = [0, 0, 0];
  for (let i = 0; i < M; i++) {
    sxy += (x[i]! - ox) * (y[i]! - oy);
    sxx += (x[i]! - ox) ** 2;
    syy += (y[i]! - oy) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

describe('PCA', () => {
  it('standartlaştırma: ortalama 0, varyans 1, her değer √(m − 1) içinde; sabit özellikte bütün değerler 0', () => {
    for (const [x, y] of VERILER) {
      for (const v of [x, y]) {
        const s = standartlastir(v);
        if (new Set(v).size === 1) {
          expect(s.s).toBe(0);
          expect(s.z.every((z) => z === 0)).toBe(true);
          continue;
        }
        expect(s.z.reduce((t, z) => t + z, 0) / M).toBeCloseTo(0, 12);
        expect(s.z.reduce((t, z) => t + z * z, 0) / M).toBeCloseTo(1, 12);
        for (const z of s.z) expect(Math.abs(z)).toBeLessThanOrEqual(Math.sqrt(M - 1) + 1e-12);
      }
    }
  });

  it('standart verinin kovaryansı korelasyon katsayısı; özdeğerler 1 + |r| ve 1 − |r|, PC1 köşegende', () => {
    for (const [x, y] of VERILER) {
      if (new Set(x).size === 1 || new Set(y).size === 1) continue;
      const p = pca(x, y);
      const r = korelasyon(x, y);
      expect(p.C.a).toBeCloseTo(1, 12);
      expect(p.C.d).toBeCloseTo(1, 12);
      expect(p.C.s).toBeCloseTo(r, 12);
      expect(p.l1).toBeCloseTo(1 + Math.abs(r), 12);
      expect(p.l2).toBeCloseTo(1 - Math.abs(r), 12);
      expect(p.oran).toBeCloseTo((1 + Math.abs(r)) / 2, 12);
      if (Math.abs(r) > 1e-9) expect(aciOf(p.e1)).toBeCloseTo(r > 0 ? 45 : 135, 9);
      expect(Math.hypot(p.e1[0], p.e1[1])).toBeCloseTo(1, 12);
      expect(p.e1[0] * p.e2[0] + p.e1[1] * p.e2[1]).toBeCloseTo(0, 12);
    }
  });

  it('PC1 yönündeki varyans büyük özdeğer, PC2 yönündeki küçük; hiçbir yön PC1’i geçmez, dik iki yön toplamı paylaşır', () => {
    for (const [x, y] of VERILER) {
      const p = pca(x, y);
      expect(yondekiVaryans(p.X.z, p.Y.z, p.e1)).toBeCloseTo(p.l1, 12);
      expect(yondekiVaryans(p.X.z, p.Y.z, p.e2)).toBeCloseTo(p.l2, 12);
      for (let aci = 0; aci <= 175; aci += 5) {
        const v = yondekiVaryans(p.X.z, p.Y.z, yonOf(aci));
        expect(v).toBeLessThanOrEqual(p.l1 + 1e-12);
        expect(v).toBeGreaterThanOrEqual(p.l2 - 1e-12);
        expect(v + yondekiVaryans(p.X.z, p.Y.z, yonOf(aci + 90))).toBeCloseTo(p.toplam, 12);
      }
    }
  });

  it('açı ile yön birbirine döner; bir yönün tersi aynı doğrudur, aynı açıyı verir', () => {
    for (let aci = 0; aci <= 175; aci += 5) {
      const w = yonOf(aci);
      expect(aciOf(w)).toBeCloseTo(aci, 9);
      expect(aciOf([-w[0], -w[1]])).toBeCloseTo(aci, 9);
    }
  });

  it('sürüklenen günün standart değeri, öteki günler yerinde kalırken istenen değer olur', () => {
    for (const [x, y] of RASTGELE.slice(0, 20)) {
      for (const v of [x, y]) {
        for (let i = 0; i < M; i++) {
          if (new Set(v.filter((_, k) => k !== i)).size === 1) continue;
          for (const z of [-2.6, -2, -1, -0.3, 0, 0.5, 1.5, 2.6]) {
            const yeni = [...v];
            yeni[i] = standarttanDeger(v, i, z);
            expect(standartlastir(yeni).z[i]).toBeCloseTo(z, 9);
          }
          // Bir günün standart değeri √(m − 1)'i aşamaz; daha uzağa sürüklenen gün sınırın hemen içinde kalır.
          const yeni = [...v];
          yeni[i] = standarttanDeger(v, i, 10);
          expect(standartlastir(yeni).z[i]).toBeCloseTo(0.999 * Math.sqrt(M - 1), 9);
        }
      }
    }
    // Öteki günlerin hepsi aynıysa her değer aynı standart değeri verir; gün z birim kaydırılır.
    expect(standarttanDeger([20, 20, 20, 20, 20, 20, 20, 30], 7, 1.5)).toBe(21.5);
  });

  it('uyarılar: bir özellik sabitse sabit, kovaryans sıfırsa ilişkisiz; ilişkisiz veride PC1 yatay eksen', () => {
    const uyari = (x: readonly number[], y: readonly number[]) => pcaKonusu.uret(girdiOf(x, y)).uyari;
    expect(uyari(DONDURMA.x, DONDURMA.y)).toBeUndefined();
    expect(uyari(sabit(20), DONDURMA.y)).toBe('sabit');
    expect(uyari(DONDURMA.x, sabit(40))).toBe('sabit');
    expect(uyari(sabit(20), sabit(40))).toBe('sabit');
    // Sabit sıcaklıkta bütün varyans satışta: PC1 dikey eksen ve varyansın tamamını açıklar.
    const h = hesapla(girdiOf(sabit(20), DONDURMA.y));
    expect(aciOf(h.e1)).toBeCloseTo(90, 9);
    expect(h.oran).toBe(1);
    expect(hesapla(girdiOf(sabit(20), sabit(40))).oran).toBe(1);
    for (const [x, y] of ILISKISIZ) {
      expect(uyari(x, y)).toBe('iliskisiz');
      const g = hesapla(girdiOf(x, y, 35));
      expect(g.e1).toEqual([1, 0]);
      expect(g.v).toBeCloseTo(1, 12);
    }
  });

  it('kovaryans adımının metni günlerin işaretlerine göre seçilir; sayısı sıfır olan türden söz edilmez', () => {
    const diller = [['tr', metinOf('tr')], ['en', metinOf('en')]] as const;
    const gorulen = new Set<string>();
    for (const [x, y] of VERILER) {
      const { timeline } = pcaKonusu.uret(girdiOf(x, y));
      const k = timeline.steps.findIndex((s) => s.id.startsWith('kovaryans'));
      const d = resolveStates(timeline)[k]!['deger']!;
      const [p, n] = [d['pozitif'] as number, d['negatif'] as number];
      const beklenen = p > 0 && n > 0 ? 'kovaryans' : p > 0 ? 'kovaryans-ayni' : n > 0 ? 'kovaryans-ters' : 'kovaryans-sifir';
      expect(timeline.steps[k]!.id).toBe(beklenen);
      gorulen.add(beklenen);
      for (const [dil, metin] of diller) {
        const ham = metin.adimlar[beklenen]?.metin ?? '';
        expect(ham, `${dil}: ${beklenen} metni yok`).not.toBe('');
        if (p === 0) expect(ham).not.toContain('{pozitif}');
        if (n === 0) expect(ham).not.toContain('{negatif}');
        expect(doldur(ham, d, dil)).not.toMatch(/\{\w+(:\d)?\}/);
      }
    }
    expect([...gorulen].sort()).toEqual(['kovaryans', 'kovaryans-ayni', 'kovaryans-sifir', 'kovaryans-ters']);
  });

  it('noktalar, çizgiler ve açı tutamacı grafiğin içinde; izdüşüm çizgileri yöne dik, kenarda kesilse de', () => {
    const icinde = (x: number, y: number) => x >= V.xMin - 1e-9 && x <= V.xMax + 1e-9 && y >= V.yMin - 1e-9 && y <= V.yMax + 1e-9;
    const kenarda = (x: number, y: number) => [x - V.xMin, V.xMax - x, y - V.yMin, V.yMax - y].some((u) => Math.abs(u) < 1e-9);
    const s = (e: SceneState[string], k: string) => e[k] as number;
    const hatalar: string[] = [];
    let kesilen = 0;
    expect(TUTAMAC).toBeLessThan(Math.min(V.xMax, V.yMax));
    for (const [x, y] of VERILER) {
      for (let aci = 0; aci <= 175; aci += 5) {
        const g = girdiOf(x, y, aci);
        const h = hesapla(g);
        const { timeline } = pcaKonusu.uret(g);
        const yonler: Readonly<Record<string, Yon>> = { eksen: h.w, pc1: h.e1, pc2: h.e2 };
        resolveStates(timeline).forEach((kare, k) => {
          const adim = timeline.steps[k]!.id;
          for (const [id, e] of Object.entries(kare)) {
            const yer = `${JSON.stringify(g)}, ${adim}, ${id}`;
            if (id.startsWith('nokta-') && !icinde(s(e, 'x'), s(e, 'y'))) hatalar.push(`${yer}: dışarıda`);
            if (!id.startsWith('parca-')) continue;
            if (!icinde(s(e, 'x0'), s(e, 'y0')) || !icinde(s(e, 'x'), s(e, 'y'))) hatalar.push(`${yer}: dışarıda`);
            if (!id.startsWith('parca-iz')) continue;
            const w = yonler[adim];
            if (!w) {
              hatalar.push(`${yer}: bu adımda izdüşüm olmamalı`);
              continue;
            }
            const [dx, dy] = [s(e, 'x') - s(e, 'x0'), s(e, 'y') - s(e, 'y0')];
            if (Math.abs(dx * w[0] + dy * w[1]) > 1e-9) hatalar.push(`${yer}: yöne dik değil`);
            // Çizginin ucu ya yönün üstünde, dikin ayağında; ya da grafiğin kenarında.
            const ayakta = Math.abs(s(e, 'x') * w[1] - s(e, 'y') * w[0]) < 1e-9;
            if (!ayakta && !kenarda(s(e, 'x'), s(e, 'y'))) hatalar.push(`${yer}: ucu ne yönde ne kenarda`);
            if (!ayakta) kesilen++;
          }
        });
      }
    }
    expect(hatalar).toEqual([]);
    // Uç verilerde bazı dikler gerçekten kenarda kesildi; kesme bu testte denenmiş oldu.
    expect(kesilen).toBeGreaterThan(0);
  });
});
