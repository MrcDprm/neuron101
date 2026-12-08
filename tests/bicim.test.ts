import { describe, expect, it } from 'vitest';
import { doldur, kisaSayi } from '@/lib/bicim';

// Dar yerlerin kısa yazımı: ağ düğümünün dairesi, grafik çubuğunun üstü ve metinlerdeki {ad:e}.
describe('kisaSayi', () => {
  it('10’a kadar iki ondalık, 100’e kadar bir ondalık, 100 000’e kadar ondalıksız', () => {
    expect(kisaSayi(0.5)).toBe('0,50');
    expect(kisaSayi(0.034)).toBe('0,03');
    expect(kisaSayi(-3.456)).toBe('−3,46');
    expect(kisaSayi(12.34)).toBe('12,3');
    expect(kisaSayi(12.34, 'en')).toBe('12.3');
    expect(kisaSayi(12)).toBe('12');
    expect(kisaSayi(2048)).toBe('2048');
  });

  it('yuvarlanınca bir üst aralığa geçen sayı orada yazılır', () => {
    expect(kisaSayi(9.999)).toBe('10');
    expect(kisaSayi(99.96)).toBe('100');
  });

  it('0,01’den küçük ve 100 000’den büyük sayılar üslü, eksiler uzun çizgiyle', () => {
    expect(kisaSayi(0.004)).toBe('4e−3');
    expect(kisaSayi(6.1e-5)).toBe('6e−5');
    expect(kisaSayi(6.1e-5, 'tr', 2)).toBe('6,1e−5');
    expect(kisaSayi(6.1e-5, 'en', 2)).toBe('6.1e−5');
    expect(kisaSayi(-0.00072, 'tr', 2)).toBe('−7,2e−4');
    expect(kisaSayi(123456, 'tr', 2)).toBe('1,2e5');
  });

  it('sıfır ve sonsuz sayi ile aynı yazılır', () => {
    expect(kisaSayi(0)).toBe('0');
    expect(kisaSayi(Number.POSITIVE_INFINITY)).toBe('∞');
  });

  it('metinde {ad:e} iki anlamlı basamaklı kısa yazımdır', () => {
    expect(doldur('oran {r:e}', { r: 3.3e-8 })).toBe('oran 3,3e−8');
    expect(doldur('oran {r:e}', { r: 0.273 }, 'en')).toBe('oran 0.27');
  });

  it('metinde {ad:b} binlik ayraçlı tam sayıdır', () => {
    expect(doldur('{n:b} parametre', { n: 138357544 })).toBe('138.357.544 parametre');
    expect(doldur('{n:b} parameters', { n: 138357544 }, 'en')).toBe('138,357,544 parameters');
    expect(doldur('{n:b}', { n: 80 })).toBe('80');
  });
});
