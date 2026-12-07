import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { agiHesapla, ALEXNET, LENET, toplamParametre, type Ag, type AsamaSonucu } from '@/lib/mimari.ts';
import { mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import { YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import VERI from '@/lib/evrisimli-veri.json';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// LeNet ve AlexNet: iki ünlü ağın mimari şeridi. Her aşama bir blok; vurgulanan bloğun çıktı şekli ve parametre
// sayısı altında yazar. Arada bizim küçük ağımız LeNet'in küçük bir akrabası olarak çizilir ve ortalanmamış
// rakamlardaki doğruluğu 5. ünitedeki gibi tam bağlı bir ağınkiyle karşılaştırılır. Sonra AlexNet: parametrelerinin
// çoğu son üç tam bağlı katmanda.
// Varsayılan LeNet'in C5'i: 5 × 5 haritaya 5 × 5 evrişim, çıktısı 120 × 1 × 1; LeNet'in parametrelerinin çoğu
// buradadır ve AlexNet'teki tam bağlı katmanların ağırlığına giden yolu gösterir.
const VARSAYILAN = { ag: 0, katman: 5 } as const;

// Bizim küçük ağımız mimari tanımıyla: conv 3 × 3 × 8, max pooling 2, conv 3 × 3 × 16, tam bağlı 400 → 10.
const KUCUK: Ag = {
  ad: 'küçük',
  girdi: [1, 16, 16],
  asamalar: [
    { ad: 'conv1', katmanlar: [{ tur: 'conv', k: 3, cikis: 8 }, { tur: 'relu' }] },
    { ad: 'pool', katmanlar: [{ tur: 'pool', k: 2, s: 2, yontem: 'max' }] },
    { ad: 'conv2', katmanlar: [{ tur: 'conv', k: 3, cikis: 16 }, { tur: 'relu' }] },
    { ad: 'fc', katmanlar: [{ tur: 'fc', cikis: 10 }] },
  ],
};
const AGLAR = [LENET, ALEXNET] as const;

// Şeridin blokları: başta girdi, sonra her aşama. Bloğun türü aşamanın ilk katmanından gelir.
function bloklar(ag: Ag): { asamalar: AsamaSonucu[]; turler: TensorTuru[] } {
  const asamalar = [{ ad: 'girdi', sekil: ag.girdi, parametre: 0 }, ...agiHesapla(ag)];
  const turler: TensorTuru[] = [
    'girdi',
    ...ag.asamalar.map((a): TensorTuru => {
      const t = a.katmanlar[0]?.tur;
      return t === 'conv' ? 'conv' : t === 'fc' ? 'fc' : 'pool';
    }),
  ];
  return { asamalar, turler };
}

// Şeritler: ana ağ üstte, küçük ağ altta. Küçük ağın blokları ayrı adla yazılır ki ana şeridin üstüne yazmasın.
const SERIT = { x: 24, y: 64, w: 512, h: 110 } as const;
const ALT_SERIT = { x: 104, y: 214, w: 352, h: 56 } as const;
const ORTA_X = 280;
// Vurgulanan bloğun şekli ve parametresi şeridin altında, iki satır.
const SATIR1 = 204;
const SATIR2 = 228;
// Doğruluk karşılaştırması: iki çubuk, üstlerinde açıklama.
const CUBUK = { x: 105, uzunluk: 300, y1: 120, y2: 190 } as const;

const seritSil = (adet: number, onek = 'tensor-'): StatePatch => Object.fromEntries(Array.from({ length: adet }, (_, i) => [`${onek}${i}`, null]));
function yenidenAdlandir(patch: StatePatch, onek: string): StatePatch {
  return Object.fromEntries(Object.entries(patch).map(([id, v]) => [id.replace(/^tensor-/, onek), v]));
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const agNo = Math.min(1, Math.max(0, Math.round(g['ag'] ?? VARSAYILAN.ag)));
  const ag = AGLAR[agNo]!;
  const b = bloklar(ag);
  const katman = Math.min(b.asamalar.length - 1, Math.max(0, Math.round(g['katman'] ?? VARSAYILAN.katman)));
  const secili = b.asamalar[katman]!;
  const toplam = toplamParametre(ag);
  const alex = bloklar(ALEXNET);
  const alexToplam = toplamParametre(ALEXNET);
  // Tam bağlı katmanların payı: AlexNet'te fc6, fc7, fc8.
  const fcParametre = alex.asamalar.filter((_, i) => alex.turler[i] === 'fc').reduce((t, a) => t + a.parametre, 0);
  return {
    agNo,
    ag,
    katman,
    secili,
    tur: b.turler[katman]!,
    toplam,
    lenetToplam: toplamParametre(LENET),
    alexToplam,
    fcParametre,
    fcOran: (100 * fcParametre) / alexToplam,
    kucukToplam: toplamParametre(KUCUK),
    anaDogruluk: VERI.anaDogruluk,
    tamBagliDogruluk: VERI.tamBagliDogruluk,
    tamBagliParametre: VERI.tamBagliParametre,
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const [c, hh, w] = h.secili.sekil;
  const deger = { ag: h.agNo, katman: h.katman, kAd: h.secili.ad, kc: c, kh: hh, kw: w };
  const hesap = {
    kp: h.secili.parametre,
    kOran: (100 * h.secili.parametre) / h.toplam,
    toplam: h.toplam,
    lenetToplam: h.lenetToplam,
    alexToplam: h.alexToplam,
    fcParametre: h.fcParametre,
    fcOran: h.fcOran,
    kucukToplam: h.kucukToplam,
    anaYuzde: h.anaDogruluk * 100,
    tamYuzde: h.tamBagliDogruluk * 100,
    tamParametre: h.tamBagliParametre,
    parametreKat: h.tamBagliParametre / h.kucukToplam,
  };
  const lenet = bloklar(LENET);
  const alex = bloklar(ALEXNET);
  const serit = (ag: Ag, vurgu = -1) => {
    const b = bloklar(ag);
    return mimariSeridi(b.asamalar, b.turler, SERIT, vurgu);
  };
  // Vurgulanan bloğun etiketi: girdide ve tam bağlı katmanda farklı biçim.
  const sekilEtiketi = h.katman === 0 ? 'kGirdi' : h.tur === 'fc' ? (h.secili.ad === 'cikis' ? 'kCikis' : 'kFc') : 'kSekil';
  const katmanAdimi: Step = {
    id: h.katman === 0 ? 'katman-girdi' : 'katman',
    duration: 1100,
    patch: { ...serit(h.ag, h.katman), ...yazi('k1', ORTA_X, sekilEtiketi, SATIR1), ...yazi('k2', ORTA_X, 'kParametre', SATIR2) },
  };
  // AlexNet'in tam bağlı blokları: kutu en soldakinden en sağdakine uzanır.
  const alexSerit = serit(ALEXNET);
  const fcIndis = alex.turler.flatMap((t, i) => (t === 'fc' ? [i] : []));
  const ilk = alexSerit[`tensor-${fcIndis[0]!}`]!;
  const son = alexSerit[`tensor-${fcIndis[fcIndis.length - 1]!}`]!;
  const fcKutu = {
    x: Number(ilk['x']) - 5,
    y: SERIT.y - 5,
    w: Number(son['x']) + Number(son['w']) - Number(ilk['x']) + 10,
    h: SERIT.h + 10,
  };
  const kucuk = bloklar(KUCUK);
  const steps: Step[] = [
    { id: 'lenet', duration: 1000, patch: { ...serit(LENET), ...yazi('baslik', ORTA_X, 'lenet'), ...yazi('toplam', ORTA_X, 'lenetToplam', YER.altY) } },
    ...(h.agNo === 0 ? [katmanAdimi] : []),
    {
      id: 'kucuk',
      duration: 1000,
      patch: {
        ...serit(LENET),
        'yazi-k1': null,
        'yazi-k2': null,
        ...yenidenAdlandir(mimariSeridi(kucuk.asamalar, kucuk.turler, ALT_SERIT), 'tensor-k'),
        ...yazi('toplam', ORTA_X, 'kucukToplam', YER.altY),
      },
    },
    {
      id: 'karsilastirma',
      duration: 1200,
      patch: {
        ...seritSil(lenet.asamalar.length),
        ...seritSil(kucuk.asamalar.length, 'tensor-k'),
        ...yazi('baslik', ORTA_X, 'dogruluk'),
        ...yazi('evrisimli', ORTA_X, 'evrisimli', CUBUK.y1 - 12),
        'cubuk-evrisimli': { x: CUBUK.x, y: CUBUK.y1, uzunluk: CUBUK.uzunluk, deger: h.anaDogruluk, etiket: '', vurgu: 1 },
        ...yazi('tam', ORTA_X, 'tamBagli', CUBUK.y2 - 12),
        'cubuk-tam': { x: CUBUK.x, y: CUBUK.y2, uzunluk: CUBUK.uzunluk, deger: h.tamBagliDogruluk, etiket: '', vurgu: 0 },
        ...yazi('toplam', ORTA_X, 'deneme', YER.altY),
      },
    },
    {
      id: 'alexnet',
      duration: 1100,
      patch: {
        'yazi-evrisimli': null,
        'yazi-tam': null,
        'cubuk-evrisimli': null,
        'cubuk-tam': null,
        ...alexSerit,
        ...yazi('baslik', ORTA_X, 'alexnet'),
        ...yazi('toplam', ORTA_X, 'alexToplam', YER.altY),
      },
    },
    ...(h.agNo === 1 ? [katmanAdimi] : []),
    {
      id: 'tam-bagli',
      duration: 1100,
      patch: { ...alexSerit, 'kutu-fc': fcKutu, ...yazi('k1', ORTA_X, 'fcOran', SATIR1), ...yazi('k2', ORTA_X, 'fcParametre', SATIR2) },
    },
    {
      id: 'fikirler',
      duration: 1100,
      patch: { 'kutu-fc': null, 'yazi-k1': null, 'yazi-k2': null, ...yazi('relu', 120, 'relu', SATIR1 + 12), ...yazi('dropout', ORTA_X, 'dropout', SATIR1 + 12), ...yazi('artirma', 440, 'artirma', SATIR1 + 12) },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'lenet-alexnet',
  sira: 6,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/pooling', 'evrisimli-aglar/katmanlar-ne-gorur'],
  ilgili: ['sinir-agi/rakam-tanima', 'derin-egitim/dropout', 'evrisimli-aglar/veri-artirma', 'evrisimli-aglar/vgg-inception'],
  girdiler: [
    { id: 'ag', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.ag },
    { id: 'katman', min: 0, max: 11, adim: 1, varsayilan: VARSAYILAN.katman },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.toplam, ...h.secili.sekil, h.secili.parametre, h.lenetToplam, h.alexToplam, h.fcParametre, h.kucukToplam];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        '# ad, tür, k, kanal, stride, dolgu',
        'LENET = (1, 32), [',
        '    ("C1", "c", 5, 6, 1, 0),',
        '    ("S2", "p", 2, 0, 2, 0),',
        '    ("C3", "c", 5, 16, 1, 0),',
        '    ("S4", "p", 2, 0, 2, 0),',
        '    ("C5", "c", 5, 120, 1, 0),',
        '    ("F6", "f", 0, 84, 0, 0),',
        '    ("cikis", "f", 0, 10, 0, 0)]',
        'ALEX = (3, 224), [',
        '    ("conv1", "c", 11, 64, 4, 2),',
        '    ("pool1", "p", 3, 0, 2, 0),',
        '    ("conv2", "c", 5, 192, 1, 2),',
        '    ("pool2", "p", 3, 0, 2, 0),',
        '    ("conv3", "c", 3, 384, 1, 1),',
        '    ("conv4", "c", 3, 256, 1, 1),',
        '    ("conv5", "c", 3, 256, 1, 1),',
        '    ("pool5", "p", 3, 0, 2, 0),',
        '    ("fc6", "f", 0, 4096, 0, 0),',
        '    ("fc7", "f", 0, 4096, 0, 0),',
        '    ("fc8", "f", 0, 1000, 0, 0)]',
        '',
        '(c, n), kat = [LENET, ALEX][{ag:t}]',
        'P = []',
        'for ad, t, k, o, s, p in kat:',
        '    w = 0',
        '    if t == "c":',
        '        w = k * k * c * o + o',
        '        c = o',
        '    if t == "f":',
        '        w = c * n * n * o + o',
        '        c, n = o, 1',
        '    else:',
        '        n = (n + 2 * p - k) // s + 1',
        '    P.append(w)',
        '    print(ad, (c, n, n), w)',
        'P = np.array(P)',
        'fc = np.array([t == "f" for',
        '               _, t, *_ in kat])',
        'print(P.sum())',
        'print(P[fc].sum() / P.sum())',
      ],
      isaret: {
        lenet: [4, 5, 6, 7, 8, 9, 10, 11],
        katman: [27, 30, 33, 36, 38],
        'katman-girdi': [25],
        kucuk: [5, 6, 7, 9],
        karsilastirma: [39, 42],
        alexnet: [12, 13, 15, 17, 21, 22, 23],
        'tam-bagli': [40, 41, 43],
        fikirler: [21, 22],
        ozet: [27, 29, 30, 32, 33, 36],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'from torchvision.models import alexnet',
        '',
        'lenet = nn.Sequential(',
        '    nn.Conv2d(1, 6, 5), nn.ReLU(),',
        '    nn.AvgPool2d(2),',
        '    nn.Conv2d(6, 16, 5), nn.ReLU(),',
        '    nn.AvgPool2d(2),',
        '    nn.Conv2d(16, 120, 5), nn.ReLU(),',
        '    nn.Flatten(), nn.Linear(120, 84),',
        '    nn.ReLU(), nn.Linear(84, 10))',
        'kucuk = nn.Sequential(',
        '    nn.Conv2d(1, 8, 3), nn.ReLU(),',
        '    nn.MaxPool2d(2),',
        '    nn.Conv2d(8, 16, 3), nn.ReLU(),',
        '    nn.Flatten(), nn.Linear(400, 10))',
        'tam = nn.Sequential(',
        '    nn.Flatten(), nn.Linear(256, 32),',
        '    nn.ReLU(), nn.Linear(32, 10))',
        'say = lambda m: sum(',
        '    p.numel() for p in m.parameters())',
        'print(*map(say, (lenet, kucuk, tam)))',
        'ag = [lenet, alexnet(weights=None)][{ag:t}]',
        'print(say(ag))',
        'fc = [m for m in ag.modules()',
        '      if isinstance(m, nn.Linear)]',
        'print(sum(map(say, fc)) / say(ag))',
        '',
        'def yaz(m, i, o):',
        '    print(type(m).__name__, o.shape)',
        '',
        'for m in ag.modules():',
        '    if not list(m.children()):',
        '        m.register_forward_hook(yaz)',
        's = [(1, 32), (3, 224)][{ag:t}]',
        'ag(torch.zeros(1, s[0], s[1], s[1]))',
      ],
      isaret: {
        lenet: [5, 6, 7, 8, 9, 10, 11, 12],
        katman: [30, 31, 33, 34, 35, 37],
        'katman-girdi': [36, 37],
        kucuk: [13, 14, 15, 16, 17],
        karsilastirma: [18, 19, 20, 21, 22, 23],
        alexnet: [3, 24, 25],
        'tam-bagli': [26, 27, 28],
        fikirler: [6, 24],
        ozet: [23, 25, 28],
      },
    },
  },
});
