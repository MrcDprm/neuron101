import { YAPRAK_BOY, YAPRAK_Y, yaprakX } from '@/components/sahneler/AgacSahnesi.tsx';
import { AGIRLIK_KUTU, DUGUM_R, kutuMerkezi } from '@/components/sahneler/AgSahnesi.tsx';
import { HUCRE, hucreGenisligi } from '@/components/sahneler/TezgahSahnesi.tsx';
import { esitMi, type Alet } from './konu.ts';
import { YAPRAK, yaprakGirdisi } from './oyun-agaci.ts';

// Matris tezgahında bir hücre: tıklanınca değeri sağ panelde açılır, yazılarak ya da ok tuşlarıyla değişir.
// Hücre yalnızca matris çizilmişken ve içindeki sayı girdinin değeriyken tutulur.
export function hucreAleti(matris: string, i: number, j: number, girdi: string): Alet {
  return {
    id: `${matris}-${i}${j}`,
    girdiler: [girdi],
    yon: 'yok',
    yer: (g, frame) => {
      const m = frame[matris];
      const v = m?.[`v${i}${j}`];
      const x = m?.['x'];
      const y = m?.['y'];
      if (typeof v !== 'number' || typeof x !== 'number' || typeof y !== 'number' || !esitMi(v, g[girdi] ?? Number.NaN)) return null;
      const genislik = hucreGenisligi(m);
      return { x: x + (j + 0.5) * genislik, y: y + (i + 0.5) * HUCRE.yukseklik, genislik, yukseklik: HUCRE.yukseklik };
    },
    tasi: () => ({}),
  };
}

// Oyun ağacının yaprakları: tıklanınca puanı sağ panelde açılır. Yaprak ağaç çizilmişken ve puanı girdinin
// değeriyken tutulur; budanmış yaprak da değiştirilebilir, çünkü puanı değişince budama da değişebilir.
export const yaprakAletleri: readonly Alet[] = Array.from({ length: YAPRAK }, (_, i) => ({
  id: `yaprak-${i}`,
  girdiler: [yaprakGirdisi(i)],
  yon: 'yok' as const,
  yer: (g, frame) => {
    const v = frame[`y-${i}`]?.['v'];
    if (typeof v !== 'number' || !esitMi(v, g[yaprakGirdisi(i)] ?? Number.NaN)) return null;
    return { x: yaprakX(i), y: YAPRAK_Y, genislik: YAPRAK_BOY.w + 8, yukseklik: YAPRAK_BOY.h + 8 };
  },
  tasi: () => ({}),
}));

// Ağ sahnesinde bir düğümün değeri ya da bir bağlantının ağırlığı: tıklanınca sağ panelde açılır. Tutamaç yalnızca
// sahnedeki sayı girdinin değeriyken görünür.
// herZaman: düğüm içinde başka bir sayı yazsa da, örneğin geri yayılımda gradyan, tutamaç görünür.
export const dugumAleti = (dugum: string, girdi: string, yer: { x: number; y: number }, herZaman = false): Alet => ({
  id: `dugum-${dugum}`,
  girdiler: [girdi],
  yon: 'yok',
  yer: (g, f) => {
    const v = f[`dugum-${dugum}`]?.['deger'];
    const gorunur = typeof v === 'number' && (herZaman || esitMi(v, g[girdi] ?? Number.NaN));
    return gorunur ? { ...yer, genislik: DUGUM_R * 2 + 6, yukseklik: DUGUM_R * 2 + 6 } : null;
  },
  tasi: () => ({}),
});

export const agirlikAleti = (kenar: string, girdi: string, a: { x: number; y: number }, b: { x: number; y: number }, oran?: number): Alet => ({
  id: `kenar-${kenar}`,
  girdiler: [girdi],
  yon: 'yok',
  yer: (g, f) => {
    const e = f[`kenar-${kenar}`];
    const w = e?.['w'];
    // Kutu ağırlık yerine çarpım ya da gradyan yazsa bile o kenarın ağırlığıdır: dokununca ağırlık açılır.
    if (typeof w !== 'number' || e?.['kutu'] === 0 || !esitMi(w, g[girdi] ?? Number.NaN)) return null;
    return { ...kutuMerkezi(a, b, oran), genislik: AGIRLIK_KUTU.genislik + 6, yukseklik: AGIRLIK_KUTU.yukseklik + 6 };
  },
  tasi: () => ({}),
});
