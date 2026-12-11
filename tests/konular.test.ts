import { resolveStates, translationDiff } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { doldur, koduDoldur } from '@/lib/bicim';
import { YAZILMIS } from '@/lib/katalog';
import { adimAnahtari, girdiHatasi, varsayilanGirdi, yamaBirlestir, type Konu } from '@/lib/konu';
import { konuMetniSemasi } from '@/lib/metin-semasi';
import { konuBul, YOL } from '@/lib/yol';

// Mobilde kod paneli yatay kaydırma yapmasın diye sitede gösterilen kod satırı bu sınırı geçemez.
// Martian Mono geniş bir yazı tipi: 375 piksel telefonda 38 karakter sığıyor, önizlemede ölçüldü.
const KOD_SATIRI = 38;

// Türkçede de İngilizcedeki gibi kullanılan adlar ve kısaltmalar: iki dilde aynı karşılık olabilirler.
const ORTAK_AD = ['BFS', 'DFS', 'A*', 'Naive Bayes'];

// Adın arandığı parça: karşılığın ilk anlamlı kelimesinin ilk beş harfi. Böylece Türkçe ekler, örneğin
// Vektör ve Vektörün, aynı sayılır; the, ve gibi kısa bağlaçlar ve L1 gibi kısaltmalar atlanır.
const BAGLAC = new Set(['the', 'and', 'of', 'a', 'an', 've', 'ile', 'bir', 'to', 'by']);
const kucuk = (s: string, dil: 'tr' | 'en') => s.toLocaleLowerCase(dil === 'tr' ? 'tr-TR' : 'en-US');
function adAnahtari(ad: string, dil: 'tr' | 'en'): string {
  for (const k of ad.split(/\s+/)) {
    const w = kucuk(k.replace(/[:,]+$/, ''), dil);
    if (w.length >= 3 && !BAGLAC.has(w)) return w.slice(0, 5);
  }
  return kucuk(ad, dil).slice(0, 5);
}

function metniOku(klasor: string, dil: string) {
  const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
  const on = /^---\r?\n([\s\S]*?)\r?\n---/.exec(ham);
  if (!on?.[1]) throw new Error(`${klasor}/${dil}.mdx: ön bilgi yok`);
  return konuMetniSemasi.parse(parse(on[1]));
}

// Girdilerin uç değerleri: varsayılan, her girdinin tek başına en küçüğü ve en büyüğü, hepsinin birden en küçüğü ve en büyüğü.
function ucGirdiler(konu: Konu): Record<string, number>[] {
  const v = varsayilanGirdi(konu);
  const hepsi = (k: 'min' | 'max') => Object.fromEntries(konu.girdiler.map((g) => [g.id, g[k]]));
  return [v, hepsi('min'), hepsi('max'), ...konu.girdiler.flatMap((g) => [{ ...v, [g.id]: g.min }, { ...v, [g.id]: g.max }])];
}

describe.each(YAZILMIS.map((y) => [y.yol, y] as const))('%s', (_, { klasor, yol, konu }) => {
  const metin = metniOku(klasor, 'tr');

  it('İngilizce metin Türkçeyle aynı yapıda ve eksiksiz', () => {
    expect(translationDiff(metin, metniOku(klasor, 'en'))).toEqual([]);
  });

  // Karşılık sayfa başlığı, sahne başlığı ve sayfa yolunda görünür. 10. ünitede İngilizce dosyalara Türkçe
  // karşılık kopyalanmıştı ve İngilizce sayfalar Türkçe başlıkla canlıya çıktı. İki dilde aynı olabilen
  // karşılık yalnızca bir ad ya da kısaltmadır: ya İngilizce terimin kendisi ya da aşağıdaki listede.
  it('İngilizce karşılık Türkçeden kopyalanmamış', () => {
    const en = metniOku(klasor, 'en');
    if (en.karsilik === metin.karsilik && en.karsilik !== en.terim) expect(ORTAK_AD).toContain(en.karsilik);
  });

  // Türkçe metinde yüzde işareti yerine yüzde yazılır. Yer tutucuya ek getirilmez: değer değişince ek yanlış
  // okunur, örneğin {a0}'dan değer 2 olunca 2'dan olur.
  it('Türkçe metinde yüzde işareti ve yer tutucudan sonra ek yok', () => {
    const ham = readFileSync(new URL(`../icerik/${klasor}/tr.mdx`, import.meta.url), 'utf8');
    const on = /^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? '';
    expect(on.match(/.{0,30}%.{0,10}/g) ?? []).toEqual([]);
    expect(on.match(/\{[A-Za-z0-9_]+(?::[a-z0-9]+)?\}['’]\p{L}+/gu) ?? []).toEqual([]);
  });

  // Arama sonucundaki açıklama, kısa açıklama varsa o, yoksa tanım, konunun adını ilk cümlesinde taşır. Adı arayan
  // biri sonuçta kelimeyi görür. 119 sayfada tanım adı hiç anmıyordu, örneğin Dot product tanımı The components of
  // two vectors diye başlıyordu.
  it.each(['tr', 'en'] as const)('%s açıklamanın ilk cümlesinde konunun adı geçiyor', (dil) => {
    const m = dil === 'tr' ? metin : metniOku(klasor, 'en');
    const ilk = (m.aciklama ?? m.tanim).split(/(?<=[.!?])\s+/)[0] ?? '';
    expect(kucuk(ilk, dil)).toContain(adAnahtari(m.karsilik, dil));
  });

  it('yolda kayıtlı, ünite sırası tutuyor; ön koşul ve ilgili konular yolda var', () => {
    expect(konuBul(yol)?.sira).toBe(konu.sira);
    for (const b of [...konu.onKosul, ...konu.ilgili]) expect(YOL).toContain(b);
  });

  it('varsayılan girdiler sınırların içinde', () => {
    expect(girdiHatasi(konu, varsayilanGirdi(konu))).toBeNull();
    // Gizli girdiler, örneğin labirent hücreleri, panelde görünmez; metinleri yoktur.
    for (const g of konu.girdiler) if (!g.gizli) expect(metin.girdiler[g.id], `girdi metni yok: ${g.id}`).toBeDefined();
    const v = konu.uret(varsayilanGirdi(konu)).timeline.steps.length;
    expect(v).toBeGreaterThanOrEqual(6);
    expect(v).toBeLessThanOrEqual(12);
  });

  it('uç girdilerde de her adımın metni var, yerleri doluyor ve sayılar sonlu', () => {
    for (const girdi of ucGirdiler(konu)) {
      const { timeline, uyari } = konu.uret(girdi);
      // Konu varsayılan girdide 6 ile 12 adımdır. Kullanıcının kurduğu uç durumda, örneğin başlangıcı duvarla
      // kapalı bir labirentte, anlatılacak daha az şey olabilir; yine de başlangıç, sonuç ve özet vardır.
      expect(timeline.steps.length).toBeGreaterThanOrEqual(3);
      expect(timeline.steps.length).toBeLessThanOrEqual(12);
      if (uyari) expect(metin.uyarilar[uyari], `uyarı metni yok: ${uyari}`).toBeDefined();
      const durumlar = resolveStates(timeline);
      // Uyarı metni de o adımın sayılarıyla dolar; yer tutucu ekranda olduğu gibi kalmamalı.
      if (uyari) {
        timeline.steps.forEach((_, i) => {
          const d = { ...durumlar[i]?.['deger'], ...durumlar[i]?.['hesap'] };
          expect(doldur(metin.uyarilar[uyari] ?? '', d, 'tr'), `doldurulmamış uyarı: ${uyari}`).not.toMatch(/\{\w+(:[\deb])?\}/);
        });
      }
      timeline.steps.forEach((adim, i) => {
        const yazi = metin.adimlar[adimAnahtari(adim.id)];
        expect(yazi, `adım metni yok: ${adim.id}`).toBeDefined();
        const d = { ...durumlar[i]?.['deger'], ...durumlar[i]?.['hesap'] };
        for (const v of Object.values(d)) if (typeof v === 'number') expect(Number.isNaN(v)).toBe(false);
        for (const s of [yazi?.baslik ?? '', yazi?.metin ?? '', ...metin.hesap]) {
          expect(doldur(s, d, 'tr'), `doldurulmamış yer: ${s}`).not.toMatch(/\{\w+(:[\deb])?\}/);
        }
      });
    }
  });

  // Metin { ...deger, ...hesap } ile doldurulur: aynı adlı bir hesap alanı adımın değerini sessizce ezer.
  // Momentum konusunda ilk adımın kaybı bu yüzden 30 adımın son kaybı olarak görünmüştü. Hesapta yazıya
  // çevrilmiş bir değer, örneğin minimaxta '?' ya da tavlamada '–', sayıyı bilerek ezer; denetim yalnızca
  // bir sayının başka bir sayıyla ezilmesine bakar.
  it('adımın sayısı aynı adlı hesap sayısınca ezilmez', () => {
    for (const girdi of ucGirdiler(konu)) {
      const { timeline } = konu.uret(girdi);
      resolveStates(timeline).forEach((durum, i) => {
        const deger = (durum['deger'] ?? {}) as Record<string, unknown>;
        const hesap = (durum['hesap'] ?? {}) as Record<string, unknown>;
        for (const [ad, v] of Object.entries(deger)) {
          const h = hesap[ad];
          if (typeof v === 'number' && typeof h === 'number') expect(h, `${timeline.steps[i]?.id ?? i}: ${ad}`).toBe(v);
        }
      });
    }
  });

  it(`kod satırları ${KOD_SATIRI} karakteri geçmez, işaretli satırlar var`, () => {
    for (const sekme of [konu.kod.sifirdan, konu.kod.kutuphane]) {
      for (const girdi of ucGirdiler(konu)) {
        // Kod satırındaki yer tutucu yalnızca girdilerden dolar. Adımın değeri ya da hesabı olan bir ad sayfada
        // {ad} diye kalır; Python'un {S} kümesi gibi başka süslü parantezler bu adlarla karışmaz.
        const { initial } = konu.uret(girdi).timeline;
        const adlar = new Set([...Object.keys(initial['deger'] ?? {}), ...Object.keys(initial['hesap'] ?? {})]);
        for (const s of sekme.satirlar) {
          const dolu = koduDoldur(s, girdi);
          expect(dolu.length, s).toBeLessThanOrEqual(KOD_SATIRI);
          for (const [, ad] of dolu.matchAll(/\{(\w+)(?::t)?\}/g)) expect(adlar.has(ad!), `doldurulmamış yer tutucu: ${s}`).toBe(false);
        }
      }
      for (const satirlar of Object.values(sekme.isaret)) {
        for (const n of satirlar) expect(sekme.satirlar[n - 1], `satır yok: ${n}`).toBeTruthy();
      }
    }
  });
});

describe('yamaBirlestir', () => {
  it('aynı varlığın alanlarını birleştirir, sonraki parça aynı alanın üstüne yazar', () => {
    expect(yamaBirlestir({ a: { x: 1, y: 2 } }, { a: { y: 3 } }, { b: null })).toEqual({ a: { x: 1, y: 3 }, b: null });
  });

  it('yazılan varlığı sonraki parça silebilir', () => {
    expect(yamaBirlestir({ a: { x: 1 } }, { a: null })).toEqual({ a: null });
  });

  it('silinen varlığı aynı adımda yeniden yazmak hata verir', () => {
    expect(() => yamaBirlestir({ a: null }, { a: { x: 1 } })).toThrow('a aynı adımda hem siliniyor hem yazılıyor');
  });
});
