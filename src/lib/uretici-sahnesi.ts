import type { StatePatch } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { bmpAdresi } from './bmp.ts';
import { griAdres } from './goruntu-sahnesi.ts';

// Üretici modeller konularının sahne parçaları. Bütün konular piksel tahtasındadır; gizli uzay ve düzlemdeki
// noktalar küçük bir görüntüye çizilip resim olarak konur. Sahne 560 × 336 pikseldir; yerler sahne pikselidir.

// Rakam: değerler 0-1, 1 kalemdir; levhada mürekkep rengiyle çizilsin diye ters çevrilir.
export const rakamAdres = (x: readonly number[], n = Math.round(Math.sqrt(x.length))) => griAdres({ n, m: n, v: x.map((v) => 255 - Math.round(255 * Math.min(1, Math.max(0, v)))) });

// Küçük rakamlar bir ızgarada tek görüntü olarak: satır satır, aralarında bir piksel kağıt.
export function rakamIzgarasiAdres(rakamlar: readonly (readonly number[])[], sutun: number, n = 16): string {
  const satir = Math.ceil(rakamlar.length / sutun);
  const [w, h] = [sutun * (n + 1) - 1, satir * (n + 1) - 1];
  const v = Array<number>(w * h).fill(255);
  rakamlar.forEach((x, k) => {
    const [r0, c0] = [Math.floor(k / sutun) * (n + 1), (k % sutun) * (n + 1)];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) v[(r0 + i) * w + c0 + j] = 255 - Math.round(255 * Math.min(1, Math.max(0, x[i * n + j]!)));
  });
  return griAdres({ n: w, m: h, v });
}

type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const karistir = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const RENKLER = { murekkep: hex(RENK.murekkep), rota: hex(RENK.rota), gol: hex(RENK.gol), pirinc: hex(RENK.pirinc), soluk: karistir(hex(RENK.soluk), hex(RENK.levha), 0.45) } as const;
export type NoktaRengi = keyof typeof RENKLER;
const LEVHA = hex(RENK.levha);
const TOPRAK = hex(RENK.toprak[4]);

export interface Sacilim {
  // Görüntünün kenarındaki piksel sayısı; görüntü kare.
  readonly n: number;
  // Görünen veri aralığı; iki eksen aynı ölçekte olmayabilir.
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  // Zemin: veri aralığını k × k hücreye bölen 0-1 arası değerler, satır satır ve yukarıdan aşağıya. 0 kağıt, 1 koyu toprak.
  readonly zemin?: { readonly k: number; readonly v: readonly number[] };
  // Noktalar; listede sonra gelen üstte çizilir. Nokta boy × boy pikseldir.
  readonly noktalar: readonly { readonly x: number; readonly y: number; readonly renk: NoktaRengi }[];
  readonly boy?: number;
  // Sıfır eksenleri ince soluk çizgiyle.
  readonly eksen?: boolean;
}

// Veri noktasının görüntüdeki pikseli; dışarıda kalan nokta çizilmez.
export const sacilimPikseli = (s: Pick<Sacilim, 'n' | 'xMin' | 'xMax' | 'yMin' | 'yMax'>, x: number, y: number): [number, number] => [
  Math.floor(((x - s.xMin) / (s.xMax - s.xMin)) * s.n),
  Math.floor(((s.yMax - y) / (s.yMax - s.yMin)) * s.n),
];

export function sacilimAdres(s: Sacilim): string {
  const piksel: Rgb[] = Array.from({ length: s.n * s.n }, () => LEVHA);
  if (s.zemin) {
    const { k, v } = s.zemin;
    for (let r = 0; r < s.n; r++) {
      for (let c = 0; c < s.n; c++) {
        const t = v[Math.floor((r * k) / s.n) * k + Math.floor((c * k) / s.n)] ?? 0;
        piksel[r * s.n + c] = karistir(LEVHA, TOPRAK, Math.min(1, Math.max(0, t)));
      }
    }
  }
  if (s.eksen) {
    const [c0, r0] = sacilimPikseli(s, 0, 0);
    const soluk = karistir(LEVHA, hex(RENK.soluk), 0.35);
    for (let i = 0; i < s.n; i++) {
      if (c0 >= 0 && c0 < s.n) piksel[i * s.n + c0] = soluk;
      if (r0 >= 0 && r0 < s.n) piksel[r0 * s.n + i] = soluk;
    }
  }
  const boy = s.boy ?? 2;
  for (const p of s.noktalar) {
    const [c, r] = sacilimPikseli(s, p.x, p.y);
    for (let i = 0; i < boy; i++) {
      for (let j = 0; j < boy; j++) {
        const [rr, cc] = [r + i - Math.floor(boy / 2), c + j - Math.floor(boy / 2)];
        if (rr >= 0 && rr < s.n && cc >= 0 && cc < s.n) piksel[rr * s.n + cc] = RENKLER[p.renk];
      }
    }
  }
  return bmpAdresi(s.n, s.n, piksel.flat());
}

export const resimYamasi = (ad: string, x: number, y: number, boy: number, src: string): StatePatch => ({ [`resim-${ad}`]: { x, y, w: boy, h: boy, src } });
export const yazi = (id: string, x: number, y: number, etiket: string): StatePatch => ({ [`yazi-${id}`]: { x, y, etiket } });

// Dört sütunlu düzen: 112 piksellik dört görüntü yan yana, üstlerinde başlık, altlarında hata, en altta bir satır.
export const DORTLU = {
  boy: 112,
  sutun: [24, 160, 296, 432],
  orta: [80, 216, 352, 488],
  baslikY: 64,
  resimY: 76,
  hataY: 212,
  altY: 252,
} as const;
