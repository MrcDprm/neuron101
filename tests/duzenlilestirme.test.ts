import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { eksenCentikleri, geriX, geriY, logCentikYazisi, olcekOf, vx, vy } from '@/components/sahneler/VeriSahnesi.tsx';
import { doldur } from '@/lib/bicim';
import type { Uretim } from '@/lib/konu';
import { agiEgit, AG, DERECE, duzenlilestirmeTablosu, enIyiSira, enKucukYer, erkenDurdur, l1Yolu, l2Uydur, tanh, USLER } from '@/lib/duzenlilestirme';
import { DONDURMA, POLINOM, polinomUydur } from '@/lib/veri';
import { hesapla as asiriHesapla } from '../icerik/03-ornekten-ogrenmek/asiri-ogrenme/konu';
import duzenlilestirme, { UYARI_KATI } from '../icerik/08-derin-egitim/duzenlilestirme/konu';
import erkenDurdurma, { hesapla as erkenHesapla, SAHNE as ERKEN_SAHNE } from '../icerik/08-derin-egitim/erken-durdurma/konu';

// Konunun iki dildeki adım metinleri ve hesap satırları, ön bilgiden.
function metinler(klasor: string) {
  return (['tr', 'en'] as const).map((dil) => {
    const ham = readFileSync(new URL(`../icerik/08-derin-egitim/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
    const on = parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)![1]!) as { adimlar: Record<string, { metin: string }>; hesap: string[] };
    return { dil, on };
  });
}

// Bir üretimin bütün adım metinleri ve hesap satırları, doldurulmuş olarak.
function dolu(uretim: Uretim, on: ReturnType<typeof metinler>[number]['on'], dil: 'tr' | 'en') {
  const { deger = {}, hesap = {} } = uretim.timeline.initial as Record<string, Record<string, number>>;
  const d = { ...deger, ...hesap };
  return [...uretim.timeline.steps.map((s) => on.adimlar[s.id.split('@')[0]!]!.metin), ...on.hesap].map((m) => doldur(m, d, dil));
}

// İki ondalıkla sıfır görünen sayı: 0,00 ya da 0.00, başka bir sayının parçası değilken.
const SIFIR_GORUNEN = /(^|[^\d,.])−?0[,.]00(?![\d])/;

const yakin = (a: readonly number[], b: readonly number[], tolerans: number) => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${i}: ${v} ve ${b[i]}`).toBeLessThanOrEqual(tolerans * Math.max(1, Math.abs(b[i]!))));
};

// Bir günün özellikleri ve kalanları; optimallik koşulları bunlarla denetlenir.
const ozellik = (x: number) => Array.from({ length: DERECE }, (_, k) => ((x - POLINOM.merkez) / POLINOM.olcek) ** (k + 1));
function kalanlar(c: readonly number[]) {
  return DONDURMA.x.map((x, i) => DONDURMA.y[i]! - c[0]! - ozellik(x).reduce((t, v, k) => t + v * c[k + 1]!, 0));
}
// k. özelliğin kalanlarla ortalama çarpımı: (1/n) Σ tₖ r.
const egim = (c: readonly number[], k: number) => {
  const r = kalanlar(c);
  return DONDURMA.x.reduce((t, x, i) => t + ozellik(x)[k]! * r[i]!, 0) / DONDURMA.x.length;
};

describe('L1 ve L2', () => {
  const tablo = duzenlilestirmeTablosu();

  it('λ 0,01 ile 10 arasında, çeyrek üslerle 13 değer', () => {
    expect(USLER).toHaveLength(13);
    expect(10 ** USLER[0]!).toBeCloseTo(0.01, 12);
    expect(10 ** USLER.at(-1)!).toBeCloseTo(10, 12);
  });

  // scikit-learn 1.x ile yerelde alınan sayılar: Ridge(alpha = 8λ) ve Lasso(alpha = λ / 2, tol = 1e-14).
  const SKLEARN: Record<number, { ridge: number[]; lasso: number[] }> = {
    [-2]: {
      ridge: [39.527521, 15.054681, -2.897299, 1.218501, 0.051817, -0.190609, 3.507137, -0.549922],
      lasso: [39.762382, 19.533841, 2.325729, -8.900297, -25.000282, 0, 23.324193, 4.843614],
    },
    [-1]: {
      ridge: [39.012896, 9.343227, -0.271328, 3.346715, 0.342236, 1.675086, 0.845596, 0.987147],
      lasso: [39.220769, 15.822311, -1.006316, 0, 0, -0.129118, 1.866324, 0],
    },
    0: {
      ridge: [39.037027, 3.48853, 0.073793, 2.259512, 0.147112, 1.867184, 0.200217, 1.699299],
      lasso: [39.308324, 14.66592, 0, 0, 0, 0, 0, 0],
    },
    1: {
      ridge: [39.112628, 0.604105, 0.013945, 0.441741, 0.021752, 0.387586, 0.027095, 0.364087],
      lasso: [39.173946, 3.91564, 0, 0, 0, 0, 0, 0],
    },
  };

  it.each([-2, -1, 0, 1])('scikit-learn ile aynı katsayılar, k = %d', (k) => {
    const i = USLER.indexOf(k);
    yakin(tablo.l2[i]!.c, SKLEARN[k]!.ridge, 1e-6);
    yakin(tablo.l1[i]!.c, SKLEARN[k]!.lasso, 1e-5);
    // Lasso'nun sıfırları scikit-learn'deki sıfırlarla aynı yerde.
    tablo.l1[i]!.c.forEach((c, j) => expect(c === 0, `c${j}`).toBe(SKLEARN[k]!.lasso[j] === 0));
  });

  it('L2 çözümünde J’nin gradyanı sıfır: kesişimde Σ r = 0, ötekilerde (1/n) Σ tₖ r = λ cₖ', () => {
    for (const u of tablo.l2) {
      expect(Math.abs(kalanlar(u.c).reduce((t, r) => t + r, 0))).toBeLessThan(1e-9);
      for (let k = 0; k < DERECE; k++) expect(egim(u.c, k)).toBeCloseTo(u.lambda * u.c[k + 1]!, 9);
    }
  });

  it('L1 çözümü optimallik koşullarını sağlıyor: sıfır olmayanda (1/n) Σ tₖ r = λ/2 · işaret, sıfırda |…| ≤ λ/2', () => {
    for (const u of tablo.l1) {
      for (let k = 0; k < DERECE; k++) {
        const g = egim(u.c, k);
        const c = u.c[k + 1]!;
        if (c === 0) expect(Math.abs(g)).toBeLessThanOrEqual(u.lambda / 2 + 1e-9);
        else expect(g).toBeCloseTo((u.lambda / 2) * Math.sign(c), 8);
      }
    }
  });

  it('koordinat inişi en çok tur sınırına varmadan yakınsıyor', () => {
    const tur = l1Yolu(DONDURMA.x, DONDURMA.y, [...USLER].reverse().map((k) => 10 ** k)).map((s) => s.tur);
    for (const t of tur) expect(t).toBeLessThan(100_000);
  });

  it('λ = 0 3. ünitedeki 7. dereceden polinomla aynı: sekiz günün hepsinden geçiyor', () => {
    // 3. ünitedeki çözüm köşegene 1e-9 ekler; sekiz bilinmeyenli bu kötü koşullu sistemde katsayılar binde birden
    // az kayar, eğri gözle aynıdır.
    yakin(l2Uydur(DONDURMA.x, DONDURMA.y, 0), polinomUydur(DONDURMA.x, DONDURMA.y, 7), 1e-3);
    expect(tablo.sifir.egitim).toBeLessThan(1e-12);
  });

  describe('metinlerin söyledikleri her λ’da doğru', () => {
    it('L2’de hiçbir katsayı sıfır değil; L1’de en az biri sıfır ve sıfırlar λ büyüdükçe artıyor', () => {
      for (const u of tablo.l2) expect(Math.min(...u.c.slice(1).map(Math.abs))).toBeGreaterThan(0);
      tablo.l1.forEach((u, i) => {
        expect(u.sifir).toBeGreaterThanOrEqual(1);
        if (i > 0) expect(u.sifir).toBeGreaterThanOrEqual(tablo.l1[i - 1]!.sifir);
      });
    });

    it('λ büyüdükçe en büyük katsayı küçülüyor; hepsi cezasız polinomunkinden küçük', () => {
      for (const t of [tablo.l1, tablo.l2]) {
        t.forEach((u, i) => {
          expect(u.enBuyuk).toBeLessThan(tablo.sifir.enBuyuk);
          if (i > 0) expect(u.enBuyuk).toBeLessThan(t[i - 1]!.enBuyuk);
        });
      }
    });

    it('L1’in en iyi λ’sında yalnızca c₁ kalıyor ve 3. ünitede de en iyi polinom doğru', () => {
      const u = tablo.l1[enIyiSira(tablo.l1)]!;
      expect(u.sifir).toBe(DERECE - 1);
      expect(u.c[1]).not.toBe(0);
      expect(asiriHesapla({}).enIyi).toBe(1);
    });

    it('uyarı, doğrulama hatası iki cezanın da inebildiği değerin üç katını geçince ve λ’nın yönüne göre çıkıyor', () => {
      const ortak = Math.max(tablo.l1[enIyiSira(tablo.l1)]!.dogrulama, tablo.l2[enIyiSira(tablo.l2)]!.dogrulama);
      for (const tur of [1, 2]) {
        const t = tur === 1 ? tablo.l1 : tablo.l2;
        const enIyi = enIyiSira(t);
        const uyarisiz: number[] = [];
        USLER.forEach((k, i) => {
          const { uyari } = duzenlilestirme.uret({ tur, k });
          const uzak = t[i]!.dogrulama > UYARI_KATI * ortak;
          expect(uyari).toBe(uzak ? (i < enIyi ? 'kucuk' : 'buyuk') : undefined);
          if (!uzak) uyarisiz.push(i);
        });
        // Uyarısız λ'lar en iyi λ'nın çevresinde kesintisiz bir aralık: uyarı yalnızca iki uçta çıkar.
        expect(uyarisiz).toContain(enIyi);
        expect(uyarisiz.at(-1)! - uyarisiz[0]!).toBe(uyarisiz.length - 1);
      }
      // Varsayılan girdide uyarı yok.
      expect(duzenlilestirme.uret({ tur: 2, k: -1.5 }).uyari).toBeUndefined();
      // Cezasız eğri iki türün de en kötü λ'sından kötü: λ sıfıra inince eğri ezbere döner.
      expect(tablo.sifir.dogrulama).toBeGreaterThan(UYARI_KATI * ortak);
    });

    it('metinler her girdide doldurulur, sıfır görünen sayı ve İngilizcede tekil çoğul uyumsuzluğu yok', () => {
      const diller = metinler('duzenlilestirme');
      for (const tur of [1, 2]) {
        for (const k of USLER) {
          const u = duzenlilestirme.uret({ tur, k });
          for (const { dil, on } of diller) {
            for (const m of dolu(u, on, dil)) {
              expect(m, `${dil} ${tur} ${k}: ${m}`).not.toMatch(/\{\w+(:[\de])?\}/);
              expect(m, `${dil} ${tur} ${k}: ${m}`).not.toMatch(SIFIR_GORUNEN);
              if (dil === 'en') expect(m, `${tur} ${k}: ${m}`).not.toMatch(/\b1 (\w+ )?coefficients/);
            }
          }
        }
      }
    });
  });
});

describe('erken durdurma', () => {
  it('tanh dört işlemle Math.tanh ile aynı', () => {
    for (let x = -25; x <= 25; x += 0.037) expect(Math.abs(tanh(x) - Math.tanh(x))).toBeLessThan(4e-16);
    expect(tanh(0)).toBe(0);
  });

  it('sabır sayacı: çözümlü sorudaki gibi 7. epokta durur, 4. epoğu seçer', () => {
    // 0. eleman eğitimden öncesidir.
    expect(erkenDurdur([99, 5, 4.1, 4.3, 3.8, 3.9, 4, 4.2, 3.7], 3)).toEqual({ enIyi: 4, dur: 7, durdu: true });
    expect(erkenDurdur([5, 4, 3, 2], 3)).toEqual({ enIyi: 3, dur: 3, durdu: false });
    expect(enKucukYer([3, 1, 2, 1])).toBe(1);
  });

  // PyTorch 2.13, float64, aynı başlangıç ağırlıklarıyla nn.Linear, Tanh, MSELoss ve Adam(lr = 0,05): e. epoktan
  // sonraki eğitim ve doğrulama kaybı, 100 ile çarpılmış.
  const TORCH: Record<number, [number, number]> = {
    1: [29.44842244159226, 16.64422109131793],
    2: [16.38401984223052, 7.570843423157638],
    5: [17.255937851316496, 26.818660777070235],
    10: [9.75450541883255, 15.002484747394076],
    20: [4.230609007705686, 1.019331365024532],
    50: [3.2692997040803453, 0.8565661905090857],
  };

  it('PyTorch ile aynı eğitim', () => {
    const { egitim, dogrulama } = agiEgit(6);
    expect(egitim).toHaveLength(AG.epok + 1);
    for (const [e, [tr, va]] of Object.entries(TORCH)) yakin([egitim[Number(e)]!, dogrulama[Number(e)]!], [tr, va], 1e-9);
  });

  it('varsayılan tohumda belirgin bir dip var ve sabır 20 onu buluyor', () => {
    const h = erkenHesapla({ tohum: 6, sabir: 20 });
    expect(h.enIyi).toBe(h.gercek);
    expect(h.dogrulama[AG.epok]! / h.dogrulama[h.gercek]!).toBeGreaterThan(10);
    expect(h.egitim[AG.epok]!).toBeLessThan(0.01);
    expect(erkenDurdurma.uret({ tohum: 6, sabir: 20 }).uyari).toBeUndefined();
    // Çok kısa sabır ilk tümsekte durur; dene metni bunu söylüyor.
    expect(erkenDurdurma.uret({ tohum: 6, sabir: 5 }).uyari).toBe('erken');
  });

  it(
    'metinlerin söyledikleri her tohumda ve her sabırda doğru',
    () => {
      for (let tohum = 1; tohum <= 99; tohum++) {
        for (let sabir = 5; sabir <= 300; sabir += 5) {
          const h = erkenHesapla({ tohum, sabir });
          const { egitim: e, dogrulama: v, enIyi, dur, gercek } = h;
          const ad = `tohum ${tohum}, sabır ${sabir}`;
          // Sabır en çok 300: eğitim her zaman 1000. epoktan önce durur.
          expect(h.durdu, ad).toBe(true);
          // İlk epoklarda iki kayıp da iniyor.
          expect(enIyi, ad).toBeGreaterThan(1);
          expect(e[enIyi]!, ad).toBeLessThan(e[1]!);
          expect(v[enIyi]!, ad).toBeLessThan(v[1]!);
          // Durma anındaki doğrulama kaybı en iyisinden büyük; geri dönmek kazandırır.
          expect(v[dur]!, ad).toBeGreaterThan(v[enIyi]!);
          // Sonunda doğrulama kaybı yükselir, eğitim kaybı neredeyse sıfırdır.
          expect(v[AG.epok]!, ad).toBeGreaterThan(v[gercek]!);
          expect(e[AG.epok]!, ad).toBeLessThan(0.25);
          // Doğrulama kaybının en küçüğü bile eksenin tabanının üstünde: işaretler yazdıkları yerde durur.
          expect(v[gercek]!, ad).toBeGreaterThanOrEqual(ERKEN_SAHNE.yMin);
        }
      }
    },
    30_000,
  );

  it(
    'metinler her tohumda ve her sabırda doldurulur, hiçbir kayıp 0,00 görünmez',
    () => {
      const diller = metinler('erken-durdurma');
      for (let tohum = 1; tohum <= 99; tohum++) {
        for (let sabir = 5; sabir <= 300; sabir += 5) {
          const u = erkenDurdurma.uret({ tohum, sabir });
          for (const { dil, on } of diller) {
            for (const m of dolu(u, on, dil)) {
              expect(m, `${dil} tohum ${tohum}, sabır ${sabir}: ${m}`).not.toMatch(/\{\w+(:[\de])?\}/);
              expect(m, `${dil} tohum ${tohum}, sabır ${sabir}: ${m}`).not.toMatch(SIFIR_GORUNEN);
            }
          }
        }
      }
    },
    60_000,
  );
});

describe('logaritmik eksen', () => {
  it('çentikler onun kuvvetlerinde, yazıları sondaki sıfırlar olmadan', () => {
    expect(eksenCentikleri(1, 1000, 1, true)).toEqual([1, 10, 100, 1000]);
    expect(eksenCentikleri(0.001, 1000, 1, true)).toEqual([0.001, 0.01, 0.1, 1, 10, 100, 1000]);
    expect(eksenCentikleri(0.02, 50, 1, true)).toEqual([0.1, 1, 10]);
    expect(eksenCentikleri(0, 10, 2, false)).toEqual([0, 2, 4, 6, 8, 10]);
    expect([0.001, 0.1, 1, 1000].map((k) => logCentikYazisi(k, 'tr'))).toEqual(['0,001', '0,1', '1', '1000']);
    expect(logCentikYazisi(0.01, 'en')).toBe('0.01');
  });

  it('sınırı sıfır, eksi ya da ters olan logaritmik eksen hata verir, döngüye girmez', () => {
    expect(() => eksenCentikleri(0, 1000, 1, true)).toThrow();
    expect(() => eksenCentikleri(-1, 1000, 1, true)).toThrow();
    expect(() => eksenCentikleri(10, 10, 1, true)).toThrow();
    expect(() => eksenCentikleri(100, 10, 1, true)).toThrow();
  });

  it('piksele çevirip geri almak değeri verir; uçlar alanın kenarında, sıfır tabanda', () => {
    const o = olcekOf(ERKEN_SAHNE);
    for (const x of [1, 2, 32, 500, 1000]) expect(geriX(o, vx(o, x))).toBeCloseTo(x, 9);
    for (const y of [0.001, 0.0033, 0.119, 7.3, 1000]) expect(geriY(o, vy(o, y)) / y).toBeCloseTo(1, 12);
    expect(vx(o, 1)).toBeCloseTo(o.alan.x, 9);
    expect(vx(o, 1000)).toBeCloseTo(o.alan.x + o.alan.genislik, 9);
    expect(vy(o, 1000)).toBeCloseTo(o.alan.y, 9);
    expect(vy(o, 0)).toBeCloseTo(o.alan.y + o.alan.yukseklik, 9);
    // Doğrusal eksen eskisi gibi.
    const d = olcekOf({ xMin: 0, xMax: 10, yMin: -5, yMax: 5, xAdim: 1, yAdim: 1 });
    expect(geriX(d, vx(d, 3.7))).toBeCloseTo(3.7, 12);
    expect(geriY(d, vy(d, -2.2))).toBeCloseTo(-2.2, 12);
  });
});
