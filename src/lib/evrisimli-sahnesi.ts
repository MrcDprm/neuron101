import type { StatePatch } from '@root101/cekirdek';
import { griAdres, isiAdres } from './goruntu-sahnesi.ts';
import type { AsamaSonucu } from './mimari.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// Evrişimli ağlar konularının sahne parçaları: rakam ve harita resimleri, harita yığını ve mimari şeridi. Sahne
// 560 × 336 pikseldir; yerler sahne pikselidir.

// Rakam baytlarında 255 kalemdir. Levhada kalem mürekkep rengiyle, boşluk kağıt rengiyle çizilsin diye ters çevrilir.
export const rakamAdres = (bayt: readonly number[], n = Math.round(Math.sqrt(bayt.length))) => griAdres({ n, m: n, v: bayt.map((b) => 255 - b) });

// Bir harita: işaretli değerler ısı renkleriyle, eksi göl mavisi, artı rota kırmızısı. enBuyuk verilirse aynı katmanın
// haritaları ortak ölçekle çizilir ve birbirleriyle karşılaştırılabilir.
export const haritaAdres = (v: readonly number[], n: number, m = n, enBuyuk?: number) => isiAdres({ n, m, v }, enBuyuk);

export const resimYamasi = (ad: string, x: number, y: number, boy: number, src: string, ek: Record<string, number | string> = {}): StatePatch => ({
  [`resim-${ad}`]: { x, y, w: boy, h: boy, src, ...ek },
});

// Harita yığını: bir katmanın kanalları ızgara halinde, satırda sutun kadar. Bütün kanallar ortak ölçekle çizilir.
export function haritaYigini(
  ad: string,
  kanallar: readonly (readonly number[])[],
  n: number,
  yer: { x: number; y: number; boy: number; aralik: number; sutun: number },
): StatePatch {
  const enBuyuk = Math.max(1e-9, ...kanallar.flat().map(Math.abs));
  const patch: Record<string, Record<string, number | string>> = {};
  kanallar.forEach((v, i) => {
    const x = yer.x + (i % yer.sutun) * (yer.boy + yer.aralik);
    const y = yer.y + Math.floor(i / yer.sutun) * (yer.boy + yer.aralik);
    Object.assign(patch, resimYamasi(`${ad}-${i}`, x, y, yer.boy, haritaAdres(v, n, n, enBuyuk)));
  });
  return patch;
}

// Yığının bütün resimlerini siler: önceki adımda daha çok kanal çizildiyse fazlası kalmasın.
export const yiginSil = (ad: string, adet: number): StatePatch => Object.fromEntries(Array.from({ length: adet }, (_, i) => [`resim-${ad}-${i}`, null]));

// Mimari şeridi: her aşama bir blok. Genişlik kanal sayısının logaritmasıyla, yükseklik haritanın kenarının
// kareköküyle büyür; tam bağlı katmanlar ince ve uzun çizilir. Bloklar alanın içine eşit aralıkla dizilir.
export function mimariSeridi(
  asamalar: readonly AsamaSonucu[],
  turler: readonly TensorTuru[],
  alan: { x: number; y: number; w: number; h: number },
  vurgu = -1,
): StatePatch {
  const genislik = asamalar.map((a) => (a.sekil[1] === 1 ? 6 : 6 + 4 * Math.log2(a.sekil[0])));
  const yukseklik = asamalar.map((a) => (a.sekil[1] === 1 ? 0.25 + 0.75 * Math.min(1, Math.log2(a.sekil[0]) / 12) : Math.sqrt(a.sekil[1] / 224)));
  const olcek = Math.min(1, alan.w / (genislik.reduce((t, g) => t + g, 0) + 6 * (asamalar.length - 1)));
  const aralik = (alan.w - genislik.reduce((t, g) => t + g * olcek, 0)) / Math.max(1, asamalar.length - 1);
  const yuksek = Math.max(...yukseklik);
  const patch: Record<string, Record<string, number | string>> = {};
  let x = alan.x;
  asamalar.forEach((_, i) => {
    const w = genislik[i]! * olcek;
    const h = Math.max(6, (alan.h * yukseklik[i]!) / yuksek);
    patch[`tensor-${i}`] = { x: Number(x.toFixed(2)), y: Number((alan.y + (alan.h - h) / 2).toFixed(2)), w: Number(w.toFixed(2)), h: Number(h.toFixed(2)), tur: turler[i] ?? 'conv', vurgu: i === vurgu ? 1 : 0 };
    x += w + aralik;
  });
  return patch;
}

// Bir bloğun ortasının x'i: vurgulanan aşamanın adı bloğun altına yazılırken kullanılır.
export function blokOrtasi(patch: StatePatch, i: number): number {
  const t = patch[`tensor-${i}`];
  return t ? Number(t['x']) + Number(t['w']) / 2 : 0;
}
