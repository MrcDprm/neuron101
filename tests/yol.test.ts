import { describe, expect, it } from 'vitest';
import { konuAdi, konuAdresi, konuBul, TOPLAM_KONU, UNITELER, YOL } from '@/lib/yol';

const PLAN = [11, 10, 11, 10, 12, 11, 6, 9, 14, 10, 8, 11, 7, 12, 11];

describe('yol', () => {
  it('planla aynı: 15 ünite, ünite başına plandaki konu sayısı, 153 konu', () => {
    expect(UNITELER.map((u) => u.konular.length)).toEqual(PLAN);
    expect(TOPLAM_KONU).toBe(153);
  });

  it('üniteler 1den başlayıp sırayla numaralı', () => {
    expect(UNITELER.map((u) => u.no)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it('adresler tekil ve küçük harfli tireli', () => {
    expect(new Set(YOL).size).toBe(YOL.length);
    for (const yol of YOL) expect(yol).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('levha numarası konunun yoldaki sırasıdır', () => {
    expect(konuBul('matematik/vektor')?.levha).toBe(1);
    expect(konuBul('ornekten-ogrenmek/gradyan-inisi')).toMatchObject({ levha: 27, sira: 6 });
    expect(konuBul('uretici-modeller/gan-sorunlari')?.levha).toBe(130);
    expect(konuBul('yok/boyle-konu')).toBeNull();
  });

  it('İngilizce adresler tekil, küçük harfli ve her konunun İngilizce adı var', () => {
    const adresler = YOL.map((y) => konuAdresi(y, 'en'));
    expect(new Set(adresler).size).toBe(YOL.length);
    for (const a of adresler) expect(a).toMatch(/^\/en\/[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const u of UNITELER) for (const k of u.konular) expect(k.adEn.trim()).not.toBe('');
  });

  it('adres ve ad iki dilde doğru', () => {
    expect(konuAdresi('ornekten-ogrenmek/gradyan-inisi', 'tr')).toBe('/ornekten-ogrenmek/gradyan-inisi');
    expect(konuAdresi('ornekten-ogrenmek/gradyan-inisi', 'en')).toBe('/en/learning/gradient-descent');
    expect(konuAdi('ornekten-ogrenmek/gradyan-inisi', 'en')).toBe('Gradient descent');
    expect(konuAdresi('yok/konu', 'en')).toBeNull();
  });
});
