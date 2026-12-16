import type { StatePatch } from '@root101/cekirdek';
import { adGirintisi, IC_PAY, kutuYuksekligi, ORAN_YUKSEKLIGI, SAHNE, satirlaraBol, type Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import type { Dil } from './prompt.ts';

// Mesaj sahnesinin yamaları: prompt blokları, cevaplar ve oran çubukları. Karar kaydı 010, bölüm 4.
// Konunun zaman çizelgesi iki dilde aynıdır; metni dile göre değişen bloklar ve cevaplar her dil için ayrı varlıktır
// ve dil alanı taşır. Oranların adı iki dilde metinTr ve metinEn alanlarıyla tek varlıktadır.

// Sahnenin iki sütunu ve alttaki oran şeridi. Bloklar ve cevap ust ile alt arasına sığmalıdır.
export const MESAJ = {
  sol: 16,
  solGenislik: 252,
  sag: 284,
  sagGenislik: 260,
  ust: 34,
  alt: SAHNE.yukseklik - ORAN_YUKSEKLIGI - 22,
  aralik: 6,
  oranY: SAHNE.yukseklik - ORAN_YUKSEKLIGI - 10,
} as const;

export interface Blok {
  // Bloğun adı, kutunun üstünde italik yazılır: Sistem, Bağlam, Örnek gibi.
  readonly baslik: string;
  readonly metin: string;
  // Kapalı blok kesik çizgili ve soluk çizilir: bu promptta o blok yoktur.
  readonly acik?: boolean;
  readonly enCok?: number;
  readonly kod?: boolean;
}

export const blokKimligi = (ad: string, dil: Dil, i: number) => `mesaj-${ad}-${dil}-${i}`;

// Blokların yüksekliği sahnedeki çizimle aynı hesaptan çıkar: metin kutunun genişliğine göre satırlara bölünür.
export function blokYuksekligi(b: Blok, w: number): number {
  return kutuYuksekligi(satirlaraBol(b.metin, w - 2 * IC_PAY, b.kod ?? false, b.enCok ?? 2, adGirintisi(b.baslik)).length);
}

// Blokları y0'dan başlayarak alt alta dizer. Toplam yükseklik MESAJ.alt'ı geçerse çakışma testi yakalar.
export function blokYamasi(ad: string, dil: Dil, bloklar: readonly Blok[], x = MESAJ.sol, y0 = MESAJ.ust, w = MESAJ.solGenislik, opacity = 1): StatePatch {
  let y = y0;
  return Object.fromEntries(
    bloklar.map((b, i) => {
      const yer = y;
      y += blokYuksekligi(b, w) + MESAJ.aralik;
      return [
        blokKimligi(ad, dil, i),
        { dil, baslik: b.baslik, metin: b.metin, acik: b.acik === false ? 0 : 1, enCok: b.enCok ?? 2, kod: b.kod ? 1 : 0, x, y: yer, w, opacity },
      ];
    }),
  );
}

// Önceki yamadan kalan blokları siler: n'den büyük sıradaki bloklar, en çok kadar.
export function bloklariSil(ad: string, dil: Dil, n: number, enCok: number): StatePatch {
  return Object.fromEntries(Array.from({ length: Math.max(0, enCok - n) }, (_, k) => [blokKimligi(ad, dil, n + k), null]));
}

export interface CevapSecenegi {
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly enCok?: number;
  readonly kod?: boolean;
  // Cevapta doğru ve yanlış bulunan parçalar; sahnede toprak tonunda ya da rota kırmızısıyla yazılır.
  readonly vurgular?: readonly Vurgu[];
  readonly opacity?: number;
}

export function cevapYamasi(ad: string, dil: Dil, baslik: string, metin: string, s: CevapSecenegi = {}): StatePatch {
  return {
    [`cevap-${ad}-${dil}`]: {
      dil,
      baslik,
      metin,
      x: s.x ?? MESAJ.sag,
      y: s.y ?? MESAJ.ust,
      w: s.w ?? MESAJ.sagGenislik,
      enCok: s.enCok ?? 6,
      kod: s.kod ? 1 : 0,
      vurgular: JSON.stringify((s.vurgular ?? []).map((v) => [v.metin, v.tur])),
      opacity: s.opacity ?? 1,
    },
  };
}

export interface OranOgesi {
  readonly metinTr: string;
  readonly metinEn: string;
  // Oran iki dilde aynıysa deger, farklıysa degerTr ve degerEn.
  readonly deger?: number;
  readonly degerTr?: number;
  readonly degerEn?: number;
}

// Oranlar alttaki şeritte yan yana; vurgu verilen sıradaki çubuk seçili prompt türüdür ve kırmızı çizilir.
export function oranYamasi(ad: string, oranlar: readonly OranOgesi[], vurgu = -1, x0 = MESAJ.sol, y = MESAJ.oranY, en = SAHNE.genislik - 2 * MESAJ.sol): StatePatch {
  const aralik = 16;
  const w = (en - aralik * (oranlar.length - 1)) / Math.max(1, oranlar.length);
  return Object.fromEntries(
    oranlar.map((o, i) => [
      `oran-${ad}-${i}`,
      {
        metinTr: o.metinTr,
        metinEn: o.metinEn,
        degerTr: o.degerTr ?? o.deger ?? 0,
        degerEn: o.degerEn ?? o.deger ?? 0,
        x: x0 + i * (w + aralik),
        y,
        w,
        vurgu: i === vurgu ? 1 : 0,
      },
    ]),
  );
}

export function oranlariSil(ad: string, enCok: number): StatePatch {
  return Object.fromEntries(Array.from({ length: enCok }, (_, i) => [`oran-${ad}-${i}`, null]));
}
