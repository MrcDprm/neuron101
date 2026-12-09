import type { StatePatch } from '@root101/cekirdek';
import { elips, type Hog, type Kutu } from './goru.ts';
import { griAdres, maskeAdres } from './goruntu-sahnesi.ts';
import type { Resim } from './goruntu.ts';
import { kutuEtiketKutusu, SAHNE, type KutuTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// Bilgisayarlı görü konularının sahne parçaları. Görüntü sahnede bir yere, her pikseli olcek sahne pikseli olacak
// biçimde konur; kutular, kesişim alanları ve izler görüntü koordinatından sahneye bu yerle çevrilir.

export interface Yer {
  readonly x: number;
  readonly y: number;
  readonly olcek: number;
}

// Tuval ve video kareleri: 255 kalem mürekkep, 0 kağıt.
export const tuvalAdres = (r: Resim) => griAdres({ ...r, v: r.v.map((b) => 255 - b) });

// Ön plan maskesinin pikselleri karenin üstüne rota kırmızısıyla boyanır.
export const maskeliAdres = (r: Resim, maske: readonly number[]) => maskeAdres({ ...r, v: r.v.map((b) => 255 - b) }, maske, 'rota', 0.8);

export const resimYeri = (ad: string, r: Resim, yer: Yer, src: string): StatePatch => ({
  [`resim-${ad}`]: { x: yer.x, y: yer.y, w: r.n * yer.olcek, h: r.m * yer.olcek, src },
});

const iki = (x: number) => Number(x.toFixed(2));

export const sahneKutusu = (k: Kutu, yer: Yer) => ({
  x: iki(yer.x + k[0] * yer.olcek),
  y: iki(yer.y + k[1] * yer.olcek),
  w: iki((k[2] - k[0]) * yer.olcek),
  h: iki((k[3] - k[1]) * yer.olcek),
});

// Kutu, görüntünün dışına taşan kısmı kırpılarak çizilir. etiket bir metin anahtarı ya da boşlukla ayrılmış sayılardır,
// örneğin 7 0.93: sınıf ve güven.
export function kutuYamasi(ad: string, k: Kutu, yer: Yer, tur: KutuTuru, etiket = '', sinir?: { n: number; m: number }): StatePatch {
  const kirpik: Kutu = sinir ? [Math.max(0, k[0]), Math.max(0, k[1]), Math.min(sinir.n, k[2]), Math.min(sinir.m, k[3])] : k;
  return { [`kutu-${ad}`]: { ...sahneKutusu(kirpik, yer), tur, etiket } };
}

// Hangi kutunun etiketi yazılır: kutular verilen sırayla gezilir; etiketi önceki bir etikete binecek ya da sahneden
// taşacak kutu etiketsiz kalır. Etiketin yeri PikselSahnesi'nin çizdiği yerle aynı hesaptan, kutuEtiketKutusu'ndan
// gelir. Kutu sinir verilirse tuvale kırpılır, kutuYamasi gibi.
export function etiketSec(kutular: readonly { kutu: Kutu; yer: Yer; etiket: string; sinir?: { n: number; m: number } }[]): boolean[] {
  const yazilan: ReturnType<typeof kutuEtiketKutusu>[] = [];
  return kutular.map(({ kutu, yer, etiket, sinir }) => {
    if (!etiket) return false;
    const k: Kutu = sinir ? [Math.max(0, kutu[0]), Math.max(0, kutu[1]), Math.min(sinir.n, kutu[2]), Math.min(sinir.m, kutu[3])] : kutu;
    const e = kutuEtiketKutusu({ id: '', ...sahneKutusu(k, yer), tur: 'tahmin', etiket });
    // Bir piksellik pay: kenarları değen etiketler de okunmaz olur.
    const carpar = yazilan.some((d) => e.x < d.x + d.width + 1 && d.x < e.x + e.width + 1 && e.y < d.y + d.height + 1 && d.y < e.y + e.height + 1);
    if (carpar || e.y < 0 || e.x + e.width > SAHNE.genislik) return false;
    yazilan.push(e);
    return true;
  });
}

export const kesisimYamasi = (ad: string, k: Kutu | null, yer: Yer): StatePatch => ({ [`kesisim-${ad}`]: k ? sahneKutusu(k, yer) : null });

// HOG çiçeği: hücre histogramları en büyük değere bölünür; yer hücrenin sahnedeki kenarıdır.
export function hogYamasi(ad: string, h: Hog, yer: { x: number; y: number; h: number }, vurgu = -1): StatePatch {
  const enBuyuk = Math.max(1e-9, ...h.hucreler);
  return {
    [`hog-${ad}`]: { x: yer.x, y: yer.y, h: yer.h, n: h.hucreSutun, m: h.hucreSatir, v: h.hucreler.map((v) => iki(v / enBuyuk)).join(','), vurgu },
  };
}

// Sınıf ızgarası: her hücre sınıfının rengiyle; 0 kağıt, 1 rakam, 2 harf.
export const sinifYamasi = (ad: string, siniflar: readonly number[], n: number, yer: { x: number; y: number; h: number }): StatePatch => ({
  [`izgara-${ad}`]: { x: yer.x, y: yer.y, h: yer.h, n, m: Math.round(siniflar.length / n), mod: 'sinif', v: siniflar.join(',') },
});

// İz: görüntü koordinatındaki merkezler ve tahmin. P verilirse tahminin çevresine belirsizlik elipsi çizilir.
export function izYamasi(ad: string, noktalar: readonly (readonly [number, number])[], yer: Yer, renk: number, tahmin?: readonly [number, number], P?: readonly number[]): StatePatch {
  const s = (p: readonly [number, number]) => `${iki(yer.x + p[0] * yer.olcek)},${iki(yer.y + p[1] * yer.olcek)}`;
  const e = P ? elips(P) : null;
  return {
    [`iz-${ad}`]: {
      noktalar: noktalar.map(s).join(';'),
      tahmin: tahmin ? s(tahmin) : '',
      rx: e ? iki(e.rx * yer.olcek) : 0,
      ry: e ? iki(e.ry * yer.olcek) : 0,
      aci: e ? iki(e.aci) : 0,
      renk,
    },
  };
}

export const izleriSil = (onek: string, adet: number): StatePatch => Object.fromEntries(Array.from({ length: adet }, (_, i) => [`iz-${onek}${i}`, null]));
