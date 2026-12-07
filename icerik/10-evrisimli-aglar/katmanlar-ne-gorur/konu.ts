import type { StatePatch, Step } from '@root101/cekirdek';
import type { Girdi } from '@/lib/konu.ts';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { girdi, ileri, kanal, KUCUK_ALAN, N, ORNEKLER, ornek, type Ileri, type Tensor } from '@/lib/evrisimli.ts';
import { haritaAdres, haritaYigini, rakamAdres, resimYamasi, yiginSil } from '@/lib/evrisimli-sahnesi.ts';
import { ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Ağ katman katman ne görür: rakam küçük ağın katmanlarından geçer. c1 sekiz 14 × 14 harita, pooling sekiz 7 × 7
// harita, c2 on altı 5 × 5 harita verir; sonra on olasılık. Seçilen katmanın seçilen filtresi için deneme
// kümesindeki 100 rakamda en çok tepki veren parçalar gösterilir: her rakamda haritanın en büyük hücresi bulunur ve
// girdide o hücrenin alıcı alanı kadar bir kare kırpılır. Alan katman katman büyür: 3, 4 ve 8 piksel.
// Varsayılan c2'nin 14. filtresi: en çok tepki verdiği parçalar U biçiminde, iki dikey çizginin altta birleştiği
// yer; 4'lerden ve 0'lardan gelir. Varsayılan rakam 4, bu filtrenin aradığı biçim onda açıkça var.
const VARSAYILAN = { rakam: 4, katman: 2, filtre: 14 } as const;

// Katmanlar: ad, kanal sayısı, harita boyu ve haritadaki bir adımın girdide kaç piksele denk geldiği.
const KATMANLAR = [
  { ad: 'c1', kanal: 8, boy: 14, adim: 1 },
  { ad: 'pool', kanal: 8, boy: 7, adim: 2 },
  { ad: 'c2', kanal: 16, boy: 5, adim: 2 },
] as const;
// Katmanın ReLU'dan sonraki çıktısı: sahnede görünen ve en çok tepkinin arandığı haritalar.
const cikti = (s: Ileri, katman: number): Tensor => [s.r1, s.p1, s.r2][katman]!;

// Çizim ızgarası: 16 × 16, her hücre bir girdi. Hücre 14 piksel, ızgara 224 piksel ve sol görüntünün yerinde.
const HUCRE = 14;
const pikselId = (i: number) => `p${i}`;
const pikselGirdileri = (bayt: readonly number[]): Girdi[] =>
  Array.from({ length: N * N }, (_, i) => ({ id: pikselId(i), min: 0, max: 255, adim: 1, varsayilan: bayt[i] ?? 0, gizli: true }));
const pikselOf = (g: Readonly<Record<string, number>>, varsayilan: readonly number[]): number[] =>
  Array.from({ length: N * N }, (_, i) => Math.min(255, Math.max(0, Math.round(g[pikselId(i)] ?? varsayilan[i] ?? 0))));
const pikselGirdisi = (bayt: readonly number[]): Record<string, number> => Object.fromEntries(bayt.map((v, i) => [pikselId(i), v]));

// Sağ taraf: sekiz harita dört sütun iki satır, on altı harita dört sütun dört satır.
const YIGIN8 = { x: 312, y: 64, boy: 50, aralik: 8, sutun: 4 } as const;
const YIGIN16 = { x: 312, y: 52, boy: 50, aralik: 8, sutun: 4 } as const;
const yiginYeri = (adet: number) => (adet > 8 ? YIGIN16 : YIGIN8);
// En çok tepki veren altı parça: üç sütun iki satır, her biri 64 piksel; altında geldiği rakam.
const PARCA = { boy: 64, adet: 6, sutun: 3, dx: 80, dy: 96, x: 312, y: 60 } as const;
// On olasılık çubuğu.
const CUBUK = { x: 312, y: 56, aralik: 22, uzunluk: 174 } as const;

const iki = (x: number) => Number(x.toFixed(3));

// Deneme kümesindeki 100 rakamın ileri yayılımı bir kez yapılır; en çok tepki veren parçalar bundan seçilir.
let ornekIleri: Ileri[] | null = null;
const ornekler = () => (ornekIleri ??= ORNEKLER.map((b) => ileri(girdi(b))));

// Bir haritanın en büyük değeri ve yeri; eşitlikte ilk hücre, NumPy'ın argmax'ı gibi.
function enBuyukHucre(v: readonly number[]) {
  let yer = 0;
  v.forEach((x, i) => {
    if (x > v[yer]!) yer = i;
  });
  return { deger: v[yer]!, yer };
}

// Girdide alıcı alanın sol üst köşesi: haritadaki hücrenin satırı ve sütunu, katmanın adımıyla çarpılır.
function alanKosesi(katman: number, yer: number) {
  const k = KATMANLAR[katman]!;
  return { satir: Math.floor(yer / k.boy) * k.adim, sutun: (yer % k.boy) * k.adim };
}

const kirp = (bayt: readonly number[], satir: number, sutun: number, alan: number) =>
  Array.from({ length: alan * alan }, (_, i) => bayt[(satir + Math.floor(i / alan)) * N + sutun + (i % alan)] ?? 0);

// Seçilen filtrenin 100 rakamdaki en büyük tepkileri, büyükten küçüğe; eşitlikte önce gelen rakam.
function enCokTepki(katman: number, f: number) {
  return ornekler()
    .map((s, i) => ({ i, ...enBuyukHucre(kanal(cikti(s, katman), f)) }))
    .sort((a, b) => b.deger - a.deger || a.i - b.i)
    .slice(0, PARCA.adet);
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const katman = Math.min(2, Math.max(0, Math.round(g['katman'] ?? VARSAYILAN.katman)));
  const k = KATMANLAR[katman]!;
  // Pooling ve c1'de sekiz kanal var; daha büyük filtre numarası son kanala iner.
  const f = Math.min(k.kanal - 1, Math.max(0, Math.round(g['filtre'] ?? VARSAYILAN.filtre)));
  const bayt = pikselOf(g, ornek(rakam));
  const s = ileri(girdi(bayt));
  const harita = kanal(cikti(s, katman), f);
  const en = enBuyukHucre(harita);
  const alan = KUCUK_ALAN[katman]!;
  const kose = alanKosesi(katman, en.yer);
  const parcalar = enCokTepki(katman, f).map((p) => ({ ...p, rakam: Math.floor(p.i / 10), ...alanKosesi(katman, p.yer) }));
  return {
    rakam,
    katman,
    k,
    f,
    bayt,
    s,
    harita,
    en,
    alan,
    kose,
    parcalar,
    tahmin: s.tahmin,
    guven: s.olasilik[s.tahmin]!,
    aktif: harita.filter((v) => v > 0).length,
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, katman: h.katman, filtre: h.f, katmanAd: h.k.ad, kanal: h.k.kanal, boy: h.k.boy, alan: h.alan };
  const hesap = {
    tahmin: h.tahmin,
    guven: h.guven * 100,
    enBuyuk: h.en.deger,
    aktif: h.aktif,
    hucre: h.k.boy * h.k.boy,
    alanSatir: h.kose.satir,
    alanSutun: h.kose.sutun,
    // En çok tepki veren parçaların kaçı aynı rakamdan: en kalabalık rakam ve sayısı.
    ...cogunluk(h.parcalar.map((p) => p.rakam)),
  };
  const izgara: StatePatch = {
    'izgara-girdi': { x: YER.sol.x, y: YER.sol.y, h: HUCRE, n: N, mod: 'gri', v: h.bayt.map((b) => iki(b / 255)).join(','), dokun: 'p' },
  };
  // Bir katmanın bütün haritaları, ortak ölçekle.
  const yigin = (katman: number): StatePatch => {
    const t = cikti(h.s, katman);
    const k = KATMANLAR[katman]!;
    return haritaYigini('k', Array.from({ length: k.kanal }, (_, i) => kanal(t, i)), k.boy, yiginYeri(k.kanal));
  };
  const yer = yiginYeri(h.k.kanal);
  const secili: StatePatch = {
    'kutu-secili': {
      x: yer.x + (h.f % yer.sutun) * (yer.boy + yer.aralik) - 3,
      y: yer.y + Math.floor(h.f / yer.sutun) * (yer.boy + yer.aralik) - 3,
      w: yer.boy + 6,
      h: yer.boy + 6,
    },
  };
  const cubuklar = (vurgu: number): StatePatch =>
    Object.fromEntries(
      h.s.olasilik.map((p, r) => [`cubuk-${r}`, { x: CUBUK.x, y: CUBUK.y + r * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: p, etiket: String(r), vurgu: r === vurgu ? 1 : 0 }]),
    );
  const cubukSil: StatePatch = Object.fromEntries(Array.from({ length: 10 }, (_, r) => [`cubuk-${r}`, null]));
  const tepki = h.en.deger > 0;
  const olcek = 224 / h.k.boy;
  const enBuyukKatman = Math.max(1e-9, ...cikti(h.s, h.katman).v);
  let parcalar: StatePatch = {};
  h.parcalar.forEach((p, i) => {
    const x = PARCA.x + (i % PARCA.sutun) * PARCA.dx;
    const y = PARCA.y + Math.floor(i / PARCA.sutun) * PARCA.dy;
    parcalar = {
      ...parcalar,
      ...resimYamasi(`parca-${i}`, x, y, PARCA.boy, rakamAdres(kirp(ORNEKLER[p.i]!, p.satir, p.sutun, h.alan), h.alan)),
      // Parçanın geldiği rakam, parçanın altında.
      ...yazi(`parca-${i}`, x + PARCA.boy / 2, String(p.rakam), y + PARCA.boy + 20),
    };
  });
  const steps: Step[] = [
    { id: 'girdi', duration: 800, patch: { ...izgara, ...yazi('sol', ORTA.sol, 'girdi') } },
    { id: 'c1', duration: 1000, patch: { ...yigin(0), ...yazi('sag', ORTA.sag, 'c1') } },
    { id: 'pool', duration: 1000, patch: { ...yigin(1), ...yazi('sag', ORTA.sag, 'pool') } },
    { id: 'c2', duration: 1000, patch: { ...yigin(2), ...yazi('sag', ORTA.sag, 'c2') } },
    {
      id: h.tahmin === h.rakam ? 'tahmin' : 'tahmin-farkli',
      duration: 1000,
      patch: { ...yiginSil('k', 16), ...cubuklar(h.tahmin), ...yazi('sag', ORTA.sag, 'olasilik'), ...yazi('alt', ORTA.sag, 'tahmin', YER.altY) },
    },
    { id: 'secim', duration: 1000, patch: { ...cubukSil, 'yazi-alt': null, ...yigin(h.katman), ...secili, ...yazi('sag', ORTA.sag, 'secim') } },
    {
      id: tepki ? 'alan' : 'alan-yok',
      duration: 1100,
      patch: {
        ...yiginSil('k', 16),
        'kutu-secili': null,
        ...resimYamasi('harita', YER.sag.x, YER.sag.y, 224, haritaAdres(h.harita, h.k.boy, h.k.boy, enBuyukKatman)),
        ...yazi('sag', ORTA.sag, 'harita'),
        ...(tepki
          ? {
              'kutu-hucre': { x: YER.sag.x + (h.en.yer % h.k.boy) * olcek, y: YER.sag.y + Math.floor(h.en.yer / h.k.boy) * olcek, w: olcek, h: olcek },
              'kutu-alan': { x: YER.sol.x + h.kose.sutun * HUCRE, y: YER.sol.y + h.kose.satir * HUCRE, w: h.alan * HUCRE, h: h.alan * HUCRE },
              ...yazi('alt', ORTA.sag, 'alan', YER.altY),
            }
          : {}),
      },
    },
    {
      id: 'parcalar',
      duration: 1200,
      patch: { 'resim-harita': null, 'kutu-hucre': null, 'yazi-alt': null, ...parcalar, ...yazi('sag', ORTA.sag, 'parcalar') },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

// En sık geçen rakam ve kaç kez geçtiği; eşitlikte küçük rakam.
function cogunluk(rakamlar: readonly number[]) {
  const sayi = Array<number>(10).fill(0);
  for (const r of rakamlar) sayi[r]!++;
  const enSik = sayi.indexOf(Math.max(...sayi));
  return { enSik, enSikSayi: sayi[enSik]! };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'katmanlar-ne-gorur',
  sira: 5,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/pooling', 'evrisimli-aglar/kanallar'],
  ilgili: ['evrisimli-aglar/evrisim-katmani', 'evrisimli-aglar/lenet-alexnet', 'sinir-agi/kendin-ciz'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'katman', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.katman },
    { id: 'filtre', min: 0, max: 15, adim: 1, varsayilan: VARSAYILAN.filtre },
    ...pikselGirdileri(ornek(VARSAYILAN.rakam)),
  ],
  // Çiz kalemi hücreye kalemin tam üstünü, 255'i yazar; Sil kalemi boşaltır.
  kalemler: ['ciz', 'sil'],
  boya: (hedef, kalem) => {
    const p = /^p(\d+)$/.exec(hedef);
    return p ? { [pikselId(Number(p[1]))]: kalem === 'sil' ? 0 : 255 } : {};
  },
  // Rakam değişince ızgara deneme kümesindeki o rakamın örneğine döner.
  uyarla: (eski, yeni) => (yeni['rakam'] !== eski['rakam'] ? { ...yeni, ...pikselGirdisi(ornek(Math.min(9, Math.max(0, Math.round(yeni['rakam'] ?? VARSAYILAN.rakam))))) } : { ...yeni }),
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.tahmin, h.guven, h.en.deger, h.en.yer, ...h.parcalar.map((p) => p.i), ...h.parcalar.map((p) => p.deger)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'w1 = np.reshape(W1, (8, 1, 3, 3))',
        'w2 = np.reshape(W2, (16, 8, 3, 3))',
        'wf = np.reshape(WF, (10, 400))',
        '',
        'def conv(x, w, b):',
        '    m = x.shape[1] - 2',
        '    h = np.zeros((len(b), m, m))',
        '    for i in range(m):',
        '        for j in range(m):',
        '            p = x[:, i:i + 3, j:j + 3]',
        '            h[:, i, j] = (w * p).sum(',
        '                axis=(1, 2, 3)) + b',
        '    return np.maximum(h, 0)',
        '',
        'def pool(a):',
        '    c, n, _ = a.shape',
        '    m = n // 2',
        '    a = a.reshape(c, m, 2, m, 2)',
        '    return a.max(axis=(2, 4))',
        '',
        'def ileri(x):',
        '    a1 = conv(x[None], w1, B1)',
        '    p1 = pool(a1)',
        '    a2 = conv(p1, w2, B2)',
        '    z = wf @ a2.ravel() + BF',
        '    e = np.exp(z - z.max())',
        '    return a1, p1, a2, e / e.sum()',
        '',
        'x = np.array(rakam({rakam:t})) / 255',
        'a1, p1, a2, p = ileri(x)',
        'print(a1.shape, p1.shape, a2.shape)',
        'print(p.argmax(), p.max())',
        'L, f = {katman:t}, {filtre:t}',
        'A, S = [3, 4, 8][L], [1, 2, 2][L]',
        'en = []',
        'for r in range(10):',
        '    for k in range(10):',
        '        x = np.array(rakam(r, k))',
        '        h = ileri(x / 255)[L][f]',
        '        i = h.argmax()',
        '        y, s = divmod(i, h.shape[1])',
        '        en.append((h.max(), r, k,',
        '                   y * S, s * S))',
        'en.sort(key=lambda t: -t[0])',
        'for v, r, k, y, s in en[:6]:',
        '    x = np.array(rakam(r, k))',
        '    print(r, v)',
        '    print(x[y:y + A, s:s + A])',
      ],
      isaret: {
        girdi: [31],
        c1: [7, 8, 9, 10, 11, 12, 13, 14, 15, 24],
        pool: [17, 18, 19, 20, 21, 25],
        c2: [26, 33],
        tahmin: [27, 28, 29, 34],
        'tahmin-farkli': [27, 28, 29, 34],
        secim: [35, 41],
        alan: [36, 42, 43],
        'alan-yok': [41, 42],
        parcalar: [37, 38, 39, 44, 45, 46, 47, 48, 49, 50],
        ozet: [23, 24, 25, 26, 27],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        '',
        'torch.set_default_dtype(torch.float64)',
        'c1 = nn.Conv2d(1, 8, 3)',
        'c2 = nn.Conv2d(8, 16, 3)',
        'fc = nn.Linear(400, 10)',
        'T = torch.tensor',
        'with torch.no_grad():',
        '    for m, w, b in ((c1, W1, B1),',
        '                    (c2, W2, B2),',
        '                    (fc, WF, BF)):',
        '        m.weight.copy_(',
        '            T(w).view_as(m.weight))',
        '        m.bias.copy_(T(b))',
        '',
        'x = T(rakam({rakam:t})) / 255',
        'x = x.view(1, 1, 16, 16)',
        'a1 = torch.relu(c1(x))',
        'p1 = nn.MaxPool2d(2)(a1)',
        'a2 = torch.relu(c2(p1))',
        'z = fc(a2.flatten(1))',
        'p = torch.softmax(z, 1)',
        'print(a1.shape, p1.shape, a2.shape)',
        'print(p.argmax().item())',
        'L, f = {katman:t}, {filtre:t}',
        'h = [a1, p1, a2][L][0, f]',
        'print(h.max().item())',
        'print(h.argmax().item())',
      ],
      isaret: {
        girdi: [17, 18],
        c1: [5, 19],
        pool: [20],
        c2: [6, 21, 24],
        tahmin: [7, 22, 23, 25],
        'tahmin-farkli': [7, 22, 23, 25],
        secim: [26, 27],
        alan: [28, 29],
        'alan-yok': [28],
        parcalar: [26, 27, 28, 29],
        ozet: [19, 20, 21, 22],
      },
    },
  },
});
