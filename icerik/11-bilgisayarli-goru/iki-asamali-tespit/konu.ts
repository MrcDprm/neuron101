import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { baglamli, baglamliKirp, bilesenler, duzelt, ESIKLER, iou, KENAR, TESPIT, type Kutu } from '@/lib/goru.ts';
import { ARKA_PLAN, ikiAsamali, ONERI_DOGRULUK } from '@/lib/tespit.ts';
import { kutuYamasi, resimYeri, sinifYamasi, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import { mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import type { AsamaSonucu } from '@/lib/mimari.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// İki aşamalı tespit, R-CNN'in yolu: tuval iki eşikte eşiklenir, bağlantılı bileşenler ve en yakın ikisinin
// birleşimleri bölge önerisi olur. Her öneri çevre payıyla kesilip 16 × 16'ya ölçeklenir ve öneri sınıflayıcısına
// girer; arka plan olmayanların kutusu düzeltilir ve NMS'ten geçer. Varsayılan tuval 1: 9 öneri, 3 rakam; üç öneri
// arka plan çıkar, iki rakamın ikişer önerisi aynı rakamı kapsar ve NMS fazlasını eler. Varsayılan öneri 6, 9'un
// 0,6 eşiğindeki bileşeni: gerçek kutuya tam oturmaz, IoU 0,90; düzeltme onu 0,93'e çıkarır ve NMS'te 9 için
// tutulan kutu bu olur. Kaba bir öneriyi düzeltmenin gerçek kutuya yaklaştırdığı en açık örnek budur.
// Tuvaller nms ve tek-asamali-tespit konularındaki gibi 1'den numaralanır: tuval t, TESPIT[t - 1].
const VARSAYILAN = { tuval: 1, oneri: 6 } as const;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: BOY / KENAR };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: BOY / KENAR };
const SINIR = { n: KENAR, m: KENAR };
// Bir tuvaldeki en çok öneri sayısı; öneri girdisinin üst sınırı.
const ONERI_SAYILARI = TESPIT.map((t) => ikiAsamali(t.resim).adaylar.length);
const EN_COK_ONERI = Math.max(...ONERI_SAYILARI);
const ARKA_GUVEN = 0.5;
const NMS_ESIGI = 0.3;

// Girdideki tuval numarasından TESPIT sırası: 1 → 0.
const tuvalSec = (g: Readonly<Record<string, number>>) => Math.min(TESPIT.length, Math.max(1, Math.round(g['tuval'] ?? VARSAYILAN.tuval))) - 1;
const oneriSec = (g: Readonly<Record<string, number>>, tuval: number) => Math.min(ONERI_SAYILARI[tuval]! - 1, Math.max(0, Math.round(g['oneri'] ?? VARSAYILAN.oneri)));
const ayni = (a: Kutu, b: Kutu) => a.every((v, i) => v === b[i]);

export function hesapla(g: Readonly<Record<string, number>>) {
  const tuval = tuvalSec(g);
  const t = TESPIT[tuval]!;
  const sonucu = ikiAsamali(t.resim, ARKA_GUVEN, NMS_ESIGI);
  const { adaylar, nesneler, sonuc } = sonucu;
  const oneri = oneriSec(g, tuval);
  const a = adaylar[oneri]!;
  const arka = a.tahmin === ARKA_PLAN;
  // Bileşen olan öneriler ile birleştirmeden doğan öneriler; aynı kutu iki eşikte de çıkarsa bir kez sayılır.
  const bilesen = ESIKLER.flatMap((e) => bilesenler(t.resim, e));
  const bilesenMi = adaylar.map((x) => bilesen.some((b) => ayni(b, x.kutu)));
  const secili = nesneler.find((n) => n.oneri === oneri) ?? null;
  // Seçili önerinin en çok örtüştüğü gerçek kutu; IoU düzeltmeden önce ve sonra ona göre ölçülür.
  const enIyi = (k: Kutu) => t.gercek.reduce((e, x) => (iou(k, x.kutu) > iou(k, e.kutu) ? x : e));
  const gercek = enIyi(a.kutu);
  // Arka plan önerisinin kutusu düzeltilmez; yine de kutu başının ne önerdiği hesap kutusunda görünür.
  const duzeltilmis = secili?.kutu ?? null;
  const tutulan = new Set(sonuc.map((s) => s.oneri));
  const sonucIou = sonuc.map((s) => Math.max(...t.gercek.map((x) => iou(s.kutu, x.kutu))));
  return {
    tuval,
    t,
    adaylar,
    nesneler,
    sonuc,
    oneri,
    a,
    arka,
    bilesenMi,
    secili,
    gercek,
    duzeltilmis,
    once: iou(a.kutu, gercek.kutu),
    sonra: iou(duzelt(a.kutu, a.duzeltme), gercek.kutu),
    tutulan,
    sonucIou,
    pay: baglamli(a.kutu),
    kirpinti: baglamliKirp(t.resim, a.kutu),
  };
}

// Mimari şeritleri: R-CNN'de küçük ağ her öneriye ayrı çalışır; Fast R-CNN'de evrişimler tuvale bir kez uygulanır
// ve her öneri 21 × 21'lik haritadan kesilip RoI pooling ile 5 × 5'e indirilir; Faster R-CNN önerileri de bu
// haritadan bir ağla çıkarır.
const RCNN: AsamaSonucu[] = [
  { ad: 'girdi', sekil: [1, 16, 16], parametre: 0 },
  { ad: 'conv1', sekil: [8, 14, 14], parametre: 80 },
  { ad: 'pool', sekil: [8, 7, 7], parametre: 0 },
  { ad: 'conv2', sekil: [16, 5, 5], parametre: 1168 },
  { ad: 'fc', sekil: [11, 1, 1], parametre: 4411 },
];
const RCNN_TUR: TensorTuru[] = ['girdi', 'conv', 'pool', 'conv', 'fc'];
const FAST: AsamaSonucu[] = [
  { ad: 'girdi', sekil: [1, 48, 48], parametre: 0 },
  { ad: 'conv1', sekil: [8, 46, 46], parametre: 80 },
  { ad: 'pool', sekil: [8, 23, 23], parametre: 0 },
  { ad: 'conv2', sekil: [16, 21, 21], parametre: 1168 },
  { ad: 'roi', sekil: [16, 5, 5], parametre: 0 },
  { ad: 'fc', sekil: [11, 1, 1], parametre: 4411 },
];
const FAST_TUR: TensorTuru[] = ['girdi', 'conv', 'pool', 'conv', 'pool', 'fc'];
const SERIT = { x: 320, y: 96, w: 208, h: 120 } as const;
const SERIT_ALT = 252;

// 11 sınıfın olasılık çubukları: 10 rakam ve en altta arka plan.
const CUBUK = { x: 320, y: 56, aralik: 20, uzunluk: 150 } as const;
const cubuklar = (p: readonly number[], vurgu: number): StatePatch =>
  Object.fromEntries(
    p.map((d, i) => [`cubuk-${i}`, { x: CUBUK.x, y: CUBUK.y + i * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: d, etiket: i === ARKA_PLAN ? '∅' : String(i), vurgu: i === vurgu ? 1 : 0 }]),
  );
const cubukSil: StatePatch = Object.fromEntries(Array.from({ length: ARKA_PLAN + 1 }, (_, i) => [`cubuk-${i}`, null]));

// Güven etiketi: sınıf ve iki basamaklı güven; sayılar sahnede dile göre yazılır.
const guvenEtiketi = (sinif: number, guven: number) => `${sinif} ${guven.toFixed(2)}`;

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { adaylar, nesneler, sonuc, t } = h;
  const p = h.a.olasilik;
  const [en, boy] = [h.a.kutu[2] - h.a.kutu[0], h.a.kutu[3] - h.a.kutu[1]];
  const bilesenSayisi = h.bilesenMi.filter(Boolean).length;
  const deger = {
    tuval: h.tuval + 1,
    oneri: h.oneri,
    oneriSayisi: adaylar.length,
    bilesenSayisi,
    birlesimSayisi: adaylar.length - bilesenSayisi,
    x1: h.a.kutu[0],
    y1: h.a.kutu[1],
    x2: h.a.kutu[2],
    y2: h.a.kutu[3],
    en,
    boy,
    sinif: h.a.tahmin,
    guven: p[h.a.tahmin]!,
    arkaOlasilik: p[ARKA_PLAN]!,
    d0: h.a.duzeltme[0]!,
    d1: h.a.duzeltme[1]!,
    d2: h.a.duzeltme[2]!,
    d3: h.a.duzeltme[3]!,
    gercekSinif: h.gercek.sinif,
    nesneSayisi: nesneler.length,
    arkaSayisi: adaylar.length - nesneler.length,
    sonucSayisi: sonuc.length,
    elenenSayisi: nesneler.length - sonuc.length,
    rakamSayisi: t.gercek.length,
    enAzIou: Math.min(...h.sonucIou),
    enCokIou: Math.max(...h.sonucIou),
    dogruluk: Math.round(ONERI_DOGRULUK * 100),
    px: h.a.kutu[0] - h.pay[0],
    py: h.a.kutu[1] - h.pay[1],
  };
  const hesap = { once: h.once, sonra: h.sonra };

  const alt = (anahtar: string, y = 300) => yazi('alt', 280, anahtar, y);
  const altIki = (anahtar: string) => yazi('alt2', 280, anahtar, 326);
  const oneriKutusu = (i: number, tur: 'oneri' | 'elenen' | 'tahmin', etiket = '') => kutuYamasi(`o${i}`, adaylar[i]!.kutu, SOL, tur, etiket, SINIR);
  const oneriler = (secim: (i: number) => boolean): StatePatch =>
    Object.assign({}, ...adaylar.map((_, i) => (secim(i) ? oneriKutusu(i, 'oneri') : {})));
  const gercekler: StatePatch = Object.assign({}, ...t.gercek.map((g, j) => kutuYamasi(`g${j}`, g.kutu, SAG, 'gercek', String(g.sinif))));
  const gercekSil: StatePatch = Object.fromEntries(t.gercek.map((_, j) => [`kutu-g${j}`, null]));
  // Esik ızgarası: 2 yalnızca 0,3 eşiğini, 1 0,6 eşiğini de geçen piksel.
  const esik = t.resim.v.map((b) => (b > ESIKLER[1] * 255 ? 1 : b > ESIKLER[0] * 255 ? 2 : 0));
  const kirpinti = { n: 16, m: 16, v: h.kirpinti.map((x) => Math.round(x * 255)) };
  const sonucKutulari = (): StatePatch =>
    Object.assign(
      {},
      ...adaylar.map((_, i) => {
        const n = nesneler.find((x) => x.oneri === i);
        if (!n || !h.tutulan.has(i)) return { [`kutu-o${i}`]: null };
        return kutuYamasi(`o${i}`, n.kutu, SOL, 'tahmin', guvenEtiketi(n.sinif, n.guven), SINIR);
      }),
    );

  const steps: Step[] = [
    {
      id: 'tuval',
      duration: 1000,
      patch: {
        ...resimYeri('sol', t.resim, SOL, tuvalAdres(t.resim)),
        ...sinifYamasi('esik', esik, KENAR, { x: SAG.x, y: SAG.y, h: SAG.olcek }),
        ...yazi('sol', ORTA.sol, 'tuvalBaslik'),
        ...yazi('sag', ORTA.sag, 'esikBaslik'),
        ...alt('esikLejant'),
      },
    },
    { id: 'bilesen', duration: 1000, patch: { ...oneriler((i) => h.bilesenMi[i]!), ...alt('bilesen') } },
    {
      id: deger.birlesimSayisi > 0 ? 'birlestir' : 'birlestir-yok',
      duration: 1100,
      patch: { ...oneriler((i) => !h.bilesenMi[i]), ...alt(deger.birlesimSayisi > 0 ? 'birlestir' : 'birlestirYok') },
    },
    {
      id: 'kirpinti',
      duration: 1100,
      patch: {
        'izgara-esik': null,
        // Yalnızca seçili öneri ve çevre paylı kutusu kalır; ağ bu soluk kesikli kutunun içini görür.
        ...Object.assign({}, ...adaylar.map((_, i) => (i === h.oneri ? oneriKutusu(i, 'oneri', 'oneriEtiket') : { [`kutu-o${i}`]: null }))),
        ...kutuYamasi('pay', h.pay, SOL, 'elenen', '', SINIR),
        ...resimYeri('sag', kirpinti, { x: SAG.x, y: SAG.y, olcek: BOY / 16 }, tuvalAdres(kirpinti)),
        ...yazi('sag', ORTA.sag, 'kirpintiBaslik'),
        ...alt('kirpinti'),
        ...altIki('payLejant'),
      },
    },
    {
      id: h.arka ? 'sinif-arka' : 'sinif-nesne',
      duration: 1200,
      patch: {
        'resim-sag': null,
        'yazi-alt2': null,
        ...cubuklar(p, h.a.tahmin),
        ...oneriKutusu(h.oneri, 'oneri', h.arka ? 'arkaEtiket' : guvenEtiketi(h.a.tahmin, p[h.a.tahmin]!)),
        ...yazi('sag', ORTA.sag, 'olasilikBaslik'),
        ...alt(h.arka ? 'sinifArka' : 'sinifNesne'),
      },
    },
    h.duzeltilmis
      ? {
          id: h.once === 1 ? 'duzeltme-tam' : h.once < 0.5 && h.sonra < 0.5 ? 'duzeltme-uzak' : h.sonra > h.once ? 'duzeltme-iyi' : 'duzeltme-kotu',
          duration: 1200,
          patch: {
            'kutu-pay': null,
            ...oneriKutusu(h.oneri, 'oneri'),
            ...kutuYamasi('gs', h.gercek.kutu, SOL, 'gercek'),
            ...kutuYamasi('d', h.duzeltilmis, SOL, 'tahmin', guvenEtiketi(h.a.tahmin, p[h.a.tahmin]!), SINIR),
            ...alt('duzeltme'),
            ...altIki('duzeltmeIou'),
          },
        }
      : { id: 'duzeltme-yok', duration: 1000, patch: { 'kutu-pay': null, ...alt('duzeltmeYok') } },
    {
      id: 'adaylar',
      duration: 1200,
      patch: {
        ...cubukSil,
        'kutu-d': null,
        'kutu-gs': null,
        ...Object.assign(
          {},
          ...adaylar.map((_, i) => {
            const n = nesneler.find((x) => x.oneri === i);
            return n ? kutuYamasi(`o${i}`, n.kutu, SOL, 'tahmin', '', SINIR) : oneriKutusu(i, 'elenen');
          }),
        ),
        ...resimYeri('sag', t.resim, SAG, tuvalAdres(t.resim)),
        ...gercekler,
        ...yazi('sag', ORTA.sag, 'gercekBaslik'),
        ...alt('adaylar'),
        ...altIki('lejant'),
      },
    },
    {
      id: 'nms',
      duration: 1200,
      patch: {
        ...Object.assign(
          {},
          ...adaylar.map((_, i) => {
            const n = nesneler.find((x) => x.oneri === i);
            if (!n) return { [`kutu-o${i}`]: null };
            if (h.tutulan.has(i)) return kutuYamasi(`o${i}`, n.kutu, SOL, 'tahmin', guvenEtiketi(n.sinif, n.guven), SINIR);
            return kutuYamasi(`o${i}`, n.kutu, SOL, 'elenen', '', SINIR);
          }),
        ),
        ...alt('nms'),
        ...altIki('sonucIou'),
      },
    },
    {
      id: 'rcnn',
      duration: 1200,
      patch: {
        'resim-sag': null,
        ...gercekSil,
        'yazi-alt2': null,
        ...oneriler(() => true),
        ...mimariSeridi(RCNN, RCNN_TUR, SERIT),
        ...yazi('sag', ORTA.sag, 'rcnnBaslik'),
        ...yazi('serit', ORTA.sag, 'rcnnSerit', SERIT_ALT),
        ...alt('rcnn'),
      },
    },
    {
      id: 'fast',
      duration: 1200,
      patch: {
        ...mimariSeridi(FAST, FAST_TUR, SERIT, 4),
        ...yazi('sag', ORTA.sag, 'fastBaslik'),
        ...yazi('serit', ORTA.sag, 'fastSerit', SERIT_ALT),
        ...alt('fast'),
      },
    },
    {
      id: 'faster',
      duration: 1200,
      patch: {
        ...mimariSeridi(FAST, FAST_TUR, SERIT, 3),
        ...yazi('sag', ORTA.sag, 'fasterBaslik'),
        ...yazi('serit', ORTA.sag, 'fasterSerit', SERIT_ALT),
        ...alt('faster'),
      },
    },
    { id: 'ozet', duration: 500, patch: { ...sonucKutulari(), ...alt('ozet') } },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'iki-asamali-tespit',
  sira: 5,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/nms', 'evrisimli-aglar/transfer-ogrenme'],
  ilgili: ['goruntu-isleme/esikleme', 'goruntu-isleme/segmentasyon', 'bilgisayarli-goru/tek-asamali-tespit'],
  girdiler: [
    { id: 'tuval', min: 1, max: TESPIT.length, adim: 1, varsayilan: VARSAYILAN.tuval },
    { id: 'oneri', min: 0, max: EN_COK_ONERI - 1, adim: 1, varsayilan: VARSAYILAN.oneri },
  ],
  // Tuval değişince seçili öneri o tuvalin öneri sayısına sığdırılır.
  uyarla: (_, yeni) => {
    const tuval = tuvalSec(yeni);
    return { ...yeni, tuval: tuval + 1, oneri: oneriSec(yeni, tuval) };
  },
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [
        h.adaylar.length,
        ...h.a.kutu,
        h.a.tahmin,
        h.a.olasilik[h.a.tahmin]!,
        ...h.a.duzeltme,
        h.nesneler.length,
        ...h.sonuc.flatMap((s) => [...s.kutu, s.sinif, s.guven]),
      ];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        'from numpy.lib.stride_tricks import (',
        '    sliding_window_view as pencere)',
        '',
        'r = np.array(tuval({tuval:t} - 1))',
        '',
        'def bilesenler(esik):',
        '    b = r > esik * 255',
        '    e = np.arange(b.size, 0, -1)',
        '    e = e.reshape(b.shape) * b',
        '    while True:',
        '        p = np.pad(e, 1)',
        '        y = pencere(p, (3, 3))',
        '        y = y.max((2, 3)) * b',
        '        if (y == e).all():',
        '            break',
        '        e = y',
        '    k = []',
        '    for c in np.unique(e[b])[::-1]:',
        '        y, x = np.nonzero(e == c)',
        '        if len(y) < 3:',
        '            continue',
        '        k.append([x.min(), y.min(),',
        '                  x.max() + 1,',
        '                  y.max() + 1])',
        '    return k',
        '',
        'def bosluk(a, c):',
        '    s = np.maximum(a, c)[:2]',
        '    e = np.minimum(a, c)[2:]',
        '    return np.maximum(s - e, 0).sum()',
        '',
        'def en_yakin(b):',
        '    n = len(b)',
        '    d = [(bosluk(b[i], b[j]), i, j)',
        '         for i in range(n)',
        '         for j in range(i + 1, n)]',
        '    return min(d)[1:]',
        '',
        'def oneriler():',
        '    s = []',
        '    for esik in (0.3, 0.6):',
        '        b = bilesenler(esik)',
        '        s += b',
        '        while len(b) > 1:',
        '            i, j = en_yakin(b)',
        '            a, c = b.pop(j), b.pop(i)',
        '            y = np.minimum(a, c)[:2]',
        '            z = np.maximum(a, c)[2:]',
        '            b.append([*y, *z])',
        '            s.append(b[-1])',
        '    return [k for n, k in enumerate(s)',
        '            if k not in s[:n]]',
        '',
        'def baglamli(k):',
        '    w, h = k[2] - k[0], k[3] - k[1]',
        '    px = (w + 2) // 4',
        '    py = (h + 2) // 4',
        '    return [k[0] - px, k[1] - py,',
        '            k[2] + px, k[3] + py]',
        '',
        'def duzelt(p, d):',
        '    w, h = p[2] - p[0], p[3] - p[1]',
        '    cx = p[0] + w / 2 + d[0] * w',
        '    cy = p[1] + h / 2 + d[1] * h',
        '    w = w * np.exp(d[2])',
        '    h = h * np.exp(d[3])',
        '    return [cx - w / 2, cy - h / 2,',
        '            cx + w / 2, cy + h / 2]',
        '',
        'O = oneriler()',
        'K, C, G = [], [], []',
        'for k in O:',
        '    s, d = ag(kirp(r, baglamli(k)))',
        '    s = np.array(s)',
        '    p = np.exp(s - np.max(s))',
        '    p = p / p.sum()',
        '    c = p.argmax()',
        '    if c != 10 and p[c] > 0.5:',
        '        K.append(duzelt(k, d))',
        '        C.append(c)',
        '        G.append(p[c])',
        'print(len(O), list(map(int, O[{oneri:t}])))',
        'for i in nms(K, G, 0.3):',
        '    print(C[i], G[i].round(2),',
        '          np.round(K[i], 2))',
      ],
      isaret: {
        tuval: [5, 8],
        bilesen: [9, 10, 12, 13, 14, 19, 20, 23],
        birlestir: [29, 30, 31, 35, 38, 46, 47, 48, 49, 50, 51],
        'birlestir-yok': [44, 45, 52, 53],
        kirpinti: [55, 57, 58, 59, 74],
        'sinif-nesne': [74, 75, 76, 77, 78, 79],
        'sinif-arka': [74, 75, 76, 77, 78, 79],
        'duzeltme-iyi': [63, 64, 65, 66, 67, 68, 80],
        'duzeltme-kotu': [63, 64, 65, 66, 67, 68, 80],
        'duzeltme-tam': [63, 64, 65, 66, 67, 68, 80],
        'duzeltme-uzak': [63, 64, 65, 66, 67, 68, 80],
        'duzeltme-yok': [79],
        adaylar: [73, 79, 80, 81, 82],
        nms: [84, 85, 86],
        rcnn: [73, 74],
        fast: [74],
        faster: [71],
        ozet: [71, 84],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV, PyTorch',
      satirlar: [
        'import cv2',
        'import numpy as np',
        'import torch',
        'import torch.nn as nn',
        'import torch.nn.functional as F',
        'from torchvision import ops',
        '',
        'torch.set_default_dtype(torch.float64)',
        't = torch.tensor',
        'r = np.array(tuval({tuval:t} - 1), np.uint8)',
        'cc = cv2.connectedComponentsWithStats',
        '',
        'def bilesenler(esik):',
        '    b = np.uint8(r > esik * 255)',
        '    n, e, s, _ = cc(b, connectivity=8)',
        '    ilk = [np.argmax(e.ravel() == i)',
        '           for i in range(1, n)]',
        '    s = s[1:][np.argsort(ilk)]',
        '    return [[x, y, x + w, y + h]',
        '            for x, y, w, h, a in s',
        '            if a >= 3]',
        '',
        '# Birleştirme sıfırdan koddaki gibi',
        'O = oneriler()',
        '',
        'govde = nn.Sequential(',
        '    nn.Conv2d(1, 8, 3), nn.ReLU(),',
        '    nn.MaxPool2d(2),',
        '    nn.Conv2d(8, 16, 3), nn.ReLU(),',
        '    nn.Flatten())',
        'govde.load_state_dict({',
        '  "0.weight": t(W1).view(8, 1, 3, 3),',
        '  "0.bias": t(B1),',
        '  "3.weight": t(W2).view(16, 8, 3, 3),',
        '  "3.bias": t(B2)})',
        'sinif = nn.Linear(400, 11)',
        'sinif.weight.data = t(W3).view(11, -1)',
        'sinif.bias.data = t(B3)',
        'kutu = nn.Linear(400, 4)',
        'kutu.weight.data = t(W4).view(4, -1)',
        'kutu.bias.data = t(B4)',
        '',
        'x = t(r / 255)[None, None]',
        'x = F.pad(x, (48, 48, 48, 48))',
        '',
        'def kes(k):',
        '    k = np.add(baglamli(k), 48)',
        '    x1, y1, x2, y2 = k',
        '    p = x[..., y1:y2, x1:x2]',
        '    return F.interpolate(p, (16, 16),',
        '        mode="bilinear",',
        '        align_corners=False)',
        '',
        'with torch.no_grad():',
        '    X = torch.cat(list(map(kes, O)))',
        '    h = govde(X)',
        '    p = sinif(h).softmax(1)',
        '    d = kutu(h)',
        'g, c = p.max(1)',
        'P = t(O).double()',
        'wh = P[:, 2:] - P[:, :2]',
        'm = P[:, :2] + wh / 2 + d[:, :2] * wh',
        'wh = wh * d[:, 2:].exp()',
        'K = torch.cat([m - wh / 2,',
        '               m + wh / 2], 1)',
        's = (c != 10) & (g > 0.5)',
        'tut = ops.nms(K[s], g[s], 0.3)',
        'print(len(O), list(map(int, O[{oneri:t}])))',
        'print(c[s][tut], g[s][tut])',
        'print(K[s][tut])',
      ],
      isaret: {
        tuval: [10, 14],
        bilesen: [13, 14, 15, 16, 17, 18, 19, 20, 21],
        birlestir: [23, 24],
        'birlestir-yok': [23, 24],
        kirpinti: [44, 46, 47, 48, 49, 50, 55],
        'sinif-nesne': [26, 31, 36, 56, 57, 59],
        'sinif-arka': [26, 31, 36, 56, 57, 59],
        'duzeltme-iyi': [39, 58, 60, 61, 62, 63, 64],
        'duzeltme-kotu': [39, 58, 60, 61, 62, 63, 64],
        'duzeltme-tam': [39, 58, 60, 61, 62, 63, 64],
        'duzeltme-uzak': [39, 58, 60, 61, 62, 63, 64],
        'duzeltme-yok': [66],
        adaylar: [66],
        nms: [67, 70],
        rcnn: [55, 56],
        fast: [43, 55, 56],
        faster: [11, 15],
        ozet: [67, 68, 70],
      },
    },
  },
});
