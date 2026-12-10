import type { SceneState } from '@root101/cekirdek';
import { px, py, birim, topMerkezi, wOf, xOf, yOf } from '@neuron101/cizim';
import { fonksiyonOf, olcekOf as araziOlcegi, SAHNE as ARAZI_SAHNESI, TOP_YARICAP } from '@/components/sahneler/AraziSahnesi.tsx';
import { SAHNE as AGAC_SAHNESI } from '@/components/sahneler/AgacSahnesi.tsx';
import { SAHNE as AG_SAHNESI } from '@/components/sahneler/AgSahnesi.tsx';
import { SAHNE as BANT_SAHNESI } from '@/components/sahneler/BantSahnesi.tsx';
import { SAHNE as CARK_SAHNESI } from '@/components/sahneler/CarkSahnesi.tsx';
import { olcekOf as duzlemOlcegi, SAHNE as DUZLEM_SAHNESI } from '@/components/sahneler/DuzlemSahnesi.tsx';
import { SAHNE as GRAFIK_SAHNESI } from '@/components/sahneler/GrafikSahnesi.tsx';
import { SAHNE as PIKSEL_SAHNESI } from '@/components/sahneler/PikselSahnesi.tsx';
import { SAHNE as TEZGAH_SAHNESI } from '@/components/sahneler/TezgahSahnesi.tsx';
import { geriX, geriY, olcekOf as veriOlcegi, SAHNE as VERI_SAHNESI, vx, vy } from '@/components/sahneler/VeriSahnesi.tsx';
import { geriHx, geriHy, hx, hy, SAHNE as YUZEY_SAHNESI } from '@/components/sahneler/YuzeySahnesi.tsx';
import type { Alet, AletYeri } from './konu.ts';
import type { SahneVerisi } from './sahne.ts';

// Sahne birimi ile sahne pikseli arasındaki çeviri. Tutamaçlar sahnenin üstündeki aynı boyutlu bir katmanda
// çizilir; ileri tutamacın yerini, geri sürüklenen noktanın sahnedeki karşılığını verir.
export interface Donusum {
  readonly genislik: number;
  readonly yukseklik: number;
  readonly ileri: (yer: AletYeri) => { x: number; y: number };
  // Sürüklemenin çapası: tutamacın sahne birimindeki asıl yeri. Arazide top yüzeyden yukarıda çizilir ama
  // çapası yüzeydeki noktadır; sürükleme çapaya göre hesaplanır, böylece tutup bırakmak değeri değiştirmez.
  readonly capa: (yer: AletYeri) => { x: number; y: number };
  readonly geri: (x: number, y: number) => { x: number; y: number };
}

const turev = (f: (w: number) => number, w: number) => (f(w + 1e-3) - f(w - 1e-3)) / 2e-3;

// Elle değiştirilebilen parçası olabilen sahneler; diğerlerinde null döner.
export function donusumOf(sahne: SahneVerisi): Donusum | null {
  if (sahne.tur === 'duzlem') {
    const o = duzlemOlcegi(sahne.duzlem);
    const b = birim(o);
    return {
      ...DUZLEM_SAHNESI,
      ileri: (n) => ({ x: px(o, n.x), y: py(o, n.y ?? 0) }),
      capa: (n) => ({ x: px(o, n.x), y: py(o, n.y ?? 0) }),
      geri: (x, y) => ({ x: o.xMin + (x - o.alan.x) / b, y: o.yMin + (o.alan.y + o.alan.yukseklik - y) / b }),
    };
  }
  if (sahne.tur === 'arazi') {
    const o = araziOlcegi(sahne.arazi);
    const f = fonksiyonOf(sahne.arazi);
    return {
      ...ARAZI_SAHNESI,
      ileri: (n) => (n.top ? topMerkezi(o, f, n.x, TOP_YARICAP, turev(f, n.x)) : { x: xOf(o, n.x), y: yOf(o, n.y ?? f(n.x)) }),
      capa: (n) => ({ x: xOf(o, n.x), y: yOf(o, n.y ?? f(n.x)) }),
      // Arazide parçalar yüzeyde kayar: yalnızca yatay konum anlamlıdır.
      geri: (x) => ({ x: wOf(o, x), y: 0 }),
    };
  }
  if (sahne.tur === 'veri') {
    const o = veriOlcegi(sahne.veri);
    const ileri = (n: AletYeri) => ({ x: vx(o, n.x), y: vy(o, n.y ?? 0) });
    return { ...VERI_SAHNESI, ileri, capa: ileri, geri: (x, y) => ({ x: geriX(o, x), y: geriY(o, y) }) };
  }
  if (sahne.tur === 'yuzey') {
    // Yüzeyde tutamacın yeri yüzey koordinatındadır, örneğin bir ajanın başlangıç noktası.
    const ileri = (n: AletYeri) => ({ x: hx(n.x), y: hy(n.y ?? 0) });
    return { ...YUZEY_SAHNESI, ileri, capa: ileri, geri: (x, y) => ({ x: geriHx(x), y: geriHy(y) }) };
  }
  // Bu sahnelerin birimi zaten sahne pikselidir: konu tutamacın yerini pikselle verir.
  const piksel = { tezgah: TEZGAH_SAHNESI, carklar: CARK_SAHNESI, grafik: GRAFIK_SAHNESI, agac: AGAC_SAHNESI, ag: AG_SAHNESI, piksel: PIKSEL_SAHNESI, bant: BANT_SAHNESI } as const;
  if (sahne.tur === 'tezgah' || sahne.tur === 'carklar' || sahne.tur === 'grafik' || sahne.tur === 'agac' || sahne.tur === 'ag' || sahne.tur === 'piksel' || sahne.tur === 'bant') {
    const ayni = (n: AletYeri) => ({ x: n.x, y: n.y ?? 0 });
    return { ...piksel[sahne.tur], ileri: ayni, capa: ayni, geri: (x, y) => ({ x, y }) };
  }
  return null;
}

// Bir tutamacın o karedeki yeri, sahne pikselinde.
export interface TutamacYeri {
  readonly x: number;
  readonly y: number;
  // Sürüklemenin çapası; çoğu parçada çizildiği yerle aynıdır.
  readonly cx: number;
  readonly cy: number;
  // Kutu biçimli tutamacın boyu, sahne pikselinde; yoksa tutamaç halkadır.
  readonly genislik?: number;
  readonly yukseklik?: number;
}

// Parçanın tutamacının yeri; parça o karede çizili değilse null. Oynatıcı tutamacı buraya çizer, sahne de
// etiketlerini bu tutamaçların dışına yazar.
export function tutamacYeri(a: Alet, donusum: Donusum, girdi: Readonly<Record<string, number>>, frame: SceneState): TutamacYeri | null {
  const yer = a.yer(girdi, frame);
  if (!yer) return null;
  const p = donusum.ileri(yer);
  const c = donusum.capa(yer);
  if (![p.x, p.y, c.x, c.y].every(Number.isFinite)) return null;
  if (yer.genislik === undefined || yer.yukseklik === undefined) return { x: p.x, y: p.y, cx: c.x, cy: c.y };
  // Kutunun boyu sahne biriminden piksele: köşesinin yeri ile merkezinin farkı.
  const k = donusum.ileri({ x: yer.x + yer.genislik / 2, y: (yer.y ?? 0) + yer.yukseklik / 2 });
  return { x: p.x, y: p.y, cx: c.x, cy: c.y, genislik: Math.abs(k.x - p.x) * 2, yukseklik: Math.abs(k.y - p.y) * 2 };
}
