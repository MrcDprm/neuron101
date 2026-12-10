import { describe, expect, it } from 'vitest';
import { benzetme, birim, BPE_METNI, bpeEgit, bpeKodla, DILLER, enYakinlar, kimlikler, ORNEKLER, kosinus, pcaIki, pencereler, sec, SERI, sicaklikla, SOZLUK, topK, type Dil } from '@/lib/dizi';
import { ileri, konumKodu, type TransformerYapisi } from '@/lib/transformer';
import { carp, cevir, devrikCarp, hatirlamaGirdisi, hatirlamaIleri, kodla, lstmGeri, norm, rnnDil, rnnGeri, type Agirlik, type HatirlamaTuru } from '@/lib/yinelemeli';
import GOMME from '@/lib/dizi-gomme.json';
import RNN from '@/lib/dizi-rnn.json';
import HAT from '@/lib/dizi-hatirlama.json';
import DIKKATSIZ from '@/lib/dizi-ceviri-dikkatsiz.json';
import DIKKATLI from '@/lib/dizi-ceviri-dikkatli.json';
import CEVIRI from '@/lib/dizi-ceviri.json';
import TRANSFORMER from '@/lib/dizi-transformer.json';
import REF from './veri/dizi-referans.json';
import { ayni } from './referans';

// Karar kaydı 008, bölüm 5: sitenin hesapları NumPy, tiktoken, scikit-learn ve PyTorch ile karşılaştırılır. Referans
// scripts/dizi_referans.py ile yerelde üretilir.

const yakin = (a: readonly number[], b: readonly number[], ad: string, tol = 1e-9) => {
  expect(a.length, ad).toBe(b.length);
  a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${ad} ${i}: ${x} ve ${b[i]}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b[i]!))));
};
// Gradyan normları 1e-30'a kadar iner: mutlak tolerans bunları sıfırdan ayıramaz, karşılaştırma bağıldır.
const bagil = (a: readonly number[], b: readonly number[], ad: string, tol = 1e-8) => {
  expect(a.length, ad).toBe(b.length);
  a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${ad} ${i}: ${x} ve ${b[i]}`).toBeLessThanOrEqual(tol * Math.abs(b[i]!)));
};
// Tam gradyan vektörü: işaret ve yön hatasını da yakalar. Tolerans vektörün en büyük öğesine göredir.
const vektorAyni = (a: readonly number[], b: readonly number[], ad: string, tol = 1e-8) => {
  expect(a.length, ad).toBe(b.length);
  const olcek = Math.max(...b.map(Math.abs));
  a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${ad} ${i}: ${x} ve ${b[i]}`).toBeLessThanOrEqual(tol * olcek));
};
const vektorler = (dil: Dil): number[][] => {
  const v = GOMME[dil].vektor;
  return SOZLUK[dil].map((_, i) => v.slice(i * 16, (i + 1) * 16));
};

describe('kayan pencere', () => {
  it.each(REF.pencere)('boy $boy, adım $adim, ufuk $ufuk NumPy ile aynı', (r) => {
    const p = pencereler(SERI, r.boy, r.adim, r.ufuk);
    expect(p.length).toBe(r.adet);
    ayni(
      p.flatMap((w) => w.girdi),
      r.girdi,
      'girdi',
    );
    ayni(
      p.flatMap((w) => w.hedef),
      r.hedef,
      'hedef',
    );
  });

  it('seri kısa kalırsa pencere çıkmaz, adım seriyi aşınca tek pencere kalır', () => {
    expect(pencereler([1, 2, 3], 3, 1, 1)).toEqual([]);
    expect(pencereler([1, 2, 3, 4], 2, 10, 1)).toEqual([{ bas: 0, girdi: [1, 2], hedef: [3] }]);
  });
});

describe('bayt düzeyinde BPE', () => {
  it.each(DILLER)('%s: birleştirmeler Python eşiyle, kodlama tiktoken ile aynı', (dil) => {
    const r = REF.bpe[dil];
    const m = bpeEgit(BPE_METNI[dil], 120);
    expect(m.map((b) => [b.a, b.b, b.yeni, b.sayi])).toEqual(r.birlesmeler);
    expect(r.tekil).toBe(true);
    r.cumleler.forEach((c, i) => expect(bpeKodla(c, m).flat(), c).toEqual(r.kodlar![i]));
  });

  it('birleştirme yokken her bayt bir token; Türkçe harf iki bayt', () => {
    expect(bpeKodla('süt', []).flat()).toEqual([115, 195, 188, 116]);
    expect(bpeEgit('', 5)).toEqual([]);
  });
});

describe('kelime vektörleri', () => {
  it.each(DILLER)('%s: komşular, benzetme ve PCA NumPy ve scikit-learn ile aynı', (dil) => {
    const V = vektorler(dil);
    const r = REF.gomme[dil];
    for (const k of r.komsu) {
      const s = enYakinlar(V, V[k.kelime]!, 5, [k.kelime]);
      expect(s.map((c) => c.i)).toEqual(k.komsu);
      yakin(
        s.map((c) => c.benzerlik),
        k.benzerlik,
        'benzerlik',
      );
    }
    for (const b of r.benzetme) {
      const s = benzetme(V, b.abc[0]!, b.abc[1]!, b.abc[2]!);
      expect(s.komsular.map((c) => c.i)).toEqual(b.komsu);
      yakin(
        s.komsular.map((c) => c.benzerlik),
        b.benzerlik,
        'benzetme',
      );
    }
    const p = pcaIki(r.pcaAlt.map((i) => V[i]!));
    yakin(p.izdusum.flat(), r.izdusum.flat(), 'izdüşüm');
    yakin([...p.aciklanan], r.aciklanan, 'açıklanan');
  });

  it('benzetme küçük dünyanın tekil ve çoğulunu bulur', () => {
    const V = vektorler('tr');
    const [a, b, c] = kimlikler('tr', ['kediler', 'kedi', 'köpek']);
    expect(SOZLUK.tr[benzetme(V, a!, b!, c!).komsular[0]!.i]).toBe('köpekler');
  });
});

describe('RNN dil modeli', () => {
  it.each(DILLER)('%s: gizli durumlar ve olasılıklar PyTorch ile aynı', (dil) => {
    const r = REF.rnn[dil];
    const s = rnnDil(RNN[dil].agirlik, r.ids);
    ayni(
      s.flatMap((a) => a.h),
      r.h,
      'h',
    );
    ayni(
      s.flatMap((a) => a.p),
      r.p,
      'p',
    );
    expect(s.map((a) => a.p.indexOf(Math.max(...a.p)))).toEqual(r.enOlasi);
  });
});

describe('hatırlama görevi', () => {
  const A = HAT.agirlik as Readonly<Record<HatirlamaTuru, Agirlik>>;
  it.each(REF.hatirlama.map((r) => [`${r.tur}, gecikme ${r.gecikme}, ölçek ${r.olcek}`, r] as const))('%s: ileri ve geri yayılım PyTorch ile aynı', (_, r) => {
    const tur = r.tur as HatirlamaTuru;
    const xs = hatirlamaGirdisi(r.hedef, r.gecikme, HAT.gurultu);
    const s = hatirlamaIleri(tur, A[tur], HAT.gizli, xs, r.olcek);
    yakin(s.logit, r.logit, 'logit');
    ayni(
      s.adimlar.flatMap((a) => a.h),
      r.h,
      'h',
    );
    const orta = Math.floor(s.adimlar.length / 2);
    if (tur === 'rnn') {
      const dh = rnnGeri(A.rnn, HAT.gizli, s, r.hedef, r.olcek);
      bagil(dh.map(norm), r.dhNorm, 'dh');
      vektorAyni(dh[0]!, r.dhIlk, 'ilk dh');
      vektorAyni(dh[orta]!, r.dhOrta, 'orta dh');
    }
    if (tur === 'lstm') {
      const g = lstmGeri(A.lstm, HAT.gizli, s, r.hedef);
      bagil(g.dh.map(norm), r.dhNorm, 'dh');
      bagil(g.dc.map(norm), r.dcNorm!, 'dc');
      vektorAyni(g.dh[0]!, r.dhIlk, 'ilk dh');
      vektorAyni(g.dh[orta]!, r.dhOrta, 'orta dh');
      vektorAyni(g.dc[0]!, r.dcIlk!, 'ilk dc');
    }
  });

  it('eğitim tablosu: RNN uzun gecikmede öğrenemiyor, GRU hepsinde öğreniyor', () => {
    const [rnn, gru] = [HAT.tablo.rnn, HAT.tablo.gru];
    expect(rnn[0]).toBeGreaterThan(0.95);
    expect(rnn.at(-1)).toBeLessThan(0.4);
    expect(Math.min(...gru)).toBeGreaterThan(0.95);
  });

  // Ağırlık büyüyünce tanh doyuma girer, 1 − h² sıfıra yaklaşır ve gradyan daha hızlı söner; küçülünce sönme durur.
  // LSTM'de hücre durumunun gradyanı uzun gecikmede de aynı büyüklükte kalır.
  it('RNN gradyanı geriye doğru söner, LSTM hücre durumunda söner', () => {
    const xs = hatirlamaGirdisi(1, 16, HAT.gurultu);
    const g = (olcek: number) => rnnGeri(HAT.agirlik.rnn, HAT.gizli, hatirlamaIleri('rnn', HAT.agirlik.rnn, HAT.gizli, xs, olcek), 1, olcek).map(norm);
    const normal = g(1);
    expect(normal[0]!).toBeLessThan(normal.at(-1)! * 1e-6);
    expect(g(2)[0]!).toBeLessThan(normal[0]!);
    expect(g(0.5)[0]!).toBeGreaterThan(normal[0]!);
    const l = lstmGeri(HAT.agirlik.lstm, HAT.gizli, hatirlamaIleri('lstm', HAT.agirlik.lstm, HAT.gizli, xs), 1).dc.map(norm);
    expect(l[0]!).toBeGreaterThan(l.at(-1)! / 10);
  });
});

describe('çeviri', () => {
  const nokta = SOZLUK.en.indexOf('.');
  it.each([
    ['dikkatsiz', DIKKATSIZ, false],
    ['dikkatli', DIKKATLI, true],
  ] as const)('%s: açgözlü çeviri ve dikkat ağırlıkları PyTorch ile aynı', (ad, A, dikkatli) => {
    REF.ceviri[ad].forEach((r) => {
      const s = cevir(A, dikkatli, r.ids, nokta, CEVIRI.gizli);
      expect(s.map((a) => a.cikti)).toEqual(r.cikti);
      ayni(
        s.flatMap((a) => a.p),
        r.p,
        'p',
      );
      if (r.dikkat)
        ayni(
          s.flatMap((a) => a.dikkat ?? []),
          r.dikkat,
          'dikkat',
        );
      ayni(
        kodla(A, r.ids, CEVIRI.gizli).flatMap((d) => d.h),
        r.kod,
        'kod',
      );
    });
  });

  it('dikkatli model örnek cümlelerin hepsini doğru çevirir', () => {
    for (const o of ORNEKLER) {
      const s = cevir(DIKKATLI, true, kimlikler('tr', o.tr), nokta, CEVIRI.gizli);
      expect(s.map((a) => SOZLUK.en[a.cikti])).toEqual(o.en);
    }
  });
});

describe('transformer', () => {
  const Y: TransformerYapisi = {
    d: 16,
    bas: TRANSFORMER.bas,
    blok: TRANSFORMER.blok,
    ff: TRANSFORMER.ff,
  };
  it.each(DILLER)('%s: logitler, blok, dikkat ağırlıkları ve konum kodu PyTorch ile aynı', (dil) => {
    const r = REF.transformer[dil];
    const A = TRANSFORMER[dil].agirlik;
    const s = ileri(A, Y, r.ids);
    ayni(s.logit.flat(), r.logit, 'logit');
    ayni(s.bloklar[0]!.cikti.flat(), r.blok0, 'blok');
    ayni(
      s.bloklar[0]!.baslar.flatMap((b) => b.agirlik.flat()),
      r.dikkat,
      'dikkat',
    );
    ayni(s.bloklar[0]!.baslar[0]!.cikti.flat(), r.sdpa, 'sdpa');
    ayni(
      ileri(A, Y, r.ids, { maske: false }).bloklar[0]!.baslar.flatMap((b) => b.agirlik.flat()),
      r.maskesiz,
      'maskesiz',
    );
    ayni(ileri(A, Y, r.ids, { konum: false }).logit.flat(), r.konumsuz, 'konumsuz');
    ayni(konumKodu(r.ids.length, 16).flat(), r.konum, 'konum');
  });

  it('sıcaklık ve top-k PyTorch ile aynı; seçim birikimli olasılıkla', () => {
    for (const o of REF.transformer.ornekleme) yakin(topK(sicaklikla(REF.transformer.tr.sonLogit, o.sicaklik), o.k), o.p, `T ${o.sicaklik}, k ${o.k}`);
    expect(sec([0.2, 0.5, 0.3], 0)).toBe(0);
    expect(sec([0.2, 0.5, 0.3], 0.2)).toBe(1);
    expect(sec([0.2, 0.5, 0.3], 0.999999)).toBe(2);
    expect(sec([0.5, 0.5, 0], 0.9999999999999999)).toBe(1);
  });
});

// Arayüz bu girdilere izin vermez; kütüphane yine de sessizce NaN üretmez ya da döngüde kalmaz.
describe('geçersiz girdi', () => {
  it('boyutu uymayan çarpım hata verir', () => {
    expect(() => carp([1, 2, 3], [1, 2])).toThrow();
    expect(() => carp([1, 2, 3, 4], [1, 2], [0])).toThrow();
    expect(() => devrikCarp([1, 2, 3], [1], 2)).toThrow();
    expect(carp([1, 2, 3, 4], [1, 1], [0, 1])).toEqual([3, 8]);
  });

  it('gürültüden uzun gecikme hata verir', () => {
    expect(() => hatirlamaGirdisi(0, HAT.gurultu.length / 4 + 1, HAT.gurultu)).toThrow();
    expect(hatirlamaGirdisi(0, HAT.gurultu.length / 4, HAT.gurultu)).toHaveLength(HAT.gurultu.length / 4 + 2);
  });

  it('adım, boy ya da ufuk sıfırsa pencereler hata verir', () => {
    expect(() => pencereler(SERI, 7, 0, 1)).toThrow();
    expect(() => pencereler(SERI, 0, 1, 1)).toThrow();
    expect(() => pencereler(SERI, 7, 1, 0)).toThrow();
  });

  it('boş cümle çevrilmez', () => {
    expect(() => cevir(DIKKATSIZ as Agirlik, false, [], 0, CEVIRI.gizli)).toThrow();
  });

  it('sıfır vektörün benzerliği 0, birim vektörü sıfırdır', () => {
    expect(kosinus([0, 0], [1, 2])).toBe(0);
    expect(birim([0, 0])).toEqual([0, 0]);
  });
});
