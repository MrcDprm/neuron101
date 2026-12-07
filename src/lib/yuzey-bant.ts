import { contours } from 'd3-contour';
import { CUKUR_ESIKLERI, ESIKLER, hx, hy, type HaritaAdi, type YuzeyCizimi, type YuzeyVerisi } from '@/components/sahneler/YuzeySahnesi.tsx';
import { VADI, vadiKaybi } from './vadi.ts';
import { ALAN, tepeNoktasi, yukseklik } from './yuzey.ts';

// Bu dosya yalnızca sayfa derlenirken çalışır: d3-contour tarayıcıya giden pakete girmez.

// Bant hesabının ızgarası: her eksende bu kadar örnek, aralık 10 / 60 birim.
export const BANT_IZGARASI = 61;

// d3-contour değer dizisini satır satır bekler: önce x artar, sonra y. i sıradaki değerin merkezi ızgarada
// i + 0,5'tedir, bu yüzden ızgara koordinatı g, değer sırası g − 0,5'e karşılık gelir.
const adim = (ALAN.max - ALAN.min) / (BANT_IZGARASI - 1);
const izgaradanX = (g: number) => ALAN.min + (g - 0.5) * adim;
const izgaradanY = (g: number) => ALAN.min + (g - 0.5) * adim;

function halkaYolu(halka: readonly (readonly number[])[]): string {
  return (
    halka
      .map(([gx = 0, gy = 0], i) => `${i ? 'L' : 'M'}${hx(izgaradanX(gx)).toFixed(1)} ${hy(izgaradanY(gy)).toFixed(1)}`)
      .join('') + 'Z'
  );
}

// Bir fonksiyonun eş değer bantları: her eşik için değerin eşiğin üstünde kaldığı bölgenin SVG yolu. Yollar sırayla,
// alttan üste boyanır; her bant bir öncekinin içinde kalır. Delikler, yani bölgenin içindeki çukurlar, evenodd
// dolgusuyla boş kalır.
function esDegerBantlari(f: (x: number, y: number) => number, esikler: readonly number[]): string[] {
  const degerler: number[] = [];
  for (let j = 0; j < BANT_IZGARASI; j++) {
    for (let i = 0; i < BANT_IZGARASI; i++) degerler.push(f(ALAN.min + i * adim, ALAN.min + j * adim));
  }
  return contours()
    .size([BANT_IZGARASI, BANT_IZGARASI])
    .thresholds([...esikler])(degerler)
    .map((c) => c.coordinates.flatMap((cokgen) => cokgen.map(halkaYolu)).join(''));
}

// Tepe kipinde bantlar yüksekliğin eşiği aştığı bölgelerdir. Çukur kipinde kaybın eşiğin altında kaldığı bölgeler:
// kaybın eksisi eksi eşiğin üstündedir, böylece aynı bant hesabı dibe doğru iç içe geçen bantlar verir.
export function bantlar(ad: HaritaAdi): string[] {
  if (ad === 'vadi') return esDegerBantlari((x, y) => -vadiKaybi(x, y), CUKUR_ESIKLERI.map((e) => -e));
  return esDegerBantlari((x, y) => yukseklik(ad, x, y), ESIKLER);
}

export function yuzeyCizimi(ad: HaritaAdi): YuzeyCizimi {
  if (ad === 'vadi') return { kip: 'cukur', bantlar: bantlar(ad), isaret: VADI.dip };
  return { kip: 'tepe', bantlar: bantlar(ad), isaret: tepeNoktasi(ad) };
}

export function yuzeyVerisi(adlar: readonly HaritaAdi[]): YuzeyVerisi {
  return Object.fromEntries(adlar.map((ad) => [ad, yuzeyCizimi(ad)]));
}
