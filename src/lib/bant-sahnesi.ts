import type { StatePatch } from '@root101/cekirdek';
import { CUBUK, KART, kartGenisligi, SAHNE, type KartTuru } from '@/components/sahneler/BantSahnesi.tsx';
import type { Dil } from './dizi.ts';

// Dizi bandının yamaları: kart dizileri, pencereler, olasılık çubukları, seri ve yazılar. Karar kaydı 008, bölüm 3.
// Konunun zaman çizelgesi iki dilde aynıdır; kelimesi dile göre değişen parçalar her dil için ayrı varlık olur ve
// dil alanı taşır. Kimlikler: token-<ad>-<dil>-<sıra>, pencere-<ad>-<dil>-<parça>, olasilik-<ad>-<dil>-<sıra>.

export const BANT = { sol: 24, sag: 536, aralik: 6, satir: KART.boy + KART.altYazi + 20 } as const;

export interface KartOgesi {
  readonly metin: string;
  readonly alt?: string;
  readonly tur?: KartTuru;
}

export interface KartYeri {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

// Kartları soldan sağa dizer; satır dolunca alt satıra geçer. en: satırın en sağ noktası.
export function kartYerleri(ogeler: readonly KartOgesi[], x0: number, y0: number, en: number = BANT.sag, satir: number = BANT.satir): KartYeri[] {
  const yerler: KartYeri[] = [];
  let [x, y] = [x0, y0];
  for (const o of ogeler) {
    const w = kartGenisligi(o.metin);
    if (x > x0 && x + w > en) [x, y] = [x0, y + satir];
    yerler.push({ x, y, w });
    x += w + BANT.aralik;
  }
  return yerler;
}

export const kartKimligi = (ad: string, dil: Dil, i: number) => `token-${ad}-${dil}-${i}`;

export function kartYamasi(ad: string, dil: Dil, ogeler: readonly KartOgesi[], yerler: readonly KartYeri[], opacity = 1): StatePatch {
  return Object.fromEntries(
    ogeler.map((o, i) => [kartKimligi(ad, dil, i), { dil, metin: o.metin, alt: o.alt ?? '', tur: o.tur ?? 'kagit', x: yerler[i]!.x, y: yerler[i]!.y, w: yerler[i]!.w, opacity }]),
  );
}

// Önceki yamadan kalan kartları siler: n'den büyük sıradaki kartlar, en çok kadar.
export function kartlariSil(ad: string, dil: Dil, n: number, enCok: number): StatePatch {
  return Object.fromEntries(Array.from({ length: Math.max(0, enCok - n) }, (_, k) => [kartKimligi(ad, dil, n + k), null]));
}

// Kartların türünü değiştirir; yer aynı kalır.
export function kartTurleri(ad: string, dil: Dil, turler: readonly KartTuru[]): StatePatch {
  return Object.fromEntries(turler.map((t, i) => [kartKimligi(ad, dil, i), { tur: t }]));
}

// i'den j'ye kadarki kartları, j dahil değil, saran pencere. Kartlar satır değiştiriyorsa her satıra bir parça düşer;
// varlık sayısı sabit kalsın diye kullanılmayan parçalar görünmez ve sıfır boyludur.
export const PENCERE_PARCA = 3;
export function pencereYamasi(ad: string, dil: Dil | null, yerler: readonly KartYeri[], i: number, j: number, tur: 'girdi' | 'hedef', pay = 4): StatePatch {
  const satirlar = new Map<number, KartYeri[]>();
  for (const y of yerler.slice(i, j)) satirlar.set(y.y, [...(satirlar.get(y.y) ?? []), y]);
  const parcalar = [...satirlar.values()];
  const ortak: Record<string, string> = dil ? { dil, tur } : { tur };
  return Object.fromEntries(
    Array.from({ length: PENCERE_PARCA }, (_, k) => {
      const id = `pencere-${ad}${dil ? `-${dil}` : ''}-${k}`;
      const p = parcalar[k];
      if (!p) return [id, { ...ortak, x: 0, y: 0, w: 0, h: 0, opacity: 0 }];
      const sol = p[0]!.x - pay;
      const sag = p[p.length - 1]!.x + p[p.length - 1]!.w + pay;
      return [id, { ...ortak, x: sol, y: p[0]!.y - pay, w: sag - sol, h: KART.boy + 2 * pay, opacity: 1 }];
    }),
  );
}

export const pencereyiSil = (ad: string, dil: Dil | null): StatePatch =>
  Object.fromEntries(Array.from({ length: PENCERE_PARCA }, (_, k) => [`pencere-${ad}${dil ? `-${dil}` : ''}-${k}`, null]));

export interface Aday {
  readonly metin: string;
  readonly deger: number;
}

// Olasılık çubukları alt alta; vurgu verilen sıradaki çubuk kırmızı. Değer çubuğun sağında yüzde olarak yazılır.
export function cubukYamasi(ad: string, dil: Dil, adaylar: readonly Aday[], x: number, y: number, uzunluk = 160, aralik = CUBUK.boy + 8, vurgu = -1): StatePatch {
  return Object.fromEntries(adaylar.map((a, i) => [`olasilik-${ad}-${dil}-${i}`, { dil, metin: a.metin, deger: a.deger, x, y: y + i * aralik, uzunluk, vurgu: i === vurgu ? 1 : 0 }]));
}

export function cubuklariSil(ad: string, dil: Dil, enCok: number): StatePatch {
  return Object.fromEntries(Array.from({ length: enCok }, (_, i) => [`olasilik-${ad}-${dil}-${i}`, null]));
}

// Seri: değerler virgülle ayrılmış yazı olarak taşınır. kesim: bu sıradan sonrası test kısmıdır.
export function seriYamasi(ad: string, v: readonly number[], x: number, y: number, w: number, h: number, yMin: number, yMax: number, kesim = -1): StatePatch {
  return { [`seri-${ad}`]: { v: v.join(','), x, y, w, h, yMin, yMax, kesim } };
}

export interface YaziSecenegi {
  readonly hiza?: 'start' | 'middle' | 'end';
  readonly boy?: 'kucuk';
  readonly dil?: Dil;
}

// Yazı: etiket, metindeki etiketler anahtarıdır; dile göre değişen sayılar metnin kendi yer tutucularıyla dolar.
export function yaziYamasi(id: string, x: number, y: number, etiket: string, s: YaziSecenegi = {}): StatePatch {
  return { [`yazi-${id}`]: { x, y, etiket, hiza: s.hiza ?? 'middle', ...(s.boy ? { boy: s.boy } : {}), ...(s.dil ? { dil: s.dil } : {}) } };
}

export const ORTA_X = SAHNE.genislik / 2;
