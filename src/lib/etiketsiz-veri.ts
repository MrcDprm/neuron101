import { esitMi, type Alet, type Girdi, type VeriTanimi } from './konu.ts';
import type { Nokta } from './kumeleme.ts';

// 7. ünitenin verileri. Kümeleme uzaklığa dayandığı için bu ünitenin veri tahtalarında iki eksenin bir birimi aynı
// sayıda piksel tutar: eksen aralıklarının oranı, grafik alanının 476 × 250 piksellik oranına eşittir (karar 003).
export const ALAN_ORANI = 250 / 476;
// Solda dendrogram ya da tablo paneli olan veri tahtasında grafik alanı 284 × 250 piksel; oran buna göre.
export const PANEL_ORANI = 250 / 284;
export const esitEksen = (xMin: number, xMax: number, yMin: number, xAdim: number, yAdim: number, oran = ALAN_ORANI): VeriTanimi => ({
  xMin,
  xMax,
  yMin,
  yMax: yMin + (xMax - xMin) * oran,
  xAdim,
  yAdim,
});

// Sahnede sürüklenebilen bir nokta kümesi. on: girdi ve sahne kimliklerinin öneki, örneğin m → mx3, my3, nokta-m3.
// grup: veriyi yazarken düşünülen grup, -1 hiçbir gruba ait olmayan nokta. Algoritmalar bunu görmez; yalnızca
// k'yı seçmek konusundaki yayılım ve DBSCAN konusundaki k-means karşılaştırması kullanır.
export interface NoktaKumesi {
  readonly on: string;
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly grup: readonly number[];
  readonly sinir: { readonly xMin: number; readonly xMax: number; readonly yMin: number; readonly yMax: number };
}

// Kafe: bir kafenin 25 müşterisi. x bir aydaki hafta içi ziyaret sayısı, y hafta sonu ziyaret sayısı. Gruplar:
// 0 ara sıra gelenler, 1 hafta içi gelen çalışanlar, 2 hafta sonlarını kaçırmayanlar; 13. müşteri, dizideki 12 numaralı nokta, ötekilerden uzak.
// Grupların merkezleri birbirine yaklaşık eşit uzaklıkta: biri ötekilere çok yakın olsaydı dirsek k = 2'yi gösterirdi.
export const KAFE: NoktaKumesi = {
  on: 'm',
  x: [2, 13, 8, 3, 14, 9, 3, 14, 9, 4, 15, 10, 19, 4, 15, 10, 5, 16, 11, 5, 16, 11, 6, 17, 12],
  y: [1, 1, 8, 0, 0, 7, 2, 2, 9, 1, 1, 8, 6, 3, 3, 10, 0, 0, 7, 2, 2, 9, 1, 1, 8],
  grup: [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, -1, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2],
  sinir: { xMin: 0, xMax: 20, yMin: 0, yMax: 10 },
};
export const EKSEN_KAFE = esitEksen(-0.5, 21, -0.5, 2, 2);

// Kafe, 10 müşteri: hiyerarşik kümeleme için kafe verisinden seçilen 10 müşteri, soldan sağa A ile J arası harflenir.
// Üç gruptan üçer müşteri ve tek başına duran müşteri. Dendrogramın yaprakları okunur kalsın diye 10 müşteri; iki
// müşteri birbirine 2 ziyaretten yakın değil, harfleri noktaların yanına sığar. Kafe verisi bir ızgaranın üstünde
// durduğu için bazı uzaklıklar eşittir; ilk birleşme tek, sonrakilerde eşit uzaklıklar var.
const ON_MUSTERI = [0, 13, 22, 2, 18, 21, 1, 14, 17, 12];
export const KAFE_ON: NoktaKumesi = {
  on: 'h',
  x: ON_MUSTERI.map((i) => KAFE.x[i]!),
  y: ON_MUSTERI.map((i) => KAFE.y[i]!),
  grup: ON_MUSTERI.map((i) => KAFE.grup[i]!),
  sinir: KAFE.sinir,
};
export const HARFLER = 'ABCDEFGHIJ';
// Solda dendrogram paneli olduğu için eksenler panelin oranına göre: dikey eksen verinin üstünde boş kalır.
export const EKSEN_KAFE_ON: VeriTanimi = { ...esitEksen(-0.5, 20.5, -0.5, 2, 2, PANEL_ORANI), dendrogram: true };

// Dondurma: 3. ünitenin sıcaklık ve satış verisi, PCA için. Solda ham değerlerin tablosu, sağda standart değerler.
// Sekiz değerin standart değeri en çok √7 ≈ 2,65 olabilir; dikey eksen −2,7 ile 2,7 arası, yatay eksen panelin
// oranına göre. Merkez, iki özelliğin ortalaması, grafiğin ortasında durur.
export const EKSEN_DONDURMA: VeriTanimi = { ...esitEksen(-2.7 / PANEL_ORANI, 2.7 / PANEL_ORANI, -2.7, 1, 1, PANEL_ORANI), tablo: true };

// Park: bir parkta kaydedilen konumlar, metre. İlk 15 nokta bir yürüyüş yolunun kıvrımı boyunca, sonraki 15 nokta
// öteki yolun; iki yol birbirine sokulur. Son üç nokta yolların dışında.
export const PARK: NoktaKumesi = {
  on: 'p',
  x: [113, 110, 109, 102, 97, 90, 80, 73, 62, 56, 47, 40, 37, 33, 31, 81, 83, 87, 90, 97, 106, 112, 123, 130, 140, 147, 152, 159, 160, 163, 18, 186, 176],
  y: [47, 58, 66, 72, 80, 83, 87, 89, 88, 84, 78, 74, 64, 58, 48, 60, 52, 42, 36, 28, 24, 22, 21, 21, 23, 30, 34, 44, 52, 59, 98, 18, 96],
  grup: [...Array<number>(15).fill(0), ...Array<number>(15).fill(1), -1, -1, -1],
  sinir: { xMin: 5, xMax: 195, yMin: 5, yMax: 100 },
};
export const EKSEN_PARK = esitEksen(0, 200, 0, 20, 20);

export const xId = (k: NoktaKumesi, i: number) => `${k.on}x${i}`;
export const yId = (k: NoktaKumesi, i: number) => `${k.on}y${i}`;
export const noktaId = (k: NoktaKumesi, i: number) => `nokta-${k.on}${i}`;

// Noktaların gizli girdileri: panelde görünmez, sahnede sürüklenerek değişir.
export const noktaGirdileri = (k: NoktaKumesi): Girdi[] => [
  ...k.x.map((v, i) => ({ id: xId(k, i), min: k.sinir.xMin, max: k.sinir.xMax, adim: 1, varsayilan: v, gizli: true })),
  ...k.y.map((v, i) => ({ id: yId(k, i), min: k.sinir.yMin, max: k.sinir.yMax, adim: 1, varsayilan: v, gizli: true })),
];

export const noktalarOf = (k: NoktaKumesi, g: Readonly<Record<string, number>>): Nokta[] =>
  k.x.map((v, i) => [g[xId(k, i)] ?? v, g[yId(k, i)] ?? k.y[i] ?? 0] as const);

// Grupların yayılımı: her nokta kendi grubunun ortalamasına göre s katı uzağa taşınır. s = 1 veri olduğu gibi,
// s < 1 gruplar sıkılaşır, s > 1 gruplar dağılıp birbirine karışır. Hiçbir gruba ait olmayan nokta yerinde kalır.
export function yayilmis(k: NoktaKumesi, s: number): Nokta[] {
  const ortalama = (g: number, eksen: readonly number[]) => {
    const uye = eksen.filter((_, i) => k.grup[i] === g);
    return uye.reduce((t, v) => t + v, 0) / uye.length;
  };
  return k.x.map((x, i) => {
    const g = k.grup[i]!;
    const y = k.y[i]!;
    if (g < 0) return [x, y] as const;
    const [mx, my] = [ortalama(g, k.x), ortalama(g, k.y)];
    return [mx + s * (x - mx), my + s * (y - my)] as const;
  });
}

// Noktaların tutamaçları. Tutamaç, nokta o karede girdinin gösterdiği yerdeyse görünür; örneğin yayılımla
// kaydırılmış bir nokta tutulmaz.
export function noktaAletleri(k: NoktaKumesi): Alet[] {
  return k.x.map((_, i) => ({
    id: noktaId(k, i),
    girdiler: [xId(k, i), yId(k, i)],
    yon: 'xy' as const,
    yer: (g, frame) => {
      const e = frame[noktaId(k, i)];
      const [x, y] = noktalarOf(k, g)[i] ?? [0, 0];
      if (typeof e?.['x'] !== 'number' || typeof e['y'] !== 'number' || !esitMi(e['x'], x) || !esitMi(e['y'], y)) return null;
      return { x, y };
    },
    tasi: (n) => ({ [xId(k, i)]: n.x, [yId(k, i)]: n.y }),
  }));
}
