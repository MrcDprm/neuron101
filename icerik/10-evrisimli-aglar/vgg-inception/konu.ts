import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { agiHesapla, INCEPTION_3A, inceptionParametre, toplamParametre, VGG16, yiginParametre } from '@/lib/mimari.ts';
import { mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import { ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// VGG ve Inception: ağları derinleştiren iki fikir. Ağ 0 VGG-16: yalnızca 3 × 3 evrişimler; n tane 3 × 3 üst üste
// tek bir (2n + 1) × (2n + 1) evrişimle aynı alanı görür ama daha az parametreyle. Ağ 1 Inception modülü: dört kol
// aynı girdiye bakar, 1 × 1 evrişim 3 × 3 ve 5 × 5'ten önce kanalları daraltır.
// Varsayılan VGG ve üç 3 × 3: 7 × 7'lik alan, parametre farkı en büyük. Daraltma kanalı GoogLeNet'in 3a modülündeki
// 96; kullanıcı onu 192'ye çıkarınca 3 × 3 kolu daraltmasız haldekinden pahalı olur.
const VARSAYILAN = { ag: 0, yigin: 3, daralt: 96 } as const;
// Yığın karşılaştırmasında kanal sayısı: VGG-16'nın üçüncü bloğu, üç 3 × 3 evrişim, 256 kanal.
const KANAL = 256;
const BLOK = 3;

const ORTA_X = 280;
const SERIT = { x: 24, y: 64, w: 512, h: 110 } as const;
const SATIR1 = 204;
const SATIR2 = 228;
// Alan ızgarası: 7 × 7 hücre, 32 piksel, sol görüntünün yerinde.
const ALAN = { n: 7, h: 32 } as const;
// Sağ sütundaki yazılar ve çubuklar.
const SAG = { y1: 100, y2: 170, y3: 240, cubuk: 12, uzunluk: 174 } as const;

// Inception modülü: solda girdi, ortada dört kol satır satır, sağda birleşen çıktı.
const MODUL = { y: 64, satir: 46, blok: 26, girdiX: 24, kolA: 64, kolB: 200, kolW: 18, cikisX: 500, genis: 24, etiketA: 140, etiketB: 268, parametre: 420 } as const;
const MODUL_H = 3 * MODUL.satir + MODUL.blok;

const VGG_BLOKLARI = [{ ad: 'girdi', sekil: VGG16.girdi, parametre: 0 }, ...agiHesapla(VGG16)];
const VGG_TURLERI: TensorTuru[] = ['girdi', ...VGG16.asamalar.map((a): TensorTuru => (a.katmanlar.some((k) => k.tur === 'fc') ? 'fc' : 'conv'))];
const FC6 = VGG_BLOKLARI.findIndex((b) => b.ad === 'fc6');

// n tane 3 × 3 evrişimin girdideki izi: her piksel çıktıya kaç yoldan ulaşır. 1 boyutta [1, 1, 1]'in kendisiyle
// n kez evrişimi, 2 boyutta bunun dış çarpımı. 7 × 7 ızgaranın ortasına yerleşir.
export function alanIzi(n: number): number[] {
  let v = [1];
  for (let t = 0; t < n; t++) v = Array.from({ length: v.length + 2 }, (_, i) => (v[i - 2] ?? 0) + (v[i - 1] ?? 0) + (v[i] ?? 0));
  const bos = (ALAN.n - v.length) / 2;
  return Array.from({ length: ALAN.n * ALAN.n }, (_, i) => (v[Math.floor(i / ALAN.n) - bos] ?? 0) * (v[(i % ALAN.n) - bos] ?? 0));
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const ag = Math.min(1, Math.max(0, Math.round(g['ag'] ?? VARSAYILAN.ag)));
  const n = Math.min(3, Math.max(1, Math.round(g['yigin'] ?? VARSAYILAN.yigin)));
  const d = Math.min(192, Math.max(16, Math.round(g['daralt'] ?? VARSAYILAN.daralt)));
  const vggToplam = toplamParametre(VGG16);
  const y = yiginParametre(n, KANAL);
  const ile = inceptionParametre({ ...INCEPTION_3A, ucDar: d }, true);
  const siz = inceptionParametre(INCEPTION_3A, false);
  return {
    ag,
    n,
    d,
    vggToplam,
    blok: VGG_BLOKLARI[BLOK]!,
    fc6: VGG_BLOKLARI[FC6]!,
    ...y,
    ile,
    siz,
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const [bc, bh, bw] = h.blok.sekil;
  const deger = { ag: h.ag, n: h.n, alan: h.alan, kanal: KANAL, daralt: h.d, bc, bh, bw };
  const hesap = {
    vggToplam: h.vggToplam,
    blokP: h.blok.parametre,
    fc6P: h.fc6.parametre,
    fc6Oran: (100 * h.fc6.parametre) / h.vggToplam,
    yiginP: h.yigin,
    tekP: h.tek,
    oran: h.tek / h.yigin,
    k0: h.ile.bir,
    k1: h.ile.uc,
    k2: h.ile.bes,
    k3: h.ile.havuz,
    ucSiz: h.siz.uc,
    besSiz: h.siz.bes,
    ile: h.ile.toplam,
    siz: h.siz.toplam,
    kat: h.siz.toplam / h.ile.toplam,
    cikis: h.ile.cikis,
  };
  const serit = (vurgu = -1) => mimariSeridi(VGG_BLOKLARI, VGG_TURLERI, SERIT, vurgu);
  const seritSil: StatePatch = Object.fromEntries(VGG_BLOKLARI.map((_, i) => [`tensor-${i}`, null]));
  const steps: Step[] = h.ag === 0 ? vggAdimlari() : inceptionAdimlari();
  return { timeline: { initial: { deger, hesap }, steps } };

  function vggAdimlari(): Step[] {
    const iz = alanIzi(h.n);
    const enBuyuk = Math.max(...iz);
    const alanSatirlari: StatePatch = Object.fromEntries(
      [1, 2, 3].map((k) => [`yazi-r${k}`, k <= h.n ? { x: ORTA.sag, y: 60 + 40 * k, etiket: `alan${k}` } : null]),
    );
    const enCok = Math.max(h.yigin, h.tek);
    return [
      { id: 'vgg', duration: 1000, patch: { ...serit(), ...yazi('baslik', ORTA_X, 'vgg'), ...yazi('toplam', ORTA_X, 'vggToplam', YER.altY) } },
      { id: 'blok', duration: 1000, patch: { ...serit(BLOK), ...yazi('k1', ORTA_X, 'blokSekil', SATIR1), ...yazi('k2', ORTA_X, 'blokP', SATIR2) } },
      {
        id: 'alan',
        duration: 1100,
        patch: {
          ...seritSil,
          'yazi-k1': null,
          'yazi-k2': null,
          'yazi-toplam': null,
          'izgara-alan': { x: YER.sol.x, y: YER.sol.y, h: ALAN.h, n: ALAN.n, mod: 'gri', v: iz.map((v) => Number((v / enBuyuk).toFixed(3))).join(','), vurgu: (ALAN.n * ALAN.n - 1) / 2 },
          ...yazi('baslik', ORTA.sol, 'alanBaslik'),
          ...alanSatirlari,
        },
      },
      {
        id: h.n === 1 ? 'yigin-bir' : 'yigin',
        duration: 1100,
        patch: {
          ...yazi('r1', ORTA.sag, 'yiginEtiket', SAG.y1),
          'cubuk-yigin': { x: YER.sag.x, y: SAG.y1 + SAG.cubuk, uzunluk: SAG.uzunluk, deger: h.yigin / enCok, etiket: '', vurgu: 1 },
          ...yazi('r2', ORTA.sag, 'tekEtiket', SAG.y2),
          'cubuk-tek': { x: YER.sag.x, y: SAG.y2 + SAG.cubuk, uzunluk: SAG.uzunluk, deger: h.tek / enCok, etiket: '', vurgu: 0 },
          ...yazi('r3', ORTA.sag, 'oran', SAG.y3),
        },
      },
      {
        id: 'tam-bagli',
        duration: 1000,
        patch: {
          'izgara-alan': null,
          'cubuk-yigin': null,
          'cubuk-tek': null,
          'yazi-r1': null,
          'yazi-r2': null,
          'yazi-r3': null,
          ...serit(FC6),
          ...yazi('baslik', ORTA_X, 'vgg'),
          ...yazi('k1', ORTA_X, 'fc6', SATIR1),
          ...yazi('k2', ORTA_X, 'fc6Oran', SATIR2),
          ...yazi('toplam', ORTA_X, 'vggToplam', YER.altY),
        },
      },
      { id: 'ozet', duration: 500 },
    ];
  }

  function inceptionAdimlari(): Step[] {
    const satirY = (r: number) => MODUL.y + r * MODUL.satir;
    const blok = (x: number, r: number, tur: TensorTuru, vurgu = 0) => ({ x, y: satirY(r), w: MODUL.kolW, h: MODUL.blok, tur, vurgu });
    const etiket = (id: string, x: number, r: number, metin: string): StatePatch => yazi(id, x, metin, satirY(r) + 19);
    const kollar = (vurgu: boolean): StatePatch => ({
      'tensor-a0': blok(MODUL.kolA, 0, 'conv'),
      'tensor-a1': blok(MODUL.kolA, 1, 'conv', vurgu ? 1 : 0),
      'tensor-b1': blok(MODUL.kolB, 1, 'conv'),
      'tensor-a2': blok(MODUL.kolA, 2, 'conv', vurgu ? 1 : 0),
      'tensor-b2': blok(MODUL.kolB, 2, 'conv'),
      'tensor-a3': blok(MODUL.kolA, 3, 'pool'),
      'tensor-b3': blok(MODUL.kolB, 3, 'conv'),
    });
    const t = INCEPTION_3A;
    return [
      {
        id: 'inception',
        duration: 1000,
        patch: {
          'tensor-g': { x: MODUL.girdiX, y: MODUL.y, w: MODUL.genis, h: MODUL_H, tur: 'girdi', vurgu: 0 },
          ...yazi('g', 90, `28 × 28 × ${t.girdi}`, SATIR1 + 50),
          ...yazi('baslik', ORTA_X, 'inception'),
        },
      },
      {
        id: 'kollar',
        duration: 1200,
        patch: {
          ...kollar(false),
          ...etiket('a0', MODUL.etiketA, 0, `1 × 1, ${t.bir}`),
          ...etiket('a1', MODUL.etiketA, 1, `1 × 1, ${h.d}`),
          ...etiket('b1', MODUL.etiketB, 1, `3 × 3, ${t.uc}`),
          ...etiket('a2', MODUL.etiketA, 2, `1 × 1, ${t.besDar}`),
          ...etiket('b2', MODUL.etiketB, 2, `5 × 5, ${t.bes}`),
          ...etiket('a3', MODUL.etiketA, 3, 'pool 3 × 3'),
          ...etiket('b3', MODUL.etiketB, 3, `1 × 1, ${t.havuz}`),
        },
      },
      {
        id: 'birlestir',
        duration: 1000,
        patch: {
          'tensor-c': { x: MODUL.cikisX, y: MODUL.y, w: MODUL.genis, h: MODUL_H, tur: 'conv', vurgu: 0 },
          ...yazi('c', 470, `28 × 28 × ${h.ile.cikis}`, SATIR1 + 50),
        },
      },
      {
        id: h.ile.uc >= h.siz.uc ? 'daraltma-buyuk' : 'daraltma',
        duration: 1200,
        patch: {
          ...kollar(true),
          ...yazi('pBaslik', MODUL.parametre, 'parametre'),
          ...[0, 1, 2, 3].reduce<StatePatch>((p, r) => ({ ...p, ...etiket(`p${r}`, MODUL.parametre, r, `p${r}`) }), {}),
        },
      },
      {
        id: 'karsilastir',
        duration: 1100,
        patch: { ...kollar(false), ...yazi('ile', ORTA_X, 'ile', 284), ...yazi('siz', ORTA_X, 'siz', 308) },
      },
      { id: 'ozet', duration: 500 },
    ];
  }
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'vgg-inception',
  sira: 7,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/lenet-alexnet', 'evrisimli-aglar/kanallar'],
  ilgili: ['evrisimli-aglar/katmanlar-ne-gorur', 'evrisimli-aglar/resnet', 'evrisimli-aglar/stride-padding'],
  girdiler: [
    { id: 'ag', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.ag },
    { id: 'yigin', min: 1, max: 3, adim: 1, varsayilan: VARSAYILAN.yigin },
    { id: 'daralt', min: 16, max: 192, adim: 16, varsayilan: VARSAYILAN.daralt },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.vggToplam, h.blok.parametre, h.fc6.parametre, h.yigin, h.tek, h.alan, ...alanIzi(h.n), h.ile.bir, h.ile.uc, h.ile.bes, h.ile.havuz, h.ile.toplam, h.siz.toplam];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def conv_p(k, g, c):',
        '    return k * k * g * c + c',
        '',
        'vgg = [(64, 2), (128, 2), (256, 3),',
        '       (512, 3), (512, 3)]',
        'c, P = 3, []',
        'for o, adet in vgg:',
        '    for _ in range(adet):',
        '        P.append(conv_p(3, c, o))',
        '        c = o',
        'P += [512 * 7 * 7 * 4096 + 4096,',
        '      4096 * 4096 + 4096,',
        '      4096 * 1000 + 1000]',
        'print(sum(P), P[13] / sum(P))',
        '',
        '# n kez 3 × 3 ya da tek büyük çekirdek',
        'n, c = {yigin:t}, 256',
        'yigin = n * 9 * c * c',
        'tek = (2 * n + 1) ** 2 * c * c',
        'print(yigin, tek, tek / yigin)',
        'v = np.ones(1)',
        'for _ in range(n):',
        '    v = np.convolve(v, np.ones(3))',
        'print(np.outer(v, v).astype(int))',
        '',
        '# Inception 3a, girdi 192 kanal',
        'd = {daralt:t}',
        'kol = [conv_p(1, 192, 64),',
        '       conv_p(1, 192, d)',
        '       + conv_p(3, d, 128),',
        '       conv_p(1, 192, 16)',
        '       + conv_p(5, 16, 32),',
        '       conv_p(1, 192, 32)]',
        'siz = [conv_p(1, 192, 64),',
        '       conv_p(3, 192, 128),',
        '       conv_p(5, 192, 32),',
        '       conv_p(1, 192, 32)]',
        'print(kol, sum(kol))',
        'print(siz, sum(siz))',
        'print(sum(siz) / sum(kol))',
      ],
      isaret: {
        vgg: [6, 7, 8, 9, 10, 11, 12, 16],
        blok: [6, 9, 10, 11],
        alan: [23, 24, 25, 26],
        yigin: [19, 20, 21, 22],
        'yigin-bir': [19, 20, 21, 22],
        'tam-bagli': [13, 14, 15, 16],
        inception: [28],
        kollar: [30, 31, 32, 33, 34, 35],
        birlestir: [40],
        daraltma: [29, 31, 33, 40],
        'daraltma-buyuk': [29, 31, 32, 40],
        karsilastir: [36, 37, 38, 39, 40, 41, 42],
        ozet: [20, 21, 31, 32],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'from torchvision.models import vgg16',
        '',
        'say = lambda m: sum(',
        '    p.numel() for p in m.parameters())',
        'ag = vgg16(weights=None)',
        'fc6 = ag.classifier[0]',
        'print(say(ag), say(fc6) / say(ag))',
        '',
        'n, c = {yigin:t}, 256',
        'yigin = nn.Sequential(*[',
        '    nn.Conv2d(c, c, 3, bias=False)',
        '    for _ in range(n)])',
        'tek = nn.Conv2d(c, c, 2 * n + 1,',
        '                bias=False)',
        'print(say(yigin), say(tek))',
        'x = torch.zeros(1, c, 9, 9)',
        'print(yigin(x).shape, tek(x).shape)',
        '',
        'C, S = nn.Conv2d, nn.Sequential',
        'd = {daralt:t}',
        'k1 = C(192, 64, 1)',
        'k2 = S(C(192, d, 1),',
        '       C(d, 128, 3, padding=1))',
        'k3 = S(C(192, 16, 1),',
        '       C(16, 32, 5, padding=2))',
        'k4 = S(nn.MaxPool2d(3, 1, 1),',
        '       C(192, 32, 1))',
        'kollar = [k1, k2, k3, k4]',
        'x = torch.zeros(1, 192, 28, 28)',
        'y = torch.cat([k(x) for k in',
        '               kollar], 1)',
        'print(y.shape, sum(map(say, kollar)))',
      ],
      isaret: {
        vgg: [3, 7, 9],
        blok: [7],
        alan: [18, 19],
        yigin: [11, 12, 13, 14, 15, 16, 17],
        'yigin-bir': [11, 12, 13, 14, 15, 16, 17],
        'tam-bagli': [8, 9],
        inception: [31],
        kollar: [23, 24, 25, 26, 27, 28, 29],
        birlestir: [32, 33, 34],
        daraltma: [22, 24, 26],
        'daraltma-buyuk': [22, 24, 25],
        karsilastir: [30, 34],
        ozet: [13, 24],
      },
    },
  },
});
