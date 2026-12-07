import type { StatePatch } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { bmpAdresi } from './bmp.ts';
import { bolge, N, type Resim } from './goruntu.ts';

// Görüntü işleme konularının ortak yerleşimi: yan yana iki görüntü, her biri 224 piksel, 64 × 64 görüntünün
// 3,5 katı. Sağ yer büyüteç, histogram ya da ikinci görüntü içindir. Yerler sahne pikselidir.
export const BOY = 224;
export const YER = {
  sol: { x: 24, y: 52 },
  sag: { x: 312, y: 52 },
  baslikY: 40,
  altY: 304,
} as const;
export const ORTA = { sol: YER.sol.x + BOY / 2, sag: YER.sag.x + BOY / 2 } as const;

type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const karistir = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const MUREKKEP = hex(RENK.murekkep);
const LEVHA = hex(RENK.levha);
const ROTA = hex(RENK.rota);
const GOL = hex(RENK.gol);
const PIRINC = hex(RENK.pirinc);

// Gri değer gerçek siyah beyazla değil, mürekkepten levha kağıdına giden tonla çizilir: 0 mürekkep, 255 kağıt.
export const griTonu = (g: number): Rgb => karistir(MUREKKEP, LEVHA, Math.min(255, Math.max(0, g)) / 255);

export const griAdres = (r: Resim) => bmpAdresi(r.n, r.m, r.v.flatMap((g) => griTonu(g)));
export const renkAdres = (rgb: readonly number[], n = N) => bmpAdresi(n, rgb.length / 3 / n, rgb);

// İşaretli değerler, örneğin türevler: eksi göl mavisi, sıfır kağıt, artı rota kırmızısı. Koyuluk en büyük mutlak
// değere göredir.
export function isiAdres(r: Resim, enBuyuk = Math.max(1e-9, ...r.v.map(Math.abs))): string {
  return bmpAdresi(r.n, r.m, r.v.flatMap((x) => karistir(LEVHA, x >= 0 ? ROTA : GOL, Math.min(1, Math.abs(x) / enBuyuk))));
}

// Gri görüntünün üstüne maskedeki pikseller renkle boyanır: bölge büyütmede bölge, Canny'de kenar.
export function maskeAdres(r: Resim, maske: readonly number[], renk: 'pirinc' | 'rota' = 'rota', oran = 0.75): string {
  const k = renk === 'pirinc' ? PIRINC : ROTA;
  return bmpAdresi(r.n, r.m, r.v.flatMap((g, i) => (maske[i] ? karistir(griTonu(g), k, oran) : griTonu(g))));
}

export const resim = (ad: string, yer: { x: number; y: number }, src: string, ek: Record<string, number | string> = {}): StatePatch => ({
  [`resim-${ad}`]: { x: yer.x, y: yer.y, w: BOY, h: BOY, src, ...ek },
});

export const yazi = (id: string, x: number, etiket: string, y: number = YER.baslikY): StatePatch => ({ [`yazi-${id}`]: { x, y, etiket } });

// Büyüteç: görüntüdeki k × k kare ve sağda aynı bölgenin büyütülmüş pikselleri, her hücrede değeriyle. Hücre
// tonu görüntüdeki tonun aynısıdır; görüntünün dışına taşan hücre boş kalır.
export const BUYUTEC = { x: 336, y: 70, h: 26 } as const;
export function buyutec(
  r: Resim,
  satir: number,
  sutun: number,
  ek: { k?: number; yer?: { x: number; y: number }; h?: number; resimYer?: { x: number; y: number }; vurgu?: number; sayi?: readonly (number | string)[] } = {},
): StatePatch {
  const k = ek.k ?? 7;
  const yer = ek.yer ?? BUYUTEC;
  const h = ek.h ?? BUYUTEC.h;
  const ry = ek.resimYer ?? YER.sol;
  const olcek = BOY / r.n;
  const d = bolge(r, satir, sutun, k);
  const y = Math.floor(k / 2);
  return {
    'izgara-buyutec': {
      x: yer.x,
      y: yer.y,
      h,
      n: k,
      v: d.map((g) => (g < 0 ? 0 : Number((1 - g / 255).toFixed(3)))).join(','),
      mod: 'gri',
      sayi: (ek.sayi ?? d.map((g) => (g < 0 ? '' : g))).join(','),
      ...(ek.vurgu === undefined ? {} : { vurgu: ek.vurgu }),
    },
    buyutec: { x: ry.x + (sutun - y) * olcek, y: ry.y + (satir - y) * olcek, s: k * olcek, ax: yer.x, ay: yer.y, as: k * h },
  };
}

// Histogram: 256 düzeyin sayısı çubuk olarak. Yükseklik en kalabalık düzeye göredir. cizgi verilirse aynı eksende
// 0-1 arası bir eğri çizilir: birikimli dağılım ya da Otsu'nun varyansı. esik verilirse o düzeyde dikey çizgi.
export const HISTOGRAM = { x: 312, y: 60, w: 224, h: 150 } as const;
export function histogramYamasi(
  ad: string,
  sayilar: readonly number[],
  ek: { yer?: { x: number; y: number; w: number; h: number }; cizgi?: readonly number[]; esik?: number; tavan?: number } = {},
): StatePatch {
  const yer = ek.yer ?? HISTOGRAM;
  const tavan = ek.tavan ?? Math.max(1, ...sayilar);
  const liste = (v: readonly number[]) => v.map((x) => Number(x.toFixed(3))).join(',');
  return {
    [`histogram-${ad}`]: {
      ...yer,
      v: liste(sayilar.map((s) => Math.min(1, s / tavan))),
      cizgi: ek.cizgi ? liste(ek.cizgi) : '',
      esik: ek.esik ?? -1,
    },
  };
}

// Aktarım eğrisi: nokta işleminin her girdi düzeyini hangi çıktı düzeyine götürdüğü. Köşegen, hiçbir şeyi
// değiştirmeyen işlemdir.
export const AKTARIM = { x: 336, y: 76, w: 150, h: 150 } as const;
export function aktarimYamasi(tablo: readonly number[], yer: { x: number; y: number; w: number; h: number } = AKTARIM): StatePatch {
  return { aktarim: { ...yer, v: tablo.join(',') } };
}
