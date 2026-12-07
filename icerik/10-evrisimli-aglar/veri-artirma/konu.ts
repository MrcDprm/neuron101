import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { kaydir, ornek } from '@/lib/evrisimli.ts';
import VERI from '@/lib/evrisimli-veri.json';
import { afinUygula, bayt, donmeMatrisi, gaussGurultu, mulberry32, type Resim } from '@/lib/goruntu.ts';
import { rakamAdres, resimYamasi } from '@/lib/evrisimli-sahnesi.ts';
import { histogramYamasi, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Veri artırma: eğitim görüntüsünü etiketi değişmeyecek biçimde bozup ağa yeni örnek gibi göstermek. Aynı 2
// rakamı kaydırılır, döndürülür, küçültülür, gürültülenir ve yatay çevrilir. Döndürme ve ölçekleme 9. ünitenin
// warpAffine hesabıdır, merkez rakamın kutusunun ortasıdır. Çevirme rakamda yanlıştır: ters 2, 2 değildir.
// Sonda betikte eğitilmiş iki ağın döndürülmüş deneme rakamlarındaki doğruluğu: biri rastgele döndürmeyle
// artırılmış veride, öteki artırmasız eğitildi.
const VARSAYILAN = { donusum: 1, siddet: 3 } as const;
const DONUSUMLER = ['kaydirma', 'dondurme', 'olcekleme', 'gurultu', 'cevirme'] as const;
type Donusum = (typeof DONUSUMLER)[number];
const N = 16;
const RAKAM = ornek(2, 0);
const TOHUM = 7;

const resim = (v: readonly number[]): Resim => ({ n: N, m: N, v });

// Rakamın kutusunun ortası: sıfırdan büyük piksellerin en küçük ve en büyük satırı, sütunu.
function kutuOrtasi(b: readonly number[]) {
  const dolu = b.flatMap((v, i) => (v > 0 ? [i] : []));
  const sutun = dolu.map((i) => i % N);
  const satir = dolu.map((i) => Math.floor(i / N));
  return { cx: (Math.min(...sutun) + Math.max(...sutun)) / 2, cy: (Math.min(...satir) + Math.max(...satir)) / 2 };
}
const { cx: CX, cy: CY } = kutuOrtasi(RAKAM);

// Bir dönüşüm: kaydırma ve gürültü bayt, döndürme ve ölçekleme ondalıklı değer verir. Sahnede yuvarlanıp çizilir.
function donustur(b: readonly number[], tur: Donusum, p: { dx?: number; dy?: number; aci?: number; olcek?: number; sigma?: number; tohum?: number }): number[] {
  switch (tur) {
    case 'kaydirma':
      return kaydir(b, p.dx ?? 0, p.dy ?? 0);
    case 'dondurme':
      return [...afinUygula(resim(b), donmeMatrisi(CX, CY, p.aci ?? 0, 1), 'dogrusal').v];
    case 'olcekleme':
      return [...afinUygula(resim(b), donmeMatrisi(CX, CY, 0, p.olcek ?? 1), 'dogrusal').v];
    case 'gurultu':
      return [...gaussGurultu(resim(b), p.sigma ?? 0, p.tohum ?? TOHUM).v];
    case 'cevirme':
      return b.map((_, i) => b[Math.floor(i / N) * N + (N - 1 - (i % N))]!);
  }
}

const toplam = (v: readonly number[]) => v.reduce((t, x) => t + x, 0);

export function hesapla(g: Readonly<Record<string, number>>) {
  const d = Math.min(DONUSUMLER.length - 1, Math.max(0, Math.round(g['donusum'] ?? VARSAYILAN.donusum)));
  const siddet = Math.min(4, Math.max(1, Math.round(g['siddet'] ?? VARSAYILAN.siddet)));
  const tur = DONUSUMLER[d]!;
  // Şiddet her dönüşümde ayrı bir büyüklüğe karşılık gelir: piksel, derece, ölçek, gürültünün standart sapması.
  const p = { dx: -siddet, aci: 10 * siddet, olcek: 1 - siddet / 10, sigma: 15 * siddet };
  const hepsi = DONUSUMLER.map((t) => donustur(RAKAM, t, p));
  const sonuc = hepsi[d]!;
  const aciSira = VERI.acilar.indexOf(p.aci);
  return {
    d,
    tur,
    siddet,
    ...p,
    hepsi,
    sonuc,
    murekkep: toplam(sonuc) / 255,
    ozgun: toplam(RAKAM) / 255,
    aciSira,
    artirmasiz: VERI.aciDogruluk.artirmasiz[aciSira]!,
    artirmali: VERI.aciDogruluk.artirmali[aciSira]!,
  };
}

// Eğitimde her epok başka bir rastgele kopya görülür: seçili dönüşümün şiddete kadar rastgele dört örneği.
function kopyalar(tur: Donusum, siddet: number): number[][] {
  const sayi = mulberry32(11);
  const isaretli = () => 2 * sayi() - 1;
  return Array.from({ length: 4 }, (_, k) => {
    const u = isaretli();
    const v = isaretli();
    return donustur(RAKAM, tur, {
      dx: Math.round(u * siddet),
      dy: Math.round(v * Math.min(siddet, 2)),
      aci: 10 * siddet * u,
      olcek: 1 - (siddet / 10) * Math.abs(u),
      sigma: 15 * siddet,
      tohum: TOHUM + k,
    }).map(bayt);
  }).map((v, k) => (tur === 'cevirme' && k % 2 === 0 ? RAKAM.slice() : v));
}

// Yan yana küçük resimler: özgün ve beş dönüşüm.
const KUCUK = { y: 104, boy: 80, aralik: 12 } as const;
const kucukX = (i: number) => (560 - (6 * KUCUK.boy + 5 * KUCUK.aralik)) / 2 + i * (KUCUK.boy + KUCUK.aralik);
const KUCUK_ETIKET = ['tOzgun', 'tKaydirma', 'tDondurme', 'tOlcekleme', 'tGurultu', 'tCevirme'] as const;
const kucukSil: StatePatch = Object.fromEntries(KUCUK_ETIKET.flatMap((_, i) => [[`resim-k${i}`, null], [`yazi-k${i}`, null]]));

// Kopyaların 2 × 2 ızgarası sağda.
const KOPYA = { boy: 104, aralik: 16 } as const;
const kopyaYeri = (k: number) => ({ x: YER.sag.x + (k % 2) * (KOPYA.boy + KOPYA.aralik), y: YER.sag.y + Math.floor(k / 2) * (KOPYA.boy + KOPYA.aralik) });

// Doğruluk grafiği: dokuz açı, -40'tan 40'a. Çubuk yok; kırmızı eğri artırmalı, kesikli mavi eğri artırmasız ağ.
const GRAFIK = { x: 60, y: 70, w: 440, h: 170 } as const;
const noktaX = (i: number) => GRAFIK.x + ((i + 0.5) * GRAFIK.w) / VERI.acilar.length;

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { siddet: h.siddet, aci: h.aci, olcek: h.olcek, sigma: h.sigma };
  const hesap = {
    murekkep: h.murekkep,
    ozgun: h.ozgun,
    artirmasizYuzde: 100 * h.artirmasiz,
    artirmaliYuzde: 100 * h.artirmali,
    sifirdakiYuzde: 100 * VERI.aciDogruluk.artirmasiz[VERI.acilar.indexOf(0)]!,
    sifirdakiArtirmali: 100 * VERI.aciDogruluk.artirmali[VERI.acilar.indexOf(0)]!,
    kirkArtirmasiz: 100 * VERI.aciDogruluk.artirmasiz[VERI.acilar.length - 1]!,
    kirkArtirmali: 100 * VERI.aciDogruluk.artirmali[VERI.acilar.length - 1]!,
  };
  const sonucBayt = h.sonuc.map(bayt);
  const grafik = (esik: number) => {
    const p = histogramYamasi('aci', VERI.acilar.map(() => 0), { yer: GRAFIK, esik, cizgi: VERI.aciDogruluk.artirmali });
    return { 'histogram-aci': { ...p['histogram-aci'], cizgi2: VERI.aciDogruluk.artirmasiz.map((v) => Number(v.toFixed(3))).join(',') } };
  };
  const kopya = kopyalar(h.tur, h.siddet);
  const steps: Step[] = [
    {
      id: 'rakam',
      duration: 800,
      patch: { ...resimYamasi('sol', YER.sol.x, YER.sol.y, 224, rakamAdres(RAKAM)), ...yazi('sol', ORTA.sol, 'ozgun'), ...yazi('solAlt', ORTA.sol, 'etiket', 300) },
    },
    {
      id: h.tur,
      duration: 1000,
      patch: {
        ...resimYamasi('sag', YER.sag.x, YER.sag.y, 224, rakamAdres(sonucBayt)),
        ...yazi('sag', ORTA.sag, `${h.tur}Et`),
        ...yazi('sagAlt', ORTA.sag, h.tur === 'cevirme' ? 'etiketSoru' : 'etiket', 300),
      },
    },
    {
      id: 'yan-yana',
      duration: 1100,
      patch: {
        'resim-sol': null,
        'resim-sag': null,
        'yazi-sol': null,
        'yazi-sag': null,
        'yazi-solAlt': null,
        'yazi-sagAlt': null,
        ...Object.fromEntries(
          [RAKAM, ...h.hepsi.map((v) => v.map(bayt))].flatMap((v, i) => [
            ...Object.entries(resimYamasi(`k${i}`, kucukX(i), KUCUK.y, KUCUK.boy, rakamAdres(v))),
            ...Object.entries(yazi(`k${i}`, kucukX(i) + KUCUK.boy / 2, KUCUK_ETIKET[i]!, KUCUK.y + KUCUK.boy + 30)),
          ]),
        ),
        'kutu-secili': { x: kucukX(h.d + 1) - 5, y: KUCUK.y - 5, w: KUCUK.boy + 10, h: KUCUK.boy + 10 },
        ...yazi('baslik', 280, 'yanYana'),
      },
    },
    {
      id: 'kopya',
      duration: 1100,
      patch: {
        ...kucukSil,
        'kutu-secili': null,
        'yazi-baslik': null,
        ...resimYamasi('sol', YER.sol.x, YER.sol.y, 224, rakamAdres(RAKAM)),
        ...yazi('sol', ORTA.sol, 'ozgun'),
        ...Object.fromEntries(kopya.flatMap((v, k) => Object.entries(resimYamasi(`kopya${k}`, kopyaYeri(k).x, kopyaYeri(k).y, KOPYA.boy, rakamAdres(v))))),
        ...yazi('sag', ORTA.sag, 'kopya'),
      },
    },
    {
      id: 'egri',
      duration: 1200,
      patch: {
        'resim-sol': null,
        'yazi-sol': null,
        ...Object.fromEntries(kopya.map((_, k) => [`resim-kopya${k}`, null])),
        'yazi-sag': null,
        ...grafik(-1),
        ...Object.fromEntries(
          VERI.acilar.flatMap((a, i) => (i % 2 === 0 ? Object.entries(yazi(`x${i}`, noktaX(i), String(a).replace('-', '−'), GRAFIK.y + GRAFIK.h + 22)) : [])),
        ),
        ...yazi('y1', 44, '1', GRAFIK.y + 6),
        ...yazi('y0', 44, '0', GRAFIK.y + GRAFIK.h + 6),
        ...yazi('baslik', 280, 'egri'),
        ...yazi('lejant', 280, 'lejant', 300),
      },
    },
    { id: 'fark', duration: 1100, patch: { ...grafik(h.aciSira), ...yazi('fark', 280, 'fark', 324) } },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'veri-artirma',
  sira: 10,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/pooling', 'goruntu-isleme/geometrik-donusum'],
  ilgili: ['derin-egitim/dropout', 'derin-egitim/duzenlilestirme', 'evrisimli-aglar/lenet-alexnet'],
  girdiler: [
    { id: 'donusum', min: 0, max: DONUSUMLER.length - 1, adim: 1, varsayilan: VARSAYILAN.donusum },
    { id: 'siddet', min: 1, max: 4, adim: 1, varsayilan: VARSAYILAN.siddet },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.murekkep, h.ozgun, h.artirmasiz, h.artirmali];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'x = np.array(rakam(2), float)',
        's = {siddet:t}',
        'k = np.zeros_like(x)',
        'k[:, :16 - s] = x[:, s:]',
        'c = x[:, ::-1]',
        'rng = np.random.default_rng(7)',
        'z = rng.normal(0, 15 * s, x.shape)',
        'g = np.clip(np.round(x + z), 0, 255)',
        '',
        'def afin(x, aci, olcek, u, v):',
        '    a = np.radians(aci)',
        '    al = np.cos(a) * olcek',
        '    be = np.sin(a) * olcek',
        '    t1 = (1 - al) * u - be * v',
        '    t2 = be * u + (1 - al) * v',
        '    M = np.array([[al, be, t1],',
        '        [-be, al, t2], [0, 0, 1]])',
        '    iM = np.linalg.inv(M)[:2]',
        '    yy, xx = np.mgrid[0:16, 0:16]',
        '    p = np.stack([xx, yy, xx * 0 + 1])',
        '    sx, sy = np.tensordot(iM, p, 1)',
        '    sx = np.round(sx * 32) / 32',
        '    sy = np.round(sy * 32) / 32',
        '    x0 = np.floor(sx).astype(int)',
        '    y0 = np.floor(sy).astype(int)',
        '    tx, ty = sx - x0, sy - y0',
        '    P = np.pad(x, 1)',
        '    def d(i, j):',
        '        i = np.clip(i + 1, 0, 17)',
        '        j = np.clip(j + 1, 0, 17)',
        '        return P[i, j]',
        '    a = d(y0, x0) * (1 - tx)',
        '    a += d(y0, x0 + 1) * tx',
        '    b = d(y0 + 1, x0) * (1 - tx)',
        '    b += d(y0 + 1, x0 + 1) * tx',
        '    return a * (1 - ty) + b * ty',
        '',
        'ys, xs = np.nonzero(x)',
        'u = (xs.min() + xs.max()) / 2',
        'v = (ys.min() + ys.max()) / 2',
        'r = afin(x, 10 * s, 1, u, v)',
        'o = afin(x, 0, 1 - s / 10, u, v)',
        'for t in (k, r, o, g, c):',
        '    print(round(t.sum() / 255, 2))',
      ],
      isaret: {
        rakam: [3],
        kaydirma: [4, 5, 6],
        dondurme: [4, 12, 13, 14, 15, 16, 17, 18, 19, 43],
        olcekleme: [4, 14, 15, 44],
        gurultu: [4, 8, 9, 10],
        cevirme: [7],
        'yan-yana': [45, 46],
        kopya: [8, 9],
        egri: [43],
        fark: [43],
        ozet: [6, 43, 44],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torchvision.transforms import v2',
        '',
        'torch.set_default_dtype(torch.float64)',
        'F = v2.functional',
        'BL = v2.InterpolationMode.BILINEAR',
        'x = torch.tensor(rakam(2)) / 255',
        'x = x.reshape(1, 16, 16)',
        's = {siddet:t}',
        'k = torch.zeros_like(x)',
        'k[..., :16 - s] = x[..., s:]',
        'c = F.horizontal_flip(x)',
        'sg = 15 * s / 255',
        'g = F.gaussian_noise(x, sigma=sg)',
        'ys, xs = torch.nonzero(x[0]).T',
        'u = (xs.min() + xs.max()).item() / 2',
        'v = (ys.min() + ys.max()).item() / 2',
        'c0 = [u + 0.5, v + 0.5]',
        'r = F.rotate(x, 10 * s, BL, center=c0)',
        'o = F.affine(x, 0, [0, 0], 1 - s / 10,',
        '             [0, 0], BL, center=c0)',
        'for t in (k, r, o, g, c):',
        '    print(round(t.sum().item(), 2))',
        '',
        'artir = v2.Compose([',
        '    v2.RandomAffine(degrees=10 * s),',
        '    v2.GaussianNoise(sigma=sg)])',
        'for _ in range(4):',
        '    y = artir(x)',
        '    print(round(y.sum().item(), 2))',
      ],
      isaret: {
        rakam: [7, 8],
        kaydirma: [9, 10, 11],
        dondurme: [15, 16, 17, 18, 19],
        olcekleme: [18, 20, 21],
        gurultu: [13, 14],
        cevirme: [12],
        'yan-yana': [22, 23],
        kopya: [25, 26, 27, 28, 29, 30],
        egri: [25, 26],
        fark: [26],
        ozet: [25, 26, 27],
      },
    },
  },
});
