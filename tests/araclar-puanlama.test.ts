import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as A from '@/lib/araclar';

// Sitenin arama ve puanlaması ile özet betiğininki aynı kurallardır; karar kaydı 011, bölüm 7. scripts/araclar_puanla.py
// uç durumları, görev setlerini ve kayıtları Python eşinden geçirip tests/veri/araclar-referans.json'a yazar; burada
// her durum TypeScript eşinden geçer ve aynı sonuç beklenir. Puanlar küçük yuvarlama farkı için yakınlıkla karşılaştırılır.
const kok = fileURLToPath(new URL('..', import.meta.url));
interface Durum {
  fonksiyon: string;
  girdi: unknown[];
  sonuc: unknown;
}
const REFERANS = JSON.parse(readFileSync(`${kok}tests/veri/araclar-referans.json`, 'utf-8')) as Durum[];

const FONKSIYONLAR: Record<string, (...g: never[]) => unknown> = {
  kelimeler: A.kelimeler,
  bm25Sirala: A.bm25Sirala,
  kosinus: A.kosinus,
  kelimeHataOrani: A.kelimeHataOrani,
  gruplarUyar: A.gruplarUyar,
  maskeleKod: A.maskeleKod,
  gizlilikPuani: A.gizlilikPuani,
  alintiDenetimi: A.alintiDenetimi,
  argumanEsit: A.argumanEsit,
};

// Sayılar on iki basamağa yuvarlanır: iki dilin kayan nokta toplamları aynı sırada yapılır ama bu bir güvencedir.
const yuvarla = (x: unknown): unknown =>
  typeof x === 'number' ? Math.round(x * 1e12) / 1e12 : Array.isArray(x) ? x.map(yuvarla) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, yuvarla(v)])) : x;

describe('araçlar ünitesinin puanlaması, Python eşiyle', () => {
  it('referansta her fonksiyon var', () => {
    expect([...new Set(REFERANS.map((d) => d.fonksiyon))].sort()).toEqual(Object.keys(FONKSIYONLAR).sort());
  });

  it('her durumda aynı sonuç', () => {
    const farklar = REFERANS.flatMap((d, i) => {
      const ts = yuvarla(JSON.parse(JSON.stringify(FONKSIYONLAR[d.fonksiyon]!(...(d.girdi as never[])) ?? null)));
      try {
        expect(ts).toEqual(yuvarla(d.sonuc));
        return [];
      } catch {
        return [`${i} ${d.fonksiyon}(${JSON.stringify(d.girdi).slice(0, 120)}): TS ${JSON.stringify(ts).slice(0, 200)}, Python ${JSON.stringify(d.sonuc).slice(0, 200)}`];
      }
    });
    expect(farklar).toEqual([]);
  });
});

describe('araçlar ünitesinin puanlama kuralları', () => {
  it('kodla maskeleme dile göre farklı hata yapar', () => {
    const metin = 'Order 2026-48213, phone 0532 123 45 67';
    expect(A.maskeleKod(metin, 'tr')).toBe('Order 2026-48213, phone [TELEFON]');
    expect(A.maskeleKod(metin, 'en')).toBe('Order [PHONE], phone [PHONE]');
  });

  it('alıntı kaynaktan bir kelime farklıysa gerçek sayılmaz', () => {
    const kaynak = 'Silinen dosyalar 30 gün saklanır.';
    expect(A.alintiDenetimi('Evet.\nAlıntı: Silinen dosyalar 30 gün saklanır.', kaynak)).toEqual({ var: true, gercek: true });
    expect(A.alintiDenetimi('Evet.\nAlıntı: Silinen dosyalar 31 gün saklanır.', kaynak)).toEqual({ var: true, gercek: false });
  });
});
