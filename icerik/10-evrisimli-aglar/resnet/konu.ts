import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import VERI from '@/lib/evrisimli-veri.json';
import type { AsamaSonucu } from '@/lib/mimari.ts';
import { mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import { histogramYamasi, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';

// ResNet: artık blokta çıktı, iki evrişimin hesabı artı bloğun girdisidir: relu(x + F(x)). Betik aynı derin ağı
// düz ve artık bağlantılı olarak 6, 12, 20 ve 40 katmanla 4000 rakamda 600 adım eğitti: Adam, öğrenme oranı
// 0,001, 32'lik yığın, batch norm yok, artık bloğun ikinci evrişimi 0,1 ile küçültülerek başlar. Eğriler sitede
// yeniden hesaplanmaz; kayıp 10 adımlık ortalamalardır, gradyan ilk adımda katman başına ağırlık gradyanının boyudur.
const VARSAYILAN = { derinlik: 3, artik: 0 } as const;
const DERINLIKLER = [6, 12, 20, 40] as const;
type Anahtar = keyof typeof VERI.derin;
const egri = (artik: boolean, d: number) => VERI.derin[`${artik ? 'artik' : 'duz'}${d}` as Anahtar];

// Ağın parametreleri: 1 → 8 giriş evrişimi, d tane 8 → 8 evrişim, 8 → 10 tam bağlı katman.
const parametre = (d: number) => 9 * 8 + 8 + d * (9 * 8 * 8 + 8) + 8 * 10 + 10;

export function hesapla(g: Readonly<Record<string, number>>) {
  const sira = Math.min(DERINLIKLER.length - 1, Math.max(0, Math.round(g['derinlik'] ?? VARSAYILAN.derinlik)));
  const d = DERINLIKLER[sira]!;
  const artik = Math.round(g['artik'] ?? VARSAYILAN.artik) === 1;
  const secili = egri(artik, d);
  const diger = egri(!artik, d);
  const duz = egri(false, d);
  const ark = egri(true, d);
  return {
    sira,
    d,
    artik,
    secili,
    diger,
    sonKayip: secili.kayip[secili.kayip.length - 1]!,
    enKucuk: Math.min(...secili.kayip),
    ilkGradyan: secili.gradyan[0]!,
    sonGradyan: secili.gradyan[secili.gradyan.length - 1]!,
    duzSon: duz.kayip[duz.kayip.length - 1]!,
    artikSon: ark.kayip[ark.kayip.length - 1]!,
    duzIlk: duz.gradyan[0]!,
    artikIlk: ark.gradyan[0]!,
    parametre: parametre(d),
  };
}

// Grafikler: kayıp 0 ile 2,4 arasında, gradyan 10^-4 ile 1 arasında logaritmik. Çubuk yok; kırmızı eğri seçili
// ağ, kesikli mavi eğri öteki ağ.
const GRAFIK = { x: 60, y: 70, w: 440, h: 170 } as const;
const TAVAN = 2.4;
const kayipOlcek = (v: readonly number[]) => v.map((k) => Math.min(1, k / TAVAN));
const gradyanOlcek = (v: readonly number[]) => v.map((x) => Math.min(1, Math.max(0, (Math.log10(Math.max(x, 1e-6)) + 4) / 4)));
function grafik(cizgi: readonly number[], cizgi2: readonly number[] | null, esik = -1): StatePatch {
  const p = histogramYamasi('grafik', cizgi.map(() => 0), { yer: GRAFIK, cizgi, esik });
  const liste = (v: readonly number[]) => v.map((x) => Number(x.toFixed(3))).join(',');
  return { 'histogram-grafik': { ...p['histogram-grafik'], cizgi2: cizgi2 ? liste(cizgi2) : '' } };
}
const noktaX = (i: number, adet: number) => GRAFIK.x + ((i + 0.5) * GRAFIK.w) / adet;
const ALT = GRAFIK.y + GRAFIK.h + 22;
const eksen = (ust: string, alt: string): StatePatch => ({ ...yazi('yUst', 36, ust, GRAFIK.y + 6), ...yazi('yAlt', 36, alt, GRAFIK.y + GRAFIK.h + 6) });
const xSil: StatePatch = Object.fromEntries(['x0', 'x1', 'x2', 'x3', 'xOrta'].map((k) => [`yazi-${k}`, null]));

// Artık bloğun şeması: girdi, iki evrişim ve toplam; üstte kesikli kısayol.
const BLOK = { y: 110, w: 50, h: 110, x: [70, 190, 310, 430] } as const;
const BLOK_TUR: readonly TensorTuru[] = ['girdi', 'conv', 'conv', 'artik'];
const orta = (i: number) => BLOK.x[i]! + BLOK.w / 2;

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { derinlik: h.d, blokSayisi: h.d / 2, parametre: h.parametre };
  const son = (a: boolean, d: number) => egri(a, d).kayip.at(-1)!;
  const hesap = {
    sonKayip: h.sonKayip,
    enKucuk: h.enKucuk,
    duzSon: h.duzSon,
    artikSon: h.artikSon,
    duzIlk: h.duzIlk,
    artikIlk: h.artikIlk,
    duz6: son(false, 6),
    duz12: son(false, 12),
    duz20: son(false, 20),
    duz40: son(false, 40),
    artik6: son(true, 6),
    artik12: son(true, 12),
    artik20: son(true, 20),
    artik40: son(true, 40),
    duzIlk40: egri(false, 40).gradyan[0]!,
    artikIlk40: egri(true, 40).gradyan[0]!,
    oran40: egri(true, 40).gradyan[0]! / egri(false, 40).gradyan[0]!,
    duzIlk20: egri(false, 20).gradyan[0]!,
    artikIlk20: egri(true, 20).gradyan[0]!,
  };
  // Ağın şeridi: girdi, giriş evrişimi, d evrişim, ortalama pooling, tam bağlı katman.
  const asamalar: AsamaSonucu[] = [
    { ad: 'girdi', sekil: [1, 16, 16], parametre: 0 },
    // Giriş evrişimi 1 kanaldan 8'e: 3 × 3 × 8 + 8 = 80. Sonrakiler 8 kanaldan 8'e: 3 × 3 × 8 × 8 + 8 = 584.
    ...Array.from({ length: h.d + 1 }, (_, i): AsamaSonucu => ({ ad: `conv${i}`, sekil: [8, 16, 16], parametre: i === 0 ? 80 : 584 })),
    { ad: 'havuz', sekil: [8, 1, 1], parametre: 0 },
    { ad: 'fc', sekil: [10, 1, 1], parametre: 90 },
  ];
  const turler: TensorTuru[] = ['girdi', 'conv', ...Array<TensorTuru>(h.d).fill(h.artik ? 'artik' : 'conv'), 'pool', 'fc'];
  const serit = mimariSeridi(asamalar, turler, { x: 24, y: 90, w: 512, h: 130 });
  const seritSil: StatePatch = Object.fromEntries(asamalar.map((_, i) => [`tensor-${i}`, null]));
  const lejant = h.artik ? 'lejantArtik' : 'lejantDuz';
  const steps: Step[] = [
    {
      id: 'blok',
      duration: 1100,
      patch: {
        ...Object.fromEntries(BLOK.x.map((x, i) => [`tensor-${i}`, { x, y: BLOK.y, w: BLOK.w, h: BLOK.h, tur: BLOK_TUR[i]!, vurgu: i === 3 ? 1 : 0 }])),
        'kutu-kisayol': { x: orta(0), y: 80, w: orta(3) - orta(0), h: 22 },
        ...yazi('baslik', 280, 'blok'),
        ...yazi('kisayol', 280, 'kisayol', 72),
        ...yazi('bx', orta(0), 'x', 250),
        ...yazi('bf', (orta(1) + orta(2)) / 2, 'fx', 250),
        ...yazi('by', orta(3), 'xfx', 250),
      },
    },
    {
      id: h.artik ? 'ag-artik' : 'ag-duz',
      duration: 1000,
      patch: {
        'kutu-kisayol': null,
        'yazi-kisayol': null,
        'yazi-bx': null,
        'yazi-bf': null,
        'yazi-by': null,
        ...serit,
        ...yazi('baslik', 280, h.artik ? 'agArtik' : 'agDuz'),
        ...yazi('alt', 280, 'parametre', 270),
      },
    },
    {
      id: h.sonKayip > 2 ? 'kayip-durgun' : 'kayip',
      duration: 1100,
      patch: {
        ...seritSil,
        ...grafik(kayipOlcek(h.secili.kayip), null),
        ...eksen('yUstKayip', '0'),
        ...yazi('x0', GRAFIK.x, '0', ALT),
        ...yazi('x3', GRAFIK.x + GRAFIK.w, '600', ALT),
        ...yazi('xOrta', GRAFIK.x + GRAFIK.w / 2, 'adim', ALT),
        ...yazi('baslik', 280, 'kayip'),
        ...yazi('alt', 280, 'sonKayip', 300),
      },
    },
    {
      id: 'karsilastirma',
      duration: 1100,
      patch: { ...grafik(kayipOlcek(h.secili.kayip), kayipOlcek(h.diger.kayip)), ...yazi('alt', 280, lejant, 300), ...yazi('deger', 280, 'sonlar', 324) },
    },
    {
      id: 'derinlik',
      duration: 1200,
      patch: {
        ...xSil,
        ...grafik(
          kayipOlcek(DERINLIKLER.map((d) => son(h.artik, d))),
          kayipOlcek(DERINLIKLER.map((d) => son(!h.artik, d))),
          h.sira,
        ),
        ...Object.fromEntries(DERINLIKLER.flatMap((d, i) => Object.entries(yazi(`x${i}`, noktaX(i, DERINLIKLER.length), String(d), ALT)))),
        ...yazi('baslik', 280, 'derinlik'),
      },
    },
    {
      id: 'gradyan',
      duration: 1200,
      patch: {
        ...xSil,
        ...grafik(gradyanOlcek(h.secili.gradyan), gradyanOlcek(h.diger.gradyan)),
        ...eksen('1', 'yAltGradyan'),
        ...yazi('x0', GRAFIK.x + 50, 'ilkKatman', ALT),
        ...yazi('x3', GRAFIK.x + GRAFIK.w - 50, 'sonKatman', ALT),
        ...yazi('baslik', 280, 'gradyan'),
        ...yazi('deger', 280, 'ilkler', 324),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'resnet',
  sira: 8,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/vgg-inception', 'derin-egitim/kaybolan-gradyan'],
  ilgili: ['derin-egitim/batch-normalization', 'derin-egitim/baslangic-agirliklari', 'evrisimli-aglar/transfer-ogrenme'],
  girdiler: [
    { id: 'derinlik', min: 0, max: DERINLIKLER.length - 1, adim: 1, varsayilan: VARSAYILAN.derinlik },
    { id: 'artik', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.artik },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.sonKayip, h.enKucuk, h.ilkGradyan, h.sonGradyan, h.parametre];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def conv(x, W):',
        '    n = x.shape[1]',
        '    p = np.pad(x, 1)[1:-1]',
        '    h = np.zeros((len(W), n, n))',
        '    for i in range(n):',
        '        for j in range(n):',
        '            q = p[:, i:i + 3, j:j + 3]',
        '            t = (W * q).sum((1, 2, 3))',
        '            h[:, i, j] = t',
        '    return h',
        '',
        'relu = lambda z: np.maximum(z, 0)',
        '',
        'def blok(x, A, B, artik):',
        '    f = conv(relu(conv(x, A)), B)',
        '    return relu(x + f if artik else f)',
        '',
        'rng = np.random.default_rng(0)',
        's = np.sqrt(2 / 72)',
        'x = relu(rng.normal(size=(8, 16, 16)))',
        'd, artik = {derinlik:t}, {artik:t}',
        'h = x',
        'for _ in range(d // 2):',
        '    A = rng.normal(0, s, (8, 8, 3, 3))',
        '    B = rng.normal(0, s, (8, 8, 3, 3))',
        '    if artik:',
        '        B = 0.1 * B',
        '    h = blok(h, A, B, artik)',
        'print(x.std(), h.std())',
        '',
        "ad = 'artik' if artik else 'duz'",
        'k = DERIN[ad + str(d)]',
        "print(k['kayip'][-1])",
        "print(min(k['kayip']))",
        "print(k['gradyan'][0])",
      ],
      isaret: {
        blok: [16, 17, 18],
        'ag-duz': [23, 25, 30],
        'ag-artik': [23, 25, 28, 29, 30],
        kayip: [33, 34, 35],
        'kayip-durgun': [33, 34, 35, 36],
        karsilastirma: [33, 34, 35],
        derinlik: [23, 34],
        gradyan: [31, 37],
        ozet: [18],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'import torch.nn.functional as F',
        '',
        'torch.set_default_dtype(torch.float64)',
        'torch.manual_seed(5)',
        '',
        'def conv(c):',
        '    return nn.Conv2d(c, c, 3, 1, 1)',
        '',
        'class Blok(nn.Module):',
        '    def __init__(self, c, artik):',
        '        super().__init__()',
        '        self.a = conv(c)',
        '        self.b = conv(c)',
        '        for k in (self.a, self.b):',
        '            nn.init.kaiming_normal_(',
        '                k.weight)',
        '            nn.init.zeros_(k.bias)',
        '        if artik:',
        '            self.b.weight.data *= 0.1',
        '        self.artik = artik',
        '',
        '    def forward(self, x):',
        '        f = self.b(F.relu(self.a(x)))',
        '        if self.artik:',
        '            f = f + x',
        '        return F.relu(f)',
        '',
        'd, artik = {derinlik:t}, {artik:t}',
        'bloklar = [Blok(8, artik)',
        '           for _ in range(d // 2)]',
        'ag = nn.Sequential(',
        '    nn.Conv2d(1, 8, 3, 1, 1),',
        '    nn.ReLU(),',
        '    *bloklar,',
        '    nn.AdaptiveAvgPool2d(1),',
        '    nn.Flatten(), nn.Linear(8, 10))',
        'print(sum(p.numel()',
        '          for p in ag.parameters()))',
        '',
        'X = [rakam(i // 10, i % 10)',
        '     for i in range(100)]',
        'X = torch.tensor(X) / 255',
        'X = X.unsqueeze(1)',
        'y = torch.arange(100) // 10',
        'opt = torch.optim.Adam(',
        '    ag.parameters(), lr=0.001)',
        'for adim in range(600):',
        '    i = torch.randint(100, (32,))',
        '    opt.zero_grad()',
        '    out = ag(X[i])',
        '    k = F.cross_entropy(out, y[i])',
        '    k.backward()',
        '    if adim == 0:',
        '        g0 = ag[0].weight.grad.norm()',
        '        print(g0.item())',
        '    opt.step()',
        'print(k.item())',
      ],
      isaret: {
        blok: [11, 24, 25, 26, 27, 28],
        'ag-duz': [30, 31, 32, 33, 35, 36, 37, 38],
        'ag-artik': [20, 21, 26, 27, 31, 32],
        kayip: [47, 48, 49, 50, 51, 53, 54, 58, 59],
        'kayip-durgun': [49, 53, 59],
        karsilastirma: [30],
        derinlik: [30, 32],
        gradyan: [55, 56, 57],
        ozet: [26, 27],
      },
    },
  },
});
