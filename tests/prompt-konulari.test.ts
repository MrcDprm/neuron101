import { describe, expect, it } from 'vitest';
import { cevapMetni, oranlariHesapla, tarihAraligi, veriOku, type Cevap } from '@/lib/prompt-konusu';
import adimAdim from '../icerik/14-prompt/adim-adim/konu';

// Sitenin dosyalarındaki oranlar scripts/prompt_ozetle.py'de Python puanlamasıyla hesaplanır. Sayfa aynı oranları
// kendi puanlamasıyla cevaplardan yeniden hesaplayabilmeli: iki hesap ayrılırsa ya puanlamalardan biri ya da özet
// betiği değişmiştir. Karar kaydı 010, bölüm 5.
const DOSYALAR = import.meta.glob<{ default: unknown }>('/src/lib/prompt-*.json', { eager: true });

describe.each(Object.entries(DOSYALAR))('%s', (_, modul) => {
  const v = veriOku(modul.default);

  it('oranlar cevaplardan yeniden hesaplanınca aynı çıkıyor', () => {
    const hesap = oranlariHesapla(v);
    expect(Object.keys(hesap).sort()).toEqual(Object.keys(v.oranlar).sort());
    for (const [anahtar, oran] of Object.entries(v.oranlar)) {
      for (const [ad, deger] of Object.entries(oran)) {
        const h = hesap[anahtar]?.[ad];
        if (deger === null) expect(h ?? null, `${anahtar} ${ad}`).toBeNull();
        else expect(h, `${anahtar} ${ad}`).toBeCloseTo(deger, 12);
      }
      expect(Object.keys(hesap[anahtar] ?? {}).sort(), anahtar).toEqual(Object.keys(oran).sort());
    }
  });

  it('her bloğun metni tabloda var', () => {
    for (const tur of Object.values(v.bloklar))
      for (const dil of Object.values(tur)) for (const bloklar of Object.values(dil)) for (const [, i] of bloklar) expect(v.metinler[i]).toBeTypeOf('string');
  });
});

describe('kayıt notu', () => {
  it('tarih aralığını iki dilde okunur yazar', () => {
    expect(tarihAraligi('2026-12-15', '2026-12-27', 'tr')).toBe('15-27 Aralık 2026');
    expect(tarihAraligi('2026-12-15', '2026-12-15', 'en')).toBe('15 December 2026');
    expect(tarihAraligi('2026-12-30', '2027-01-02', 'tr')).toBe('30 Aralık 2026 - 2 Ocak 2027');
    expect(tarihAraligi('2026-11-30', '2026-12-02', 'en')).toBe('30 November - 2 December 2026');
  });
});

// Akıl yürüten model çıkış sınırını cevaba geçmeden doldurursa kayıttaki cevap boştur. Sahne boş balon değil,
// nedenini gösterir; puanlama ham cevabı okumaya devam eder.
describe('cevap metni', () => {
  const kayit = (c: string, b: string, k: number | null): Cevap => ({ c, g: 138, k, b });
  it('kaydı olmayan, dolu, boş ve sınıra takılan cevabı ayırır', () => {
    expect(cevapMetni(null, 'tr')).toBe('Bu isteğin kaydı henüz yok.');
    expect(cevapMetni(kayit('128', 'stop', 300), 'en')).toBe('128');
    expect(cevapMetni(kayit('', 'stop', 0), 'tr')).toBe('Model boş bir cevap döndürdü.');
    expect(cevapMetni(kayit('  ', 'stop', 2), 'en')).toBe('The model returned an empty answer.');
    expect(cevapMetni(kayit('', 'length', 6000), 'tr')).toBe('Model cevaba geçmeden 6.000 tokenlık çıkış sınırını doldurdu; tokenların hepsi akıl yürütmeye gitti.');
    expect(cevapMetni(kayit('', 'length', 6000), 'en')).toBe('The model filled its output limit of 6,000 tokens before it started the answer; all of them went to reasoning.');
    expect(cevapMetni(kayit('', 'length', null), 'tr')).toBe('Model cevaba geçmeden çıkış sınırını doldurdu; tokenların hepsi akıl yürütmeye gitti.');
  });

  it('kayıtlardaki hiçbir cevap sahnede boş görünmez', () => {
    for (const modul of Object.values(DOSYALAR)) {
      const v = veriOku(modul.default);
      for (const turler of Object.values(v.cevaplar))
        for (const diller of Object.values(turler))
          for (const [dil, ogeler] of Object.entries(diller))
            for (const tekrarlar of Object.values(ogeler)) for (const c of tekrarlar) if (c) expect(cevapMetni(c, dil as 'tr' | 'en').trim()).not.toBe('');
    }
  });

  it('adım adım konusunda sınıra takılan küçük modelin balonu nedeni söyler', () => {
    // Çok akıl yürütme türü, 18. problem: küçük model İngilizce kayıtta 6000 tokenın hepsini akıl yürütmeye harcadı.
    const sahne = JSON.stringify(adimAdim.uret({ tur: 2, oge: 17 }).timeline);
    expect(sahne).toContain('The model filled its output limit of 6,000 tokens');
  });
});
