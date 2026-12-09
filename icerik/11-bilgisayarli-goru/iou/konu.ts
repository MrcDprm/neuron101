import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { alan, iou, kesisim, koseli, merkezli, TESPIT, type Kutu } from '@/lib/goru.ts';
import { izleriSil, izYamasi, kesisimYamasi, kutuYamasi, resimYeri, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { Resim } from '@/lib/goruntu.ts';

// Sınırlayıcı kutu ve IoU: tuvaldeki bir 7'nin gerçek kutusu ve onun çevresinde oynatılan bir tahmin kutusu.
// Tahmin, gerçek kutunun merkezinden dx, dy kadar kayar ve boyu yüzde boy kadar olur. Varsayılan 2 ve 1 piksellik
// kayma IoU'yu 0,6'ya indirir: yalnızca birkaç piksellik hata bile oranı belirgin biçimde düşürür ama tespit yine
// doğru sayılır.
const VARSAYILAN = { dx: 2, dy: 1, boy: 100 } as const;
const TUVAL = TESPIT[4]!;
const GERCEK: Kutu = TUVAL.gercek.find((g) => g.sinif === 7)!.kutu;
export const ESIK = 0.5;

// Yakın görünüm: tuvalin gerçek kutuyu ortalayan 24 × 24'lük parçası.
const KIRP = { x: 9, y: 10, n: 24 } as const;
function kirp(r: Resim): Resim {
  const v: number[] = [];
  for (let s = 0; s < KIRP.n; s++) for (let c = 0; c < KIRP.n; c++) v.push(r.v[(KIRP.y + s) * r.n + KIRP.x + c]!);
  return { n: KIRP.n, m: KIRP.n, v };
}
const YAKIN = kirp(TUVAL.resim);
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: BOY / TUVAL.resim.n };
// Yakın görünümde kutular kırpılan parçanın koordinatına çevrilir.
const SAG: Yer = { x: YER.sag.x - KIRP.x * (BOY / KIRP.n), y: YER.sag.y - KIRP.y * (BOY / KIRP.n), olcek: BOY / KIRP.n };
const SAG_SINIR = { n: KIRP.x + KIRP.n, m: KIRP.y + KIRP.n };
const sagKutu = (ad: string, k: Kutu, tur: 'gercek' | 'tahmin'): StatePatch => {
  // Kutu yakın görünümün dışına taşarsa kırpılır; görünümden tamamen çıkarsa çizilmez.
  const [x1, y1, x2, y2] = [Math.max(KIRP.x, k[0]), Math.max(KIRP.y, k[1]), Math.min(SAG_SINIR.n, k[2]), Math.min(SAG_SINIR.m, k[3])];
  return x2 > x1 && y2 > y1 ? kutuYamasi(ad, [x1, y1, x2, y2], SAG, tur) : { [`kutu-${ad}`]: null };
};
const sagKesisim = (k: Kutu | null): StatePatch => kesisimYamasi('sag', k, SAG);

// Bu konunun son adımı: aynı kayma büyük kutuda az, küçük kutuda çok şey değiştirir. Kare kutu, kenar k, yatayda
// d kayarsa IoU (k − d) / (k + d) olur.
export const KENARLAR = [4, 8, 16, 32] as const;
export const KAYMA = 2;
const CUBUK = { x: 336, y: 106, aralik: 34, uzunluk: 140 } as const;

export function hesapla(g: Readonly<Record<string, number>>) {
  const dx = Math.min(8, Math.max(-8, Math.round(g['dx'] ?? VARSAYILAN.dx)));
  const dy = Math.min(8, Math.max(-8, Math.round(g['dy'] ?? VARSAYILAN.dy)));
  const boy = Math.min(200, Math.max(50, Math.round((g['boy'] ?? VARSAYILAN.boy) / 10) * 10));
  const m = merkezli(GERCEK);
  const tahmin = koseli([m[0] + dx, m[1] + dy, (m[2] * boy) / 100, (m[3] * boy) / 100]);
  const k = kesisim(GERCEK, tahmin);
  const ke = k ? alan(k) : 0;
  const a = alan(GERCEK);
  const b = alan(tahmin);
  const birlesim = a + b - ke;
  const oran = iou(GERCEK, tahmin);
  const kenar = KENARLAR.map((n) => iou([0, 0, n, n], [KAYMA, 0, n + KAYMA, n]));
  return { dx, dy, boy, m, tahmin, k, ke, a, b, birlesim, iou: oran, kenar };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const mt = merkezli(h.tahmin);
  const deger = {
    dx: h.dx,
    dy: h.dy,
    boy: h.boy,
    x1: GERCEK[0],
    y1: GERCEK[1],
    x2: GERCEK[2],
    y2: GERCEK[3],
    cx: h.m[0],
    cy: h.m[1],
    w: h.m[2],
    h: h.m[3],
    tw: mt[2],
    th: mt[3],
    kw: h.k ? h.k[2] - h.k[0] : 0,
    kh: h.k ? h.k[3] - h.k[1] : 0,
    kayma: KAYMA,
    k4: h.kenar[0]!,
    k32: h.kenar[3]!,
  };
  const hesap = { a: h.a, b: h.b, kesisim: h.ke, birlesim: h.birlesim, iou: h.iou };
  const dogru = h.iou >= ESIK;
  const alt = (anahtar: string) => yazi('alt', 280, anahtar, 300);
  const cubuklar: StatePatch = Object.fromEntries(
    KENARLAR.map((n, i) => [`cubuk-${n}`, { x: CUBUK.x, y: CUBUK.y + i * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: h.kenar[i]!, etiket: String(n), vurgu: i === 0 ? 1 : 0 }]),
  );

  const steps: Step[] = [
    {
      id: 'tuval',
      duration: 900,
      patch: {
        ...resimYeri('sol', TUVAL.resim, SOL, tuvalAdres(TUVAL.resim)),
        ...resimYeri('sag', YAKIN, { ...SOL, x: YER.sag.x, olcek: BOY / KIRP.n }, tuvalAdres(YAKIN)),
        ...kutuYamasi('gercek', GERCEK, SOL, 'gercek'),
        ...sagKutu('gercekSag', GERCEK, 'gercek'),
        ...yazi('sol', ORTA.sol, 'tuval'),
        ...yazi('sag', ORTA.sag, 'yakin'),
      },
    },
    {
      id: 'kose',
      duration: 1000,
      patch: {
        ...izYamasi('k0', [[GERCEK[0], GERCEK[1]]], SAG, 0),
        ...izYamasi('k1', [[GERCEK[2], GERCEK[3]]], SAG, 0),
        ...alt('kose'),
      },
    },
    {
      id: 'merkez',
      duration: 1000,
      patch: { ...izleriSil('k', 2), ...izYamasi('m', [[h.m[0], h.m[1]]], SAG, 1), ...alt('merkez') },
    },
    {
      id: 'tahmin',
      duration: 1000,
      patch: {
        'iz-m': null,
        ...kutuYamasi('tahmin', h.tahmin, SOL, 'tahmin', '', TUVAL.resim),
        ...sagKutu('tahminSag', h.tahmin, 'tahmin'),
        ...alt('tahmin'),
        ...yazi('lejant', 280, 'lejant', 326),
      },
    },
    {
      id: h.k ? 'kesisim' : 'kesisim-yok',
      duration: 1100,
      patch: { ...kesisimYamasi('sol', h.k, SOL), ...sagKesisim(h.k), ...alt(h.k ? 'kesisim' : 'kesisimYok') },
    },
    { id: 'birlesim', duration: 1100, patch: { ...alt('birlesim') } },
    { id: dogru ? 'iou-dogru' : 'iou-yanlis', duration: 1100, patch: { ...alt('iou') } },
    {
      id: 'kenar',
      duration: 1200,
      patch: {
        'resim-sag': null,
        'kutu-gercekSag': null,
        'kutu-tahminSag': null,
        'kesisim-sag': null,
        ...cubuklar,
        ...yazi('sag', ORTA.sag, 'kenarBaslik'),
        ...alt('kenar'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'iou',
  sira: 3,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/hog'],
  ilgili: ['bilgisayarli-goru/nms', 'bilgisayarli-goru/tek-asamali-tespit', 'bilgisayarli-goru/anlamsal-segmentasyon'],
  girdiler: [
    { id: 'dx', min: -8, max: 8, adim: 1, varsayilan: VARSAYILAN.dx },
    { id: 'dy', min: -8, max: 8, adim: 1, varsayilan: VARSAYILAN.dy },
    { id: 'boy', min: 50, max: 200, adim: 10, varsayilan: VARSAYILAN.boy },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.tahmin, h.ke, h.birlesim, h.iou];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'def alan(k):',
        '    x1, y1, x2, y2 = k',
        '    return (x2 - x1) * (y2 - y1)',
        '',
        'def merkezden(cx, cy, w, h):',
        '    return [cx - w / 2, cy - h / 2,',
        '            cx + w / 2, cy + h / 2]',
        '',
        'def iou(a, b):',
        '    x1 = max(a[0], b[0])',
        '    y1 = max(a[1], b[1])',
        '    x2 = min(a[2], b[2])',
        '    y2 = min(a[3], b[3])',
        '    w = max(0, x2 - x1)',
        '    h = max(0, y2 - y1)',
        '    ke = w * h',
        '    bi = alan(a) + alan(b) - ke',
        '    return ke / bi',
        '',
        'g = [16, 15, 26, 30]',
        'cx, cy = 21 + {dx:t}, 22.5 + {dy:t}',
        's = {boy:t} / 100',
        't = merkezden(cx, cy, 10 * s, 15 * s)',
        'o = iou(g, t)',
        'print(t, round(o, 3))',
        'print(o >= 0.5)',
      ],
      isaret: {
        tuval: [20],
        kose: [20],
        merkez: [5, 6, 7],
        tahmin: [21, 22, 23],
        kesisim: [10, 11, 12, 13, 14, 15, 16],
        'kesisim-yok': [14, 15, 16],
        birlesim: [1, 2, 3, 17],
        'iou-dogru': [18, 24, 26],
        'iou-yanlis': [18, 24, 26],
        kenar: [18],
        ozet: [9, 18],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torchvision.ops import (',
        '    box_convert, box_iou)',
        '',
        'torch.set_default_dtype(torch.float64)',
        'g = torch.tensor([[16, 15, 26, 30.]])',
        'm = box_convert(g, "xyxy", "cxcywh")',
        's = {boy:t} / 100',
        'm[0, 0] += {dx:t}',
        'm[0, 1] += {dy:t}',
        'm[0, 2:] *= s',
        't = box_convert(m, "cxcywh", "xyxy")',
        'o = box_iou(g, t)',
        'print(t, o.item())',
        'k = torch.tensor([4., 8, 16, 32])',
        'print((k - 2) / (k + 2))',
      ],
      isaret: {
        tuval: [6],
        kose: [6],
        merkez: [7],
        tahmin: [8, 9, 10, 11, 12],
        kesisim: [13],
        'kesisim-yok': [13],
        birlesim: [13],
        'iou-dogru': [13, 14],
        'iou-yanlis': [13, 14],
        kenar: [15, 16],
        ozet: [2, 3],
      },
    },
  },
});
