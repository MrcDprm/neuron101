import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { coz, hata, ikiliCaprazEntropi, kl, ornek, vaeKodla, yenidenParametrele } from '@/lib/autoencoder.ts';
import { DORTLU, rakamAdres, rakamIzgarasiAdres, resimYamasi, sacilimAdres, sacilimPikseli, yazi, type Sacilim } from '@/lib/uretici-sahnesi.ts';
import VAE from '@/lib/uretici-vae.json';

// Varyasyonel autoencoder: kodlayıcı tek bir kod değil, bir normal dağılımın ortalamasını ve log varyansını verir.
// Kod bu dağılımdan örneklenir: z = mu + sigma · epsilon. Kayıba yeniden kurma teriminin yanında dağılımın standart
// normalden uzaklığı, KL ıraksaması eklenir. Bunun sonucu gizli uzayın boşluksuz olmasıdır: −2,5 ile 2,5 arasındaki
// her nokta bir rakama benzer şekle çözülür.
// Varsayılan: 0, epsilon (0,5, −1); 0'ın σ'sı küçük olduğu için örneklenen kod da 0 olarak çözülür. Seçilen nokta
// birkaç kümenin buluştuğu yerdedir; çözülünce yine rakama benzer bir şekil çıkar.
const VARSAYILAN = { rakam: 0, eps1: 0.5, eps2: -1, zx: 0, zy: 0.5 } as const;
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
export const UZAY: Pick<Sacilim, 'n' | 'xMin' | 'xMax' | 'yMin' | 'yMax'> = { n: 112, xMin: -3, xMax: 3, yMin: -3, yMax: 3 };
const GENIS = { boy: 224, sol: 24, sag: 312, y: 52, baslik: 40 } as const;
const IMLEC = 12;
const KODLAR = Array.from({ length: VAE.kodEtiket.length }, (_, i) => [VAE.kodlar[2 * i]!, VAE.kodlar[2 * i + 1]!] as const);

// Gizli uzayın −2,5 ile 2,5 arası 8 × 8 ızgarada çözülür; üst satır en büyük y'dir.
const IZGARA_N = 8;
const IZGARA = rakamIzgarasiAdres(
  Array.from({ length: IZGARA_N * IZGARA_N }, (_, k) => {
    const [r, c] = [Math.floor(k / IZGARA_N), k % IZGARA_N];
    const adim = 5 / (IZGARA_N - 1);
    return coz(VAE.agirlik, [-2.5 + c * adim, 2.5 - r * adim]);
  }),
  IZGARA_N,
);

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const sinir = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const eps = [sinir(g['eps1'] ?? VARSAYILAN.eps1, -2, 2), sinir(g['eps2'] ?? VARSAYILAN.eps2, -2, 2)];
  const zx = sinir(g['zx'] ?? VARSAYILAN.zx, UZAY.xMin, UZAY.xMax);
  const zy = sinir(g['zy'] ?? VARSAYILAN.zy, UZAY.yMin, UZAY.yMax);
  const x = ornek(rakam);
  const { mu, logvar } = vaeKodla(VAE.agirlik, x);
  const sigma = logvar.map((v) => Math.exp(v / 2));
  const z = yenidenParametrele(mu, logvar, eps);
  const cikti = coz(VAE.agirlik, z);
  const nokta = coz(VAE.agirlik, [zx, zy]);
  return { rakam, eps, zx, zy, x, mu, logvar, sigma, z, cikti, nokta, yeniden: ikiliCaprazEntropi(cikti, x), kl: kl(mu, logvar), hata: hata(cikti, x) };
}

type Hesap = ReturnType<typeof hesapla>;

// Ortalama ve standart sapma: üst satır mu, alt satır sigma. Renkler satır içinde en büyük mutlak değere göre.
function dagilimIzgarasi(h: Hesap) {
  const olcek = (v: readonly number[]) => v.map((u) => Number((u / Math.max(1e-9, ...v.map(Math.abs))).toFixed(3)));
  return {
    'izgara-dagilim': {
      x: ORTA[1] - 48,
      y: DORTLU.resimY + 8,
      h: 48,
      n: 2,
      m: 2,
      mod: 'isi',
      v: [...olcek(h.mu), ...olcek(h.sigma)].join(','),
      sayi: [...h.mu, ...h.sigma].map((v) => v.toFixed(2)).join(','),
    },
  };
}

const sacilim = (rakam: number) =>
  sacilimAdres({
    ...UZAY,
    eksen: true,
    noktalar: KODLAR.map(([x, y], i) => ({ x, y, renk: VAE.kodEtiket[i] === rakam ? ('rota' as const) : ('soluk' as const), ust: VAE.kodEtiket[i] === rakam }))
      .sort((a, b) => Number(a.ust) - Number(b.ust))
      .map(({ x, y, renk }) => ({ x, y, renk })),
  });

function imlec(x: number, y: number) {
  const [c, r] = sacilimPikseli(UZAY, x, y);
  const olcek = GENIS.boy / UZAY.n;
  const sinir = (v: number) => Math.min(GENIS.boy - IMLEC, Math.max(0, v));
  return { x: GENIS.sol + sinir((c + 0.5) * olcek - IMLEC / 2), y: GENIS.y + sinir((r + 0.5) * olcek - IMLEC / 2), w: IMLEC, h: IMLEC };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, eps1: h.eps[0]!, eps2: h.eps[1]!, zx: h.zx, zy: h.zy };
  const hesap = {
    mu1: h.mu[0]!,
    mu2: h.mu[1]!,
    sigma1: h.sigma[0]!,
    sigma2: h.sigma[1]!,
    z1: h.z[0]!,
    z2: h.z[1]!,
    yeniden: h.yeniden,
    kl: h.kl,
    toplam: h.yeniden + h.kl,
    hata: h.hata,
    ortYeniden: VAE.yeniden,
    ortKl: VAE.kl,
    ortHata: VAE.hata,
  };
  const temizle = {
    'resim-girdi': null,
    'yazi-girdi': null,
    'izgara-dagilim': null,
    'yazi-dagilim': null,
    'yazi-z': null,
    'resim-cikti': null,
    'yazi-cikti': null,
    'yazi-hata': null,
    'yazi-kayip': null,
  };
  const steps: Step[] = [
    { id: 'girdi', duration: 800, patch: { ...resimYamasi('girdi', SUTUN[0], DORTLU.resimY, BOY, rakamAdres(h.x)), ...yazi('girdi', ORTA[0], DORTLU.baslikY, 'girdi') } },
    { id: 'dagilim', duration: 1100, patch: { ...dagilimIzgarasi(h), ...yazi('dagilim', ORTA[1], DORTLU.baslikY, 'dagilim') } },
    {
      id: 'ornekleme',
      duration: 1100,
      patch: {
        ...yazi('z', ORTA[1], DORTLU.hataY, 'z'),
        ...resimYamasi('cikti', SUTUN[2], DORTLU.resimY, BOY, rakamAdres(h.cikti)),
        ...yazi('cikti', ORTA[2], DORTLU.baslikY, 'cikti'),
      },
    },
    { id: 'kayip', duration: 1100, patch: { ...yazi('hata', ORTA[2], DORTLU.hataY, 'hata'), ...yazi('kayip', 280, DORTLU.altY, 'kayip') } },
    {
      id: 'gizli-uzay',
      duration: 1200,
      patch: {
        ...temizle,
        ...resimYamasi('uzay', GENIS.sol, GENIS.y, GENIS.boy, sacilim(h.rakam)),
        ...yazi('uzay', GENIS.sol + GENIS.boy / 2, GENIS.baslik, 'uzay'),
        'kutu-mu': { ...imlec(h.mu[0]!, h.mu[1]!), tur: 'gercek' },
      },
    },
    { id: 'izgara', duration: 1200, patch: { ...resimYamasi('izgara', GENIS.sag, GENIS.y, GENIS.boy, IZGARA), ...yazi('izgara', GENIS.sag + GENIS.boy / 2, GENIS.baslik, 'izgara') } },
    {
      id: 'nokta',
      duration: 1100,
      patch: {
        'resim-izgara': null,
        'yazi-izgara': null,
        'kutu-nokta': { ...imlec(h.zx, h.zy), tur: 'tahmin' },
        ...resimYamasi('nokta', GENIS.sag, GENIS.y, GENIS.boy, rakamAdres(h.nokta)),
        ...yazi('nokta', GENIS.sag + GENIS.boy / 2, GENIS.baslik, 'nokta'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'vae',
  sira: 3,
  sahne: { tur: 'piksel' },
  onKosul: ['uretici-modeller/autoencoder', 'matematik/dagilimlar'],
  ilgili: ['uretici-modeller/gan', 'uretici-modeller/gurultu-giderici'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'eps1', min: -2, max: 2, adim: 0.5, varsayilan: VARSAYILAN.eps1 },
    { id: 'eps2', min: -2, max: 2, adim: 0.5, varsayilan: VARSAYILAN.eps2 },
    { id: 'zx', min: UZAY.xMin, max: UZAY.xMax, adim: 0.25, varsayilan: VARSAYILAN.zx },
    { id: 'zy', min: UZAY.yMin, max: UZAY.yMax, adim: 0.25, varsayilan: VARSAYILAN.zy },
  ],
  uret,
  defter: {
    // Defter: ortalama, log varyans, örneklenen kod, iki kayıp terimi ve seçilen noktanın çözülmüşünün piksel toplamı.
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.mu, ...h.logvar, ...h.z, h.yeniden, h.kl, h.nokta.reduce((t, v) => t + v, 0)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'A = AGIRLIK',
        'def katman(ad, x):',
        "    W = np.array(A[ad + '.weight'])",
        "    b = np.array(A[ad + '.bias'])",
        '    W = W.reshape(len(b), -1)',
        '    return W @ x + b',
        'relu = lambda v: np.maximum(v, 0)',
        'sig = lambda v: 1 / (1 + np.exp(-v))',
        '',
        'x = np.array(RAKAM[{rakam:t}]) / 255',
        "h = relu(katman('kod1', x))",
        "mu = katman('mu', h)",
        "logvar = katman('logvar', h)",
        'eps = np.array([{eps1}, {eps2}])',
        'z = mu + np.exp(logvar / 2) * eps',
        "p = sig(katman('coz2',",
        "    relu(katman('coz1', z))))",
        'bce = -(x * np.log(p)',
        '    + (1 - x) * np.log(1 - p)).sum()',
        'kl = -0.5 * (1 + logvar - mu ** 2',
        '    - np.exp(logvar)).sum()',
        'print(mu, np.exp(logvar / 2), z)',
        'print(bce, kl, bce + kl)',
        '',
        'zg = np.array([{zx}, {zy}])',
        "y = sig(katman('coz2',",
        "    relu(katman('coz1', zg))))",
      ],
      isaret: {
        girdi: [12],
        dagilim: [13, 14, 15, 24],
        ornekleme: [16, 17, 18, 19],
        kayip: [20, 21, 22, 23, 25],
        'gizli-uzay': [14],
        izgara: [27, 28, 29],
        nokta: [27, 28, 29],
        ozet: [17, 22],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn.functional as F',
        'from torch import nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'class VAE(nn.Module):',
        '    def __init__(self):',
        '        super().__init__()',
        '        self.kod1 = nn.Linear(256, 32)',
        '        self.mu = nn.Linear(32, 2)',
        '        self.logvar = nn.Linear(32, 2)',
        '        self.coz1 = nn.Linear(2, 32)',
        '        self.coz2 = nn.Linear(32, 256)',
        '    def forward(self, x, eps):',
        '        h = F.relu(self.kod1(x))',
        '        mu = self.mu(h)',
        '        lv = self.logvar(h)',
        '        sd = torch.exp(lv / 2)',
        '        z = mu + sd * eps',
        '        g = F.relu(self.coz1(z))',
        '        y = self.coz2(g)',
        '        return y.sigmoid(), mu, lv',
        '',
        'm = VAE()',
        's = m.state_dict()',
        'for k, v in AGIRLIK.items():',
        '    s[k].copy_(torch.tensor(v)',
        '        .view_as(s[k]))',
        'x = torch.tensor(RAKAM[{rakam:t}]) / 255',
        'eps = torch.tensor([{eps1}, {eps2}])',
        'with torch.no_grad():',
        '    p, mu, lv = m(x, eps)',
        'bce = F.binary_cross_entropy(',
        "    p, x, reduction='sum')",
        'kl = -0.5 * (1 + lv - mu ** 2',
        '    - lv.exp()).sum()',
        'print(bce.item(), kl.item())',
      ],
      isaret: {
        girdi: [29],
        dagilim: [9, 10, 11, 15, 16, 17, 32],
        ornekleme: [12, 13, 18, 19, 20, 21, 22, 30],
        kayip: [33, 34, 35, 36, 37],
        'gizli-uzay': [16],
        izgara: [12, 13],
        nokta: [20, 21, 22],
        ozet: [19, 35],
      },
    },
  },
});
