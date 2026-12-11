import type { Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { coz, hata, kodla, ornek, pcaKur, type Agirlik } from '@/lib/autoencoder.ts';
import { DORTLU, rakamAdres, resimYamasi, sacilimAdres, sacilimPikseli, yazi, type Sacilim } from '@/lib/uretici-sahnesi.ts';
import AE2 from '@/lib/uretici-ae2.json';
import AE16 from '@/lib/uretici-ae16.json';

// Autoencoder: 256 piksellik rakam kodlayıcıda darboğaza sıkışır, çözücü onu yeniden kurar. Darboğazı 2 ve 16 olan
// iki model var; yanlarında aynı sayıda bileşenle PCA'nın yeniden kurması durur. Son iki adım darboğazı 2 olan
// modelin gizli uzayıdır: deneme rakamlarının kodları bir düzlemde kümelenir, kodların düşmediği bir yerden alınan
// nokta çözücüden anlamsız bir şekil olarak çıkar.
// Varsayılan: 2, darboğaz 2. Bu boyutta autoencoder 2'yi PCA'nın yarısından az hatayla kurar. Varsayılan nokta
// kodların hiç düşmediği sağ alt bölgededir; çözülünce rakama benzemeyen bir leke çıkar. Kümelerin arasındaki
// noktalar ise çoğu zaman komşu rakamlardan birine benzer.
const VARSAYILAN = { rakam: 2, darbogaz: 2, zx: 3, zy: -2 } as const;
const MODEL: Readonly<Record<number, { agirlik: Agirlik; hata: number; pcaHata: number }>> = { 2: AE2, 16: AE16 };

// Dört sütun: girdi, kod, autoencoder'ın çıktısı, PCA'nın çıktısı.
const { boy: BOY, sutun: SUTUN, orta: ORTA } = DORTLU;
const SATIR = { baslik: DORTLU.baslikY, resim: DORTLU.resimY, hata: DORTLU.hataY, ortalama: DORTLU.altY } as const;
// Gizli uzay: solda 224 piksellik saçılım, sağda boşluktaki noktanın çözülmüş hali.
const GENIS = { boy: 224, sol: 24, sag: 312, y: 52, baslik: 40 } as const;
export const UZAY: Omit<Sacilim, 'noktalar'> = { n: 112, xMin: -12, xMax: 5, yMin: -3, yMax: 11 };
// İmleç: gizli uzayda seçilen nokta, 12 piksellik bir kutu.
const IMLEC = 12;

const KODLAR = Array.from({ length: AE2.kodEtiket.length }, (_, i) => [AE2.kodlar[2 * i]!, AE2.kodlar[2 * i + 1]!] as const);

export function hesapla(g: Readonly<Record<string, number>>) {
  const rakam = Math.min(9, Math.max(0, Math.round(g['rakam'] ?? VARSAYILAN.rakam)));
  const darbogaz = (g['darbogaz'] ?? VARSAYILAN.darbogaz) >= 9 ? 16 : 2;
  const zx = Math.min(UZAY.xMax, Math.max(UZAY.xMin, g['zx'] ?? VARSAYILAN.zx));
  const zy = Math.min(UZAY.yMax, Math.max(UZAY.yMin, g['zy'] ?? VARSAYILAN.zy));
  const m = MODEL[darbogaz]!;
  const x = ornek(rakam);
  const kod = kodla(m.agirlik, x);
  const cikti = coz(m.agirlik, kod);
  const pca = pcaKur(x, darbogaz);
  // Darboğazı 2 olan modelde bu rakamın kodu ve boşluktaki noktanın çözülmüşü.
  const kod2 = kodla(AE2.agirlik, x);
  const bosluk = coz(AE2.agirlik, [zx, zy]);
  const yakin = Math.min(...KODLAR.map(([a, b]) => Math.hypot(a - zx, b - zy)));
  return { rakam, darbogaz, zx, zy, m, x, kod, cikti, pca, kod2, bosluk, yakin, hataAe: hata(cikti, x), hataPca: hata(pca.cikti, x) };
}

type Hesap = ReturnType<typeof hesapla>;

// Kod hücreleri: 2 sayı yan yana, 16 sayı 4 × 4. Isı renkleri en büyük mutlak değere göredir; sayılar tek ondalıkla.
function kodIzgarasi(h: Hesap) {
  const enBuyuk = Math.max(1e-9, ...h.kod.map(Math.abs));
  const [n, m, hucre] = h.darbogaz === 2 ? [2, 1, 48] : [4, 4, 24];
  return {
    'izgara-kod': {
      x: ORTA[1]! - (n * hucre) / 2,
      y: SATIR.resim + (BOY - m * hucre) / 2,
      h: hucre,
      n,
      m,
      mod: 'isi',
      v: h.kod.map((v) => Number((v / enBuyuk).toFixed(3))).join(','),
      sayi: h.darbogaz === 2 ? h.kod.map((v) => v.toFixed(1)).join(',') : '',
    },
  };
}

// Kodlar saçılımı: seçilen rakamın kodları kırmızı, ötekiler soluk; seçilen rakam üstte çizilir.
const sacilim = (rakam: number) =>
  sacilimAdres({
    ...UZAY,
    eksen: true,
    noktalar: KODLAR.map(([x, y], i) => ({ x, y, renk: AE2.kodEtiket[i] === rakam ? ('rota' as const) : ('soluk' as const), ust: AE2.kodEtiket[i] === rakam }))
      .sort((a, b) => Number(a.ust) - Number(b.ust))
      .map(({ x, y, renk }) => ({ x, y, renk })),
  });

// Gizli uzaydaki bir noktanın sahnedeki kutusu: saçılım görüntüsü 224 piksele büyütülür.
function imlec(x: number, y: number) {
  const [c, r] = sacilimPikseli(UZAY, x, y);
  const olcek = GENIS.boy / UZAY.n;
  const sinir = (v: number) => Math.min(GENIS.boy - IMLEC, Math.max(0, v));
  return { x: GENIS.sol + sinir((c + 0.5) * olcek - IMLEC / 2), y: GENIS.y + sinir((r + 0.5) * olcek - IMLEC / 2), w: IMLEC, h: IMLEC };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { rakam: h.rakam, darbogaz: h.darbogaz, zx: h.zx, zy: h.zy, sikistirma: 256 / h.darbogaz };
  const hesap = {
    hataAe: h.hataAe,
    hataPca: h.hataPca,
    kod1: h.kod[0]!,
    kod2: h.kod[1]!,
    ortAe: h.m.hata,
    ortPca: h.m.pcaHata,
    ortAe2: AE2.hata,
    ortPca2: AE2.pcaHata,
    ortAe16: AE16.hata,
    ortPca16: AE16.pcaHata,
    uzay1: h.kod2[0]!,
    uzay2: h.kod2[1]!,
    yakin: h.yakin,
  };
  const dortlu = ['girdi', 'kod', 'ae', 'pca'].map((ad, i) => ({ [`yazi-${ad}`]: null, [`resim-${ad}`]: null, [`yazi-hata-${i}`]: null }));
  const temizle = Object.assign({ 'izgara-kod': null, 'yazi-ortalama': null }, ...dortlu);
  const steps: Step[] = [
    { id: 'girdi', duration: 800, patch: { ...resimYamasi('girdi', SUTUN[0], SATIR.resim, BOY, rakamAdres(h.x)), ...yazi('girdi', ORTA[0]!, SATIR.baslik, 'girdi') } },
    { id: 'kodlama', duration: 1100, patch: { ...kodIzgarasi(h), ...yazi('kod', ORTA[1]!, SATIR.baslik, 'kod') } },
    { id: 'cozme', duration: 1100, patch: { ...resimYamasi('ae', SUTUN[2], SATIR.resim, BOY, rakamAdres(h.cikti)), ...yazi('ae', ORTA[2]!, SATIR.baslik, 'ae') } },
    { id: 'hata', duration: 1000, patch: { ...yazi('hata-2', ORTA[2]!, SATIR.hata, 'hataAe') } },
    { id: 'pca', duration: 1100, patch: { ...resimYamasi('pca', SUTUN[3], SATIR.resim, BOY, rakamAdres(h.pca.cikti)), ...yazi('pca', ORTA[3]!, SATIR.baslik, 'pca'), ...yazi('hata-3', ORTA[3]!, SATIR.hata, 'hataPca') } },
    { id: 'ortalama', duration: 1000, patch: yazi('ortalama', 280, SATIR.ortalama, 'ortalama') },
    {
      id: 'gizli-uzay',
      duration: 1200,
      patch: {
        ...temizle,
        ...resimYamasi('uzay', GENIS.sol, GENIS.y, GENIS.boy, sacilim(h.rakam)),
        ...yazi('uzay', GENIS.sol + GENIS.boy / 2, GENIS.baslik, 'uzay'),
        'kutu-rakam': { ...imlec(h.kod2[0]!, h.kod2[1]!), tur: 'gercek' },
      },
    },
    {
      id: 'bosluk',
      duration: 1200,
      patch: {
        'kutu-bosluk': { ...imlec(h.zx, h.zy), tur: 'tahmin' },
        ...resimYamasi('bosluk', GENIS.sag, GENIS.y, GENIS.boy, rakamAdres(h.bosluk)),
        ...yazi('bosluk', GENIS.sag + GENIS.boy / 2, GENIS.baslik, 'bosluk'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'uretici-modeller',
  slug: 'autoencoder',
  sira: 1,
  sahne: { tur: 'piksel' },
  onKosul: ['etiketsiz/pca', 'sinir-agi/geri-yayilim', 'sinir-agi/rakam-tanima'],
  ilgili: ['uretici-modeller/gurultu-giderici', 'uretici-modeller/vae', 'evrisimli-aglar/katmanlar-ne-gorur'],
  girdiler: [
    { id: 'rakam', min: 0, max: 9, adim: 1, varsayilan: VARSAYILAN.rakam },
    { id: 'darbogaz', min: 2, max: 16, adim: 14, varsayilan: VARSAYILAN.darbogaz },
    { id: 'zx', min: UZAY.xMin, max: UZAY.xMax, adim: 0.5, varsayilan: VARSAYILAN.zx },
    { id: 'zy', min: UZAY.yMin, max: UZAY.yMax, adim: 0.5, varsayilan: VARSAYILAN.zy },
  ],
  uret,
  defter: {
    // Defter: kodun ilk iki sayısı, iki yöntemin hatası, darboğazı 2 olan modelde rakamın kodu, boşluktaki noktanın
    // çözülmüş halinin piksel toplamı ve en yakın koda uzaklığı.
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.kod[0], h.kod[1], h.hataAe, h.hataPca, h.kod2[0], h.kod2[1], h.bosluk.reduce((t, v) => t + v, 0), h.yakin];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'A = AGIRLIK[{darbogaz:t}]',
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
        "kod = katman('kod2', h)",
        "g = relu(katman('coz1', kod))",
        "y = sig(katman('coz2', g))",
        'print(kod, ((y - x) ** 2).mean())',
        '',
        'k = {darbogaz:t}',
        'V = np.array(PCA_BILESEN)',
        'V = V.reshape(16, 256)[:k]',
        'o = np.array(PCA_ORTALAMA)',
        'z = V @ (x - o)',
        'xp = V.T @ z + o',
        'print(((xp - x) ** 2).mean())',
      ],
      isaret: {
        girdi: [12],
        kodlama: [3, 4, 5, 6, 7, 8, 9, 13, 14],
        cozme: [10, 15, 16],
        hata: [17],
        pca: [19, 20, 21, 22, 23, 24, 25],
        ortalama: [17, 25],
        'gizli-uzay': [14],
        bosluk: [15, 16],
        ozet: [14, 16],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import numpy as np',
        'import torch',
        'from torch import nn',
        'from sklearn.decomposition import PCA',
        'torch.set_default_dtype(torch.float64)',
        '',
        'd = {darbogaz:t}',
        '',
        'ae = nn.ModuleDict({',
        "    'kod1': nn.Linear(256, 32),",
        "    'kod2': nn.Linear(32, d),",
        "    'coz1': nn.Linear(d, 32),",
        "    'coz2': nn.Linear(32, 256)})",
        'ae.load_state_dict({k: torch.tensor(v)',
        '    .view_as(ae.state_dict()[k])',
        '    for k, v in AGIRLIK[d].items()})',
        'relu, sig = torch.relu, torch.sigmoid',
        '',
        'x = torch.tensor(RAKAM[{rakam:t}]) / 255',
        'with torch.no_grad():',
        '    kod = ae.kod2(relu(ae.kod1(x)))',
        '    g = relu(ae.coz1(kod))',
        '    y = sig(ae.coz2(g))',
        'print(kod, ((y - x) ** 2).mean())',
        '',
        'pca = PCA(n_components=d)',
        'pca.mean_ = np.array(PCA_ORTALAMA)',
        'pca.components_ = np.array(',
        '    PCA_BILESEN).reshape(16, 256)[:d]',
        'pca.explained_variance_ = np.ones(d)',
        'pca.n_features_in_ = 256',
        'xp = pca.inverse_transform(',
        '    pca.transform(x[None].numpy()))',
        'print(((xp - x.numpy()) ** 2).mean())',
      ],
      isaret: {
        girdi: [19],
        kodlama: [10, 11, 21],
        cozme: [12, 13, 22, 23],
        hata: [24],
        pca: [26, 27, 28, 29, 30, 31, 32, 33],
        ortalama: [24, 34],
        'gizli-uzay': [21],
        bosluk: [22, 23],
        ozet: [9, 14],
      },
    },
  },
});
