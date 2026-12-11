import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { C1, C2, evrisim, girdi, goruntuler, havuzla, kafaEgit, kafaTahmin, kanal, ornek, ozellik, relu, softmax, tamBagli, type Kafa } from '@/lib/evrisimli.ts';
import HARF from '@/lib/evrisimli-harfler.json';
import VERI from '@/lib/evrisimli-veri.json';
import { agiHesapla, type Ag } from '@/lib/mimari.ts';
import { blokOrtasi, haritaYigini, mimariSeridi, rakamAdres, resimYamasi, yiginSil } from '@/lib/evrisimli-sahnesi.ts';
import { histogramYamasi, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Transfer öğrenme: rakamlarda eğitilmiş ağın iki evrişim katmanı dondurulur ve harflerde yeniden kullanılır.
// Her harf donmuş katmanlardan geçer ve 400 özelliğe döner; yalnızca son katman, 6 × 400 ağırlık ve 6 bias, bu
// özelliklerin üstünde tarayıcıda eğitilir. Aynı az örnekle sıfırdan eğitilen ağın doğruluğu betikten gelir.
const VARSAYILAN = { ornek: 2 } as const;
const SINIF = HARF.harfler.length;
const ORNEK_SAYILARI: readonly number[] = HARF.ornekSayilari;
// Sahnede gösterilen deneme harfi: ilk L. Bir örnekle yanlış, beş örnekten sonra doğru tanınır.
const GOSTERILEN = 3;

const HAVUZ = goruntuler(HARF.havuz);
const DENEME = goruntuler(HARF.deneme);

// Özellikler bir kez hesaplanır; havuz harfleri sınıf sırasıyla dönerek dizilidir: A E H L T X A E H ...
// Betik de sınıf başına ilk n örneği ilk 6n harf olarak seçer.
let havuzOzellik: number[][] | null = null;
let denemeOzellik: number[][] | null = null;
const ozellikler = () => {
  havuzOzellik ??= HAVUZ.map((b) => ozellik(girdi(b)));
  denemeOzellik ??= DENEME.map((b) => ozellik(girdi(b)));
  return { havuz: havuzOzellik, deneme: denemeOzellik };
};

interface Sonuc {
  kafa: Kafa;
  tahminler: number[];
  dogru: number;
}
const onbellek = new Map<number, Sonuc>();
function egitVeDene(sira: number): Sonuc {
  const hazir = onbellek.get(sira);
  if (hazir) return hazir;
  const n = ORNEK_SAYILARI[sira]!;
  const { havuz, deneme } = ozellikler();
  const kafa = kafaEgit(havuz.slice(0, SINIF * n), HARF.havuzEtiket.slice(0, SINIF * n), SINIF);
  const tahminler = deneme.map((x) => kafaTahmin(kafa, x));
  const sonuc = { kafa, tahminler, dogru: tahminler.filter((t, i) => t === HARF.denemeEtiket[i]).length };
  onbellek.set(sira, sonuc);
  return sonuc;
}

// Küçük ağın mimarisi; şeritte çizilmek için. cikis 10 rakamda, 6 harfte.
const kucukAg = (cikis: number): Ag => ({
  ad: 'kucuk',
  girdi: [1, 16, 16],
  asamalar: [
    { ad: 'girdi', katmanlar: [] },
    { ad: 'conv1', katmanlar: [{ tur: 'conv', k: 3, cikis: 8 }, { tur: 'relu' }] },
    { ad: 'pool', katmanlar: [{ tur: 'pool', k: 2, yontem: 'max' }] },
    { ad: 'conv2', katmanlar: [{ tur: 'conv', k: 3, cikis: 16 }, { tur: 'relu' }] },
    { ad: 'fc', katmanlar: [{ tur: 'fc', cikis }] },
  ],
});
const TURLER = ['girdi', 'conv', 'pool', 'conv', 'fc'] as const;
const SERIT = { x: 318, y: 84, w: 186, h: 120 } as const;

export function hesapla(g: Readonly<Record<string, number>>) {
  const sira = Math.min(ORNEK_SAYILARI.length - 1, Math.max(0, Math.round(g['ornek'] ?? VARSAYILAN.ornek)));
  const n = ORNEK_SAYILARI[sira]!;
  const s = egitVeDene(sira);
  const { deneme } = ozellikler();
  const olasilik = softmax(tamBagli(deneme[GOSTERILEN]!, s.kafa.w, s.kafa.b));
  const tahmin = s.tahminler[GOSTERILEN]!;
  const asamalar = agiHesapla(kucukAg(SINIF));
  return {
    sira,
    n,
    kafa: s.kafa,
    olasilik,
    tahmin,
    gercek: HARF.denemeEtiket[GOSTERILEN]!,
    guven: olasilik[tahmin]!,
    dogru: s.dogru,
    transfer: s.dogru / DENEME.length,
    sifirdan: HARF.sifirdan[sira]!,
    egri: ORNEK_SAYILARI.map((_, i) => egitVeDene(i).dogru / DENEME.length),
    donmus: asamalar.slice(0, 4).reduce((t, a) => t + a.parametre, 0),
    egitilen: asamalar[4]!.parametre,
  };
}

// Harf ızgarası: satırlar sınıflar, sütunlar örnekler; en çok beş sütun gösterilir.
const KUCUK = { boy: 32, aralik: 5 } as const;
const SUTUN_EN_COK = 5;
function harfIzgarasi(n: number): StatePatch {
  const sutun = Math.min(n, SUTUN_EN_COK);
  const genislik = sutun * KUCUK.boy + (sutun - 1) * KUCUK.aralik;
  const x0 = YER.sol.x + (224 - genislik) / 2;
  const patch: StatePatch = {};
  for (let r = 0; r < SINIF; r++) {
    for (let c = 0; c < sutun; c++) {
      Object.assign(patch, resimYamasi(`harf-${r}-${c}`, x0 + c * (KUCUK.boy + KUCUK.aralik), YER.sol.y + r * (KUCUK.boy + KUCUK.aralik), KUCUK.boy, rakamAdres(HAVUZ[c * SINIF + r]!)));
    }
  }
  return patch;
}
const harfSil: StatePatch = Object.fromEntries(Array.from({ length: SINIF * SUTUN_EN_COK }, (_, i) => [`resim-harf-${Math.floor(i / SUTUN_EN_COK)}-${i % SUTUN_EN_COK}`, null]));

// Doğruluk grafiği: her örnek sayısı bir nokta. Çubuklar boş kalır, yalnızca iki eğri ve seçili sayının çizgisi.
const GRAFIK = { x: 312, y: 70, w: 224, h: 150 } as const;
// Kırmızı eğri transfer, kesikli mavi eğri sıfırdan eğitilen ağ.
function dogrulukGrafigi(egri: readonly number[], sira: number): StatePatch {
  const patch = histogramYamasi('dogruluk', egri.map(() => 0), { yer: GRAFIK, esik: sira, cizgi: egri });
  return { 'histogram-dogruluk': { ...patch['histogram-dogruluk'], cizgi2: HARF.sifirdan.map((v) => Number(v.toFixed(3))).join(',') } };
}
const CUBUK = { x: 330, y: 64, aralik: 32, uzunluk: 140 } as const;

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = { n: h.n, toplamOrnek: SINIF * h.n, donmus: h.donmus, egitilen: h.egitilen, anaDogruluk: 100 * VERI.anaDogruluk };
  const hesap = {
    ilkKayip: h.kafa.kayip[0]!,
    sonKayip: h.kafa.kayip[h.kafa.kayip.length - 1]!,
    tahminHarf: HARF.harfler[h.tahmin]!,
    gercekHarf: HARF.harfler[h.gercek]!,
    guvenYuzde: 100 * h.guven,
    dogru: h.dogru,
    transferYuzde: 100 * h.transfer,
    sifirdanYuzde: 100 * h.sifirdan,
    farkYuzde: 100 * (h.transfer - h.sifirdan),
  };
  const serit = (cikis: number, vurgu = -1) => mimariSeridi(agiHesapla(kucukAg(cikis)), TURLER, SERIT, vurgu);
  const harfSerit = serit(SINIF, 4);
  const bas = Number(harfSerit['tensor-1']?.['x']);
  const son = Number(harfSerit['tensor-3']?.['x']) + Number(harfSerit['tensor-3']?.['w']);
  // Harfin ikinci evrişimden sonraki 16 haritası, 5 × 5: son katmanın gördüğü 400 sayı.
  const x = girdi(DENEME[GOSTERILEN]!);
  const r2 = relu(evrisim(havuzla(relu(evrisim(x, C1))), C2));
  const steps: Step[] = [
    {
      id: 'kaynak',
      duration: 900,
      patch: { ...resimYamasi('rakam', YER.sol.x, YER.sol.y, 224, rakamAdres(ornek(3))), ...yazi('sol', ORTA.sol, 'rakam'), ...serit(10), ...yazi('sag', ORTA.sag, 'kaynak') },
    },
    { id: 'harfler', duration: 1000, patch: { 'resim-rakam': null, ...harfIzgarasi(h.n), ...yazi('sol', ORTA.sol, 'harfler') } },
    {
      id: 'dondur',
      duration: 1100,
      patch: {
        ...harfSerit,
        ...yazi('sag', ORTA.sag, 'yeniKafa'),
        'kutu-donmus': { x: bas - 6, y: SERIT.y - 6, w: son - bas + 12, h: SERIT.h + 12 },
        ...yazi('donmus', (bas + son) / 2, 'donmus', 240),
        ...yazi('egitilen', blokOrtasi(harfSerit, 4), 'egitilen', 268),
      },
    },
    {
      id: 'ozellik',
      duration: 1100,
      patch: {
        ...harfSil,
        ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`tensor-${i}`, null])),
        'kutu-donmus': null,
        'yazi-donmus': null,
        'yazi-egitilen': null,
        ...resimYamasi('harf', YER.sol.x, YER.sol.y, 224, rakamAdres(DENEME[GOSTERILEN]!)),
        ...yazi('sol', ORTA.sol, 'deneme'),
        ...haritaYigini('oz', Array.from({ length: 16 }, (_, k) => kanal(r2, k)), 5, { x: YER.sag.x, y: YER.sag.y, boy: 50, aralik: 8, sutun: 4 }),
        ...yazi('sag', ORTA.sag, 'ozellik'),
      },
    },
    {
      id: 'egitim',
      duration: 1100,
      patch: {
        ...yiginSil('oz', 16),
        ...histogramYamasi('kayip', [], { yer: GRAFIK, cizgi: h.kafa.kayip.map((k) => k / h.kafa.kayip[0]!) }),
        ...yazi('sag', ORTA.sag, 'kayip'),
        ...yazi('alt', ORTA.sag, 'kayipDeger', 250),
      },
    },
    {
      id: h.tahmin === h.gercek ? 'tahmin' : 'tahmin-yanlis',
      duration: 1000,
      patch: {
        'histogram-kayip': null,
        ...Object.fromEntries(
          h.olasilik.map((p, i) => [`cubuk-${i}`, { x: CUBUK.x, y: CUBUK.y + i * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: Number(p.toFixed(4)), etiket: HARF.harfler[i]!, vurgu: i === h.tahmin ? 1 : 0 }]),
        ),
        ...yazi('sag', ORTA.sag, 'olasilik'),
        ...yazi('alt', ORTA.sag, 'tahminEt', 270),
      },
    },
    {
      id: 'dogruluk',
      duration: 1200,
      patch: {
        ...Object.fromEntries(h.olasilik.map((_, i) => [`cubuk-${i}`, null])),
        ...dogrulukGrafigi(h.egri, h.sira),
        ...Object.fromEntries(ORNEK_SAYILARI.flatMap((n, i) => Object.entries(yazi(`x${i}`, GRAFIK.x + ((i + 0.5) * GRAFIK.w) / ORNEK_SAYILARI.length, String(n), 242)))),
        ...yazi('sag', ORTA.sag, 'dogruluk'),
        ...yazi('alt', ORTA.sag, 'eksen', 270),
        ...yazi('fark', ORTA.sag, 'karsilastirma', 300),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'transfer-ogrenme',
  sira: 9,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/katmanlar-ne-gorur', 'sinir-agi/softmax'],
  ilgili: ['evrisimli-aglar/resnet', 'evrisimli-aglar/veri-artirma', 'derin-egitim/erken-durdurma'],
  girdiler: [{ id: 'ornek', min: 0, max: ORNEK_SAYILARI.length - 1, adim: 1, varsayilan: VARSAYILAN.ornek }],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.n, h.transfer, h.kafa.kayip[0]!, h.kafa.kayip[h.kafa.kayip.length - 1]!, h.tahmin, h.guven];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'A = np.array(W1).reshape(8, 1, 3, 3)',
        'B = np.array(W2).reshape(16, 8, 3, 3)',
        '',
        'def conv(x, W, b):',
        '    m = x.shape[1] - 2',
        '    h = np.zeros((len(b), m, m))',
        '    for i in range(m):',
        '        for j in range(m):',
        '            p = x[:, i:i + 3, j:j + 3]',
        '            t = (W * p).sum((1, 2, 3))',
        '            h[:, i, j] = t + b',
        '    return h',
        '',
        'def ozellik(g):',
        '    x = np.array(g, float)[None] / 255',
        '    h = np.maximum(conv(x, A, B1), 0)',
        '    h = h.reshape(8, 7, 2, 7, 2)',
        '    h = h.max((2, 4))',
        '    h = np.maximum(conv(h, B, B2), 0)',
        '    return h.ravel()',
        '',
        'n = ORNEK_SAYILARI[{ornek:t}]',
        'X = [ozellik(havuz(i))',
        '     for i in range(6 * n)]',
        'X = np.array(X)',
        'y = np.array(HAVUZ_Y[:6 * n])',
        'W = np.zeros((6, 400))',
        'b = np.zeros(6)',
        'for t in range(150):',
        '    z = X @ W.T + b',
        '    z = z - z.max(1, keepdims=True)',
        '    p = np.exp(z)',
        '    p = p / p.sum(1, keepdims=True)',
        '    p[range(len(y)), y] -= 1',
        '    g = p / len(y)',
        '    W -= 0.05 * g.T @ X',
        '    b -= 0.05 * g.sum(0)',
        'D = [ozellik(deneme(i))',
        '     for i in range(120)]',
        's = np.array(D) @ W.T + b',
        'tahmin = s.argmax(1)',
        'print((tahmin == DENEME_Y).mean())',
      ],
      isaret: {
        kaynak: [3, 4],
        harfler: [24, 25, 26, 28],
        dondur: [16, 29, 30],
        ozellik: [16, 17, 18, 19, 20, 21, 22],
        egitim: [31, 32, 33, 34, 35, 36, 37, 38, 39],
        tahmin: [43],
        'tahmin-yanlis': [43],
        dogruluk: [40, 41, 42, 43, 44],
        ozet: [29, 38, 39],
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
        't = torch.tensor',
        'govde = nn.Sequential(',
        '    nn.Conv2d(1, 8, 3), nn.ReLU(),',
        '    nn.MaxPool2d(2),',
        '    nn.Conv2d(8, 16, 3), nn.ReLU(),',
        '    nn.Flatten())',
        'govde.load_state_dict({',
        "  '0.weight': t(W1).view(8, 1, 3, 3),",
        "  '0.bias': t(B1),",
        "  '3.weight': t(W2).view(16, 8, 3, 3),",
        "  '3.bias': t(B2)})",
        'for p in govde.parameters():',
        '    p.requires_grad = False',
        'kafa = nn.Linear(400, 6)',
        'nn.init.zeros_(kafa.weight)',
        'nn.init.zeros_(kafa.bias)',
        'ag = nn.Sequential(govde, kafa)',
        'opt = torch.optim.SGD(',
        '    kafa.parameters(), lr=0.05)',
        'm = 6 * ORNEK_SAYILARI[{ornek:t}]',
        'X = t([havuz(i) for i in range(m)])',
        'X = X.unsqueeze(1) / 255',
        'y = t(HAVUZ_Y[:m])',
        'for _ in range(150):',
        '    opt.zero_grad()',
        '    k = F.cross_entropy(ag(X), y)',
        '    k.backward()',
        '    opt.step()',
        'D = t([deneme(i) for i in range(120)])',
        'D = D.unsqueeze(1) / 255',
        'with torch.no_grad():',
        '    s = ag(D).argmax(1)',
        'dogru = s == t(DENEME_Y)',
        'print(dogru.double().mean().item())',
      ],
      isaret: {
        kaynak: [7, 8, 9, 10, 11, 12],
        harfler: [25, 26, 27, 28],
        dondur: [17, 18, 19, 20, 21],
        ozellik: [7, 11, 22],
        egitim: [23, 24, 29, 30, 31, 32, 33],
        tahmin: [37],
        'tahmin-yanlis': [37],
        dogruluk: [34, 35, 36, 37, 38, 39],
        ozet: [18, 19],
      },
    },
  },
});
