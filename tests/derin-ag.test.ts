import { describe, expect, it } from 'vitest';
import {
  aktivasyonOf,
  BASLANGIC,
  batchNorm,
  BN_GUNLER,
  dropoutIleri,
  gidisOf,
  katmanIstatistigi,
  kuralSapmasi,
  maskeCek,
  sutunIstatistigi,
  zincir,
  type KuralAdi,
} from '@/lib/derin-ag';
import { tohumluUretec } from '@/lib/rastgele';
import batchNormKonusu from '../icerik/08-derin-egitim/batch-normalization/konu';
import dropoutKonusu, { hesapla as dropoutHesapla } from '../icerik/08-derin-egitim/dropout/konu';
import kaybolanKonusu from '../icerik/08-derin-egitim/kaybolan-gradyan/konu';

const adimlar = (u: { timeline: { steps: readonly { id: string }[] } }) => u.timeline.steps.map((s) => s.id);
const ortalama = (v: readonly number[]) => v.reduce((t, x) => t + x, 0) / v.length;
const varyans = (v: readonly number[]) => ortalama(v.map((x) => (x - ortalama(v)) ** 2));
const sutun = (M: readonly (readonly number[])[], j: number) => M.map((r) => r[j] ?? Number.NaN);

describe('tek nöronlu zincir', () => {
  it('sigmoid, w = 1, altı katman: ilk nöronun hatası sonuncununkinin binde birinden küçük', () => {
    const z = zincir('sigmoid', 1, 6);
    expect(z.delta[5]).toBeCloseTo(0.148091127826, 12);
    expect(z.delta[0]).toBeCloseTo(7.199341237e-5, 13);
    expect((z.delta[0] ?? 0) / (z.delta[5] ?? 1)).toBeLessThan(1e-3);
    // Sigmoid'in eğimi en çok 0,25'tir.
    for (const e of z.egim) expect(e).toBeLessThanOrEqual(0.25);
  });

  it('ReLU, w = 2: çıktı 64, hata her katmanda iki katına çıkar', () => {
    const z = zincir('relu', 2, 6);
    expect(z.a).toEqual([1, 2, 4, 8, 16, 32, 64]);
    expect(z.delta).toEqual([2048, 1024, 512, 256, 128, 64]);
    // k. ağırlığın gradyanı δₖ · aₖ₋₁: ReLU'da hepsi eşit.
    expect(z.gradyan).toEqual([2048, 2048, 2048, 2048, 2048, 2048]);
    expect(z.kayip).toBe(0.5 * 64 * 64);
  });

  it('ReLU, w = 0,5: hata her katmanda yarıya iner', () => {
    const z = zincir('relu', 0.5, 6);
    expect(z.a[6]).toBe(1 / 64);
    expect(z.delta[5]).toBe(1 / 64);
    expect(z.delta[0]).toBe(1 / 2048);
  });

  it('tanh, w = 1: eğim 1 − a²', () => {
    const z = zincir('tanh', 1, 3);
    z.egim.forEach((e, k) => expect(e).toBeCloseTo(1 - Math.tanh(z.z[k] ?? 0) ** 2, 15));
  });

  it('girdi panelindeki seçim aktivasyon adına çevrilir, sınır dışı kırpılır', () => {
    expect([0, 1, 2, 3, 9].map(aktivasyonOf)).toEqual(['sigmoid', 'sigmoid', 'tanh', 'relu', 'relu']);
  });
});

describe('kaybolan gradyan konusu', () => {
  it('sigmoid her ağırlıkta ve derinlikte kaybolur', () => {
    for (let w = 0.5; w <= 2; w += 0.25) {
      for (let derinlik = 2; derinlik <= 6; derinlik++) {
        expect(adimlar(kaybolanKonusu.uret({ aktivasyon: 1, w, derinlik })), `w ${w}, derinlik ${derinlik}`).toContain('ilk-katman-kaybolur');
      }
    }
  });

  it('ReLU ile w = 2 patlar, w = 1 dengede kalır, w = 0,5 kaybolur', () => {
    expect(adimlar(kaybolanKonusu.uret({ aktivasyon: 3, w: 2, derinlik: 6 }))).toContain('ilk-katman-patlar');
    expect(adimlar(kaybolanKonusu.uret({ aktivasyon: 3, w: 1, derinlik: 6 }))).toContain('ilk-katman-dengede');
    expect(adimlar(kaybolanKonusu.uret({ aktivasyon: 3, w: 0.5, derinlik: 6 }))).toContain('ilk-katman-kaybolur');
  });

  it('geri adımları sondan başa her nöron için bir tane', () => {
    for (let derinlik = 2; derinlik <= 6; derinlik++) {
      const geri = adimlar(kaybolanKonusu.uret({ aktivasyon: 2, w: 1, derinlik })).filter((id) => id.startsWith('geri@'));
      expect(geri).toEqual(Array.from({ length: derinlik - 1 }, (_, i) => `geri@${i + 1}`));
    }
  });
});

describe('başlangıç ağırlıkları', () => {
  it('kuralların standart sapmaları', () => {
    expect(kuralSapmasi('kucuk', 32)).toBe(0.01);
    expect(kuralSapmasi('buyuk', 32)).toBe(1);
    expect(kuralSapmasi('xavier', 32)).toBeCloseTo(Math.sqrt(1 / 32), 15);
    expect(kuralSapmasi('he', 32)).toBeCloseTo(Math.sqrt(2 / 32), 15);
  });

  it('girdinin sapması 1, katman sayısı kadar çubuk var', () => {
    const h = katmanIstatistigi('he', 'relu');
    expect(h.ileri).toHaveLength(BASLANGIC.katman + 1);
    expect(h.geri).toHaveLength(BASLANGIC.katman);
    expect(h.ileri[0]).toBeGreaterThan(0.95);
    expect(h.ileri[0]).toBeLessThan(1.05);
  });

  // Her kural ve aktivasyon için ileri ve geri gidişat; konu metinleri bu sonuçlara göre yazıldı.
  const BEKLENEN: Record<string, readonly [string, string]> = {
    'kucuk-tanh': ['soner', 'soner'],
    'buyuk-tanh': ['doyar', 'buyur'],
    'xavier-tanh': ['korunur', 'korunur'],
    'he-tanh': ['korunur', 'korunur'],
    'kucuk-relu': ['soner', 'soner'],
    'buyuk-relu': ['buyur', 'buyur'],
    'xavier-relu': ['soner', 'soner'],
    'he-relu': ['korunur', 'korunur'],
  };

  it.each(Object.entries(BEKLENEN))('%s', (anahtar, beklenen) => {
    const [kural, ad] = anahtar.split('-') as [KuralAdi, 'tanh' | 'relu'];
    const h = katmanIstatistigi(kural, ad);
    expect([gidisOf(h.ileriOran, h.doyan), gidisOf(h.geriOran)]).toEqual(beklenen);
  });

  it('büyük ağırlıklarla tanh doyar: son katmanın yarısından çoğu ±0,99 dışında', () => {
    expect(katmanIstatistigi('buyuk', 'tanh').doyan).toBeGreaterThan(0.5);
    expect(katmanIstatistigi('xavier', 'tanh').doyan).toBeLessThan(0.05);
    expect(katmanIstatistigi('buyuk', 'relu').doyan).toBe(0);
  });

  it('doyma sınırı: tam yarısı doymuş sayılmaz, yarısından çoğu sayılır', () => {
    expect(gidisOf(1, 0.5)).toBe('korunur');
    expect(gidisOf(1, 0.51)).toBe('doyar');
  });

  it('aynı tohum her seferinde aynı sayıları verir', () => {
    expect(katmanIstatistigi('xavier', 'tanh')).toEqual(katmanIstatistigi('xavier', 'tanh'));
  });
});

describe('dropout', () => {
  const tam = dropoutIleri(0.5, null, null);

  it('dropout yokken gizli nöronların hepsi pozitif, çıktı 1,277', () => {
    [0.9, 0.35, 0.7, 0.65].forEach((v, i) => expect(tam.h1[i]).toBeCloseTo(v, 12));
    [0.955, 0.645, 0.59, 0.545].forEach((v, i) => expect(tam.h2[i]).toBeCloseTo(v, 12));
    expect(tam.y).toBeCloseTo(1.277, 12);
  });

  it('kapanan nöron 0 olur, kalanlar 1 / (1 − p) ile büyür', () => {
    const d = dropoutIleri(0.5, [true, false, false, true], null);
    expect(d.h1).toEqual([(tam.h1[0] ?? 0) * 2, 0, 0, (tam.h1[3] ?? 0) * 2]);
    expect(dropoutIleri(0.8, null, null).olcek).toBeCloseTo(5, 12);
  });

  it('p = 0 iken maske hiçbir nöronu kapatmaz ve çıktı değişmez', () => {
    const r = tohumluUretec(3);
    for (let i = 0; i < 50; i++) {
      const m1 = maskeCek(r, 0);
      const m2 = maskeCek(r, 0);
      expect([...m1, ...m2].every(Boolean)).toBe(true);
      expect(dropoutIleri(0, m1, m2).y).toBe(tam.y);
    }
  });

  it('ters dropout katmanın çıktısını ortalamada değiştirmez', () => {
    const r = tohumluUretec(11);
    const toplam = [0, 0, 0, 0];
    const N = 40000;
    for (let i = 0; i < N; i++) {
      dropoutIleri(0.5, maskeCek(r, 0.5), null).h1.forEach((v, j) => {
        toplam[j] = (toplam[j] ?? 0) + v;
      });
    }
    toplam.forEach((t, j) => expect(Math.abs(t / N - (tam.h1[j] ?? 0))).toBeLessThan(0.02));
  });

  it('varsayılan tohumda her maske en az bir nöron kapatır ve hiçbir katman tamamen kapanmaz', () => {
    const { maskeler } = dropoutHesapla({ p: 0.5, tohum: 2 });
    for (const m of maskeler) {
      expect(m.some((v) => !v)).toBe(true);
      expect(m.some(Boolean)).toBe(true);
    }
    expect(dropoutKonusu.uret({ p: 0.5, tohum: 2 }).uyari).toBeUndefined();
  });

  it('uyarılar: p = 0 hiç kapanmaz, bir katmanın dört nöronu da kapanırsa katman boş', () => {
    expect(dropoutKonusu.uret({ p: 0, tohum: 2 }).uyari).toBe('hicKapanmaz');
    expect(dropoutKonusu.uret({ p: 0.8, tohum: 20 }).uyari).toBe('katmanBos');
  });
});

describe('batch normalization', () => {
  const ilk = BN_GUNLER.slice(0, 4);

  it('ilk batch ve sekiz günün sütun ortalamaları ve varyansları', () => {
    expect(sutunIstatistigi(ilk)).toEqual({ ort: [16.25, 29.75], varyans: [9.1875, 18.6875] });
    expect(sutunIstatistigi(BN_GUNLER)).toEqual({ ort: [21.875, 39.125], varyans: [41.859375, 109.609375] });
  });

  it('normalleştirilmiş her sütunun ortalaması 0, varyansı ε payıyla 1', () => {
    for (const X of [ilk, BN_GUNLER.slice(4)]) {
      const b = batchNorm(X, [1, 1], [0, 0]);
      for (const j of [0, 1]) {
        expect(ortalama(sutun(b.xhat, j))).toBeCloseTo(0, 12);
        const v = b.varyans[j] ?? 0;
        expect(varyans(sutun(b.xhat, j))).toBeCloseTo(v / (v + 1e-5), 12);
      }
      expect(b.y).toEqual(b.xhat);
    }
  });

  it('çıktı sütununun ortalaması β, sapması γ olur', () => {
    const b = batchNorm(ilk, [2.5, 0.5], [-3, 1.5]);
    expect(ortalama(sutun(b.y, 0))).toBeCloseTo(-3, 12);
    expect(ortalama(sutun(b.y, 1))).toBeCloseTo(1.5, 12);
    expect(Math.sqrt(varyans(sutun(b.y, 0)))).toBeCloseTo(2.5, 4);
    expect(Math.sqrt(varyans(sutun(b.y, 1)))).toBeCloseTo(0.5, 4);
  });

  it('γ = σ ve β = μ normalleştirmeyi geri alır', () => {
    const b = batchNorm(ilk, [1, 1], [0, 0]);
    const geri = batchNorm(ilk, b.sapma, b.ort);
    geri.y.forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(ilk[i]?.[j] ?? Number.NaN, 9)));
  });

  it('tek örnekli batch: varyans 0, normalleştirilmiş değer 0, çıktı β', () => {
    const b = batchNorm([[12, 25]], [2, 1], [1, 0]);
    expect(b.varyans).toEqual([0, 0]);
    expect(b.xhat).toEqual([[0, 0]]);
    expect(b.y).toEqual([[1, 0]]);
  });

  it('konu: tahminde aynı günler eğitimdekinden başka bir çıktı verir', () => {
    const { hesap } = batchNormKonusu.uret({ batch: 1, gamma1: 2, beta1: 1, gamma2: 1, beta2: 0 }).timeline.initial;
    expect(hesap?.['mu1']).toBe(16.25);
    expect(hesap?.['mut1']).toBe(21.875);
    expect(hesap?.['y11']).not.toBeCloseTo(Number(hesap?.['yt11']), 2);
  });
});
