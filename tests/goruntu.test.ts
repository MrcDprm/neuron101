import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ac, afinUygula, asindir, bayt, bolgeBuyut, buyukluk, canny, donmeMatrisi, esitlemeTablosu, fft2, filtrele, frekansSuz, gaussFiltre, gaussGurultu, genislet, genlik, GRI,
  griyeCevir, IKILI, kapa, kanal, kaydir, kutuFiltre, medyanFiltre, N, otsu, RENKLI, rgbHsv, seyrelt, sobelX, sobelY, soldur, tabloUygula, tonKaydir, tuzBiber, yapiElemani,
  yuvarla, type Bicim, type Resim,
} from '@/lib/goruntu';

// scripts/opencv_referans.py ile yerelde OpenCV'den alınan sonuçlar.
const REF = JSON.parse(readFileSync(new URL('./veri/opencv-goruntu.json', import.meta.url), 'utf8')) as { opencv: string; sonuc: Record<string, unknown> };
const R = REF.sonuc;
const baytlar = (ad: string) => [...Buffer.from(R[ad] as string, 'base64')];
const bitler = (ad: string) => baytlar(ad).flatMap((b) => Array.from({ length: 8 }, (_, k) => (b >> (7 - k)) & 1));

// float64 sonuçlarda üç toplam: değerler, kareleri ve sıraya göre ağırlıklı toplam.
function toplamlar(v: readonly number[]) {
  let [a, b, c] = [0, 0, 0];
  v.forEach((x, i) => {
    a += x;
    b += x * x;
    c += x * ((i % 97) + 1);
  });
  return [a, b, c];
}
function ayniToplam(r: Resim, ad: string) {
  const ref = R[ad] as number[];
  toplamlar(r.v).forEach((x, i) => expect(Math.abs(x - ref[i]!), `${ad} ${i}: ${x} ve ${ref[i]}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(ref[i]!))));
}
const ikili = (r: Resim) => r.v.map((x) => (x ? 1 : 0));
const farkSayisi = (a: readonly number[], b: readonly number[]) => a.filter((x, i) => x !== b[i]).length;

describe('görüntü hesapları OpenCV ile aynı', () => {
  it(`OpenCV ${REF.opencv}: gri dönüşüm ve HSV birebir`, () => {
    expect(GRI.v).toEqual(baytlar('gri'));
    expect(Array.from({ length: N * N }, (_, i) => griyeCevir(RENKLI[3 * i]!, RENKLI[3 * i + 1]!, RENKLI[3 * i + 2]!))).toEqual(GRI.v);
    const hsv = Array.from({ length: N * N }, (_, i) => rgbHsv(RENKLI[3 * i]!, RENKLI[3 * i + 1]!, RENKLI[3 * i + 2]!)).flat();
    expect(hsv).toEqual(baytlar('hsv'));
  });

  it('tonu kaydırıp RGB’ye dönmek', () => {
    // OpenCV 5 bu dönüşümde vektör komutlarıyla çarpıp toplar; on binde birkaç kanal bir düzey farklı çıkabilir.
    for (const k of [30, 90, 150]) {
      const [a, b] = [tonKaydir(RENKLI, k), baytlar(`ton${k}`)];
      expect(Math.max(...a.map((x, i) => Math.abs(x - b[i]!))), `${k}`).toBeLessThanOrEqual(1);
      expect(farkSayisi(a, b), `${k}`).toBeLessThan(a.length / 1000);
    }
  });

  it('seyreltme', () => {
    for (const k of [2, 4, 8]) expect(seyrelt(GRI, k).v).toEqual(baytlar(`seyrelt${k}`));
  });

  it('döndürme matrisi ve ters eşleme, en yakın komşu ve çift doğrusal', () => {
    for (const [aci, olcek] of [[30, 1.0], [-45, 0.75], [90, 1.5], [135, 1.25]] as const) {
      const M = donmeMatrisi((N - 1) / 2, (N - 1) / 2, aci, olcek);
      const ad = `${aci}_${olcek === 1 ? '1.0' : olcek}`;
      (R[`matris${ad}`] as number[]).forEach((x, i) => expect(M[i]).toBeCloseTo(x, 12));
      const g = { ...GRI, v: GRI.v.map(Number) };
      ayniToplam(afinUygula(g, M, 'yakin'), `afin${ad}_yakin`);
      ayniToplam(afinUygula(g, M, 'dogrusal'), `afin${ad}_dogrusal`);
    }
  });

  it('histogram eşitleme ve Otsu', () => {
    for (const oran of [0.3, 0.5]) {
      const s = soldur(GRI, oran);
      expect(tabloUygula(s, esitlemeTablosu(s)).v).toEqual(baytlar(`esitle${oran}`));
      expect(otsu(s).esik).toBe(R[`otsu_soluk${oran}`]);
    }
    expect(otsu(GRI).esik).toBe(R['otsu']);
  });

  it('evrişim, kutu ve Gauss filtreleri', () => {
    const cekirdek = { kutu: new Array<number>(9).fill(1 / 9), keskin: [0, -1, 0, -1, 5, -1, 0, -1, 0], kabartma: [-2, -1, 0, -1, 1, 1, 0, 1, 2] };
    for (const [ad, k] of Object.entries(cekirdek)) ayniToplam(filtrele(GRI, k, 3), `filtre_${ad}`);
    // 9'a kadar sabit tablo, 11'de σ boydan türetilir.
    for (const k of [3, 5, 7, 9, 11]) {
      ayniToplam(kutuFiltre(GRI, k), `kutu${k}`);
      ayniToplam(gaussFiltre(GRI, k), `gauss${k}`);
    }
    for (const s of [0.5, 1, 2]) ayniToplam(gaussFiltre(GRI, 5, s), `gauss5_${s === 1 ? '1.0' : s === 2 ? '2.0' : s}`);
  });

  it('gürültü ve medyan', () => {
    const gg = gaussGurultu(GRI, 20, 3);
    const tb = tuzBiber(GRI, 0.1, 3);
    expect(gg.v).toEqual(baytlar('gurultu_gauss'));
    expect(tb.v).toEqual(baytlar('gurultu_tuz'));
    for (const k of [3, 5, 7]) {
      expect(medyanFiltre(tb, k).v).toEqual(baytlar(`medyan_tuz${k}`));
      expect(medyanFiltre(gg, k).v).toEqual(baytlar(`medyan_gauss${k}`));
    }
  });

  it('Sobel ve Canny', () => {
    ayniToplam(sobelX(GRI), 'sobelx');
    ayniToplam(sobelY(GRI), 'sobely');
    ayniToplam(buyukluk(sobelX(GRI), sobelY(GRI)), 'buyukluk');
    for (const s of [0.5, 1, 2]) {
      const u8 = { ...GRI, v: gaussFiltre(GRI, 5, s).v.map(bayt) };
      for (const [alt, ust] of [[20, 60], [40, 100], [80, 200], [10, 30]] as const) {
        const ad = `canny${s === 1 ? '1.0' : s === 2 ? '2.0' : s}_${alt}_${ust}`;
        expect(farkSayisi(ikili(canny(u8, alt, ust).kenar), bitler(ad)), ad).toBe(0);
      }
    }
    expect(farkSayisi(ikili(canny(GRI, 40, 100).kenar), bitler('canny_ham_40_100'))).toBe(0);
  });

  it('Fourier: genlik, alçak ve yüksek geçiren süzgeç', () => {
    const v = toplamlar(genlik(fft2(GRI)));
    (R['fft_genlik'] as number[]).forEach((x, i) => expect(Math.abs(v[i]! - x)).toBeLessThanOrEqual(1e-9 * Math.abs(x)));
    for (const r of [4, 8, 16]) {
      ayniToplam(frekansSuz(GRI, r, true), `fourier_alcak${r}`);
      ayniToplam(frekansSuz(GRI, r, false), `fourier_yuksek${r}`);
    }
    // fftshift kendi tersidir.
    const x = Array.from({ length: N * N }, (_, i) => i);
    expect(kaydir(kaydir(x, N), N)).toEqual(x);
  });

  it('yapı elemanları ve morfoloji', () => {
    for (const bicim of ['kare', 'arti', 'elips'] as Bicim[]) {
      for (const k of [3, 5, 7]) {
        const e = yapiElemani(bicim, k);
        expect(e, `${bicim}${k}`).toEqual(R[`eleman_${bicim}${k}`]);
        for (const [ad, f] of [['asindir', asindir], ['genislet', genislet], ['ac', ac], ['kapa', kapa]] as const) {
          expect(farkSayisi(ikili(f(IKILI, e, k)), bitler(`${ad}_${bicim}${k}`)), `${ad} ${bicim}${k}`).toBe(0);
        }
      }
    }
  });

  it('bölge büyütme, floodFill ile aynı', () => {
    for (const [satir, sutun] of [[4, 4], [12, 34], [28, 28], [44, 32]] as const) {
      for (const tol of [4, 10, 20, 40]) expect(farkSayisi(bolgeBuyut(GRI, satir, sutun, tol).bolge, bitler(`bolge${satir}_${sutun}_${tol}`)), `${satir} ${sutun} ${tol}`).toBe(0);
    }
  });
});

describe('yardımcılar', () => {
  it('yarımlar çifte yuvarlanır', () => {
    expect([0.5, 1.5, 2.5, -0.5, -1.5, 2.4, 2.6].map(yuvarla)).toEqual([0, 2, 2, -0, -2, 2, 3]);
  });
  it('kanallar ve ikili levha', () => {
    expect(kanal(RENKLI, 1).v[0]).toBe(RENKLI[1]);
    expect(new Set(IKILI.v)).toEqual(new Set([0, 255]));
  });
});
