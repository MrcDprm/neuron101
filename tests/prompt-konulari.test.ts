import { describe, expect, it } from 'vitest';
import { oranlariHesapla, tarihAraligi, veriOku } from '@/lib/prompt-konusu';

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
