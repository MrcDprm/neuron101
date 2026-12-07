import { describe, expect, it } from 'vitest';
import { bmpAdresi } from '@/lib/bmp';
import { griTonu } from '@/lib/goruntu-sahnesi';

const baytlar = (adres: string) => [...Buffer.from(adres.replace('data:image/bmp;base64,', ''), 'base64')];
const u32 = (b: number[], i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24);

describe('BMP kodlayıcı', () => {
  it('başlık, satır dolgusu ve aşağıdan yukarı satır sırası', () => {
    // 3 × 2 görüntü: satır 9 bayt, 12'ye tamamlanır.
    const rgb = [255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30, 40, 50, 60, 70, 80, 90];
    const b = baytlar(bmpAdresi(3, 2, rgb));
    expect(String.fromCharCode(b[0]!, b[1]!)).toBe('BM');
    expect(b.length).toBe(54 + 12 * 2);
    expect(u32(b, 2)).toBe(b.length);
    expect(u32(b, 10)).toBe(54);
    expect([u32(b, 18), u32(b, 22)]).toEqual([3, 2]);
    expect(b[28]).toBe(24);
    // İlk yazılan satır görüntünün alt satırıdır; renk sırası mavi, yeşil, kırmızı.
    expect(b.slice(54, 63)).toEqual([30, 20, 10, 60, 50, 40, 90, 80, 70]);
    expect(b.slice(63, 66)).toEqual([0, 0, 0]);
    expect(b.slice(66, 75)).toEqual([0, 0, 255, 0, 255, 0, 255, 0, 0]);
  });

  it('taşan değeri kırpar, boyutu tutmayan diziyi reddeder', () => {
    const b = baytlar(bmpAdresi(1, 1, [300, -4, 127.6]));
    expect(b.slice(54, 57)).toEqual([128, 0, 255]);
    expect(() => bmpAdresi(2, 2, [0, 0, 0])).toThrow();
  });

  it('gri ton mürekkepten kağıda gider', () => {
    expect(griTonu(0)).toEqual([0x22, 0x30, 0x2b]);
    expect(griTonu(255)).toEqual([0xf4, 0xf6, 0xf1]);
    expect(griTonu(-5)).toEqual(griTonu(0));
  });
});
