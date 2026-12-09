import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { bilesenler, SEGMENTASYON } from '@/lib/goru.ts';
import { segmentasyonOlcutu, UNET_OLCUT, unetIleri } from '@/lib/tespit.ts';
import { kanal } from '@/lib/evrisimli.ts';
import { haritaYigini, mimariSeridi } from '@/lib/evrisimli-sahnesi.ts';
import { kutuYamasi, maskeliAdres, resimYeri, sinifYamasi, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { AsamaSonucu } from '@/lib/mimari.ts';
import type { TensorTuru } from '@/components/sahneler/PikselSahnesi.tsx';
import UNET from '@/lib/goru-unet.json';

// Anlamsal segmentasyon: U-Net her pikseli kağıt, rakam ya da harf diye sınıflar. Daralan yol haritayı 48'den
// 12'ye küçültür, genişleyen yol ters evrişimle yeniden 48'e büyütür; atlama bağlantıları daralan yolun aynı boydaki
// haritalarını genişleyen yola ekler. Atlama kapatılınca, ayrı eğitilmiş atlamasız ağın sınırları kalınlaşır.
// Varsayılan ilk tuval: iki rakam ve iki harf var, atlamasız ağın 8'in deliklerini doldurduğu ve A'yı kalınlaştırdığı
// açıkça görünür; yanlış piksel sayısı 13'ten 61'e çıkar. Varsayılan katman d2: çıktıdan önceki son 48 × 48
// haritalar; atlama açıkken çizgiler keskin, kapalıyken bulanık.
const VARSAYILAN = { tuval: 0, atlama: 1, katman: 7 } as const;
const N = 48;
const ALAN = N * N;

// Şeridin blokları sırasıyla; derinlik U'nun kaçıncı basamağında olduğudur: 0 → 48, 1 → 24, 2 → 12.
const KATMANLAR = [
  { ad: 'x', tur: 'girdi', derinlik: 0 },
  { ad: 'e1', tur: 'conv', derinlik: 0 },
  { ad: 'e2', tur: 'conv', derinlik: 1 },
  { ad: 'orta', tur: 'conv', derinlik: 2 },
  { ad: 'y1', tur: 'artik', derinlik: 1 },
  { ad: 'd1', tur: 'conv', derinlik: 1 },
  { ad: 'y2', tur: 'artik', derinlik: 0 },
  { ad: 'd2', tur: 'conv', derinlik: 0 },
  { ad: 'cikis', tur: 'fc', derinlik: 0 },
] as const satisfies readonly { ad: string; tur: TensorTuru; derinlik: number }[];
const ORTA_KATMAN = 3;
const Y1_KATMAN = 4;
const D1_KATMAN = 5;

// Ağırlık sayıları ağın kendi dosyasından: katman başına ağırlık ve bias.
type Agirlik = Record<string, readonly number[]>;
const AGIRLIK: readonly [Agirlik, Agirlik] = [UNET.atlamasiz.agirlik, UNET.unet.agirlik];
const katmanParametresi = (a: number, ad: string) => (AGIRLIK[a]![`${ad}.weight`]?.length ?? 0) + (AGIRLIK[a]![`${ad}.bias`]?.length ?? 0);
const toplamParametre = (a: number) => Object.values(AGIRLIK[a]!).reduce((t, v) => t + v.length, 0);

// Sahne: ilk adımlarda iki görüntü yan yana, mimari adımlarında üstte U biçiminde şerit, altta seçilen katmanın
// haritaları. Şerit bloklarının yeri mimariSeridi'nden gelir, yükseklikleri derinliğe göre kaydırılır.
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: BOY / N };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: BOY / N };
const SERIT = { x: 40, y: 60, w: 480, h: 80 } as const;
const DERINLIK_Y = [100, 140, 172] as const;
const ORTA_X = 280;
const YIGIN_Y = 204;
const EN_COK_KANAL = 16;
const CUBUK = { x: 336, y: 106, aralik: 40, uzunluk: 140 } as const;

// Aynı tuval ve ağ için ileri yayılım bir kez yapılır; çakışma testi uret'i her girdiyle çağırır.
const onbellek = new Map<string, { ileri: ReturnType<typeof unetIleri>; olcut: ReturnType<typeof segmentasyonOlcutu> }>();
function calistir(tuval: number, atlama: boolean) {
  const anahtar = `${tuval}-${atlama}`;
  let s = onbellek.get(anahtar);
  if (!s) {
    const t = SEGMENTASYON[tuval]!;
    const ileri = unetIleri(t.resim, atlama);
    s = { ileri, olcut: segmentasyonOlcutu(ileri.sinif, t.etiket) };
    onbellek.set(anahtar, s);
  }
  return s;
}

// Sınıf başına kesişim ve birleşim piksel sayıları: IoU'nun pay ve paydası metinde yazsın diye.
function kesisimBirlesim(tahmin: readonly number[], gercek: readonly number[], c: number) {
  let [kesisim, birlesim] = [0, 0];
  tahmin.forEach((t, i) => {
    if (t === c && gercek[i] === c) kesisim++;
    if (t === c || gercek[i] === c) birlesim++;
  });
  return { kesisim, birlesim };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const tuval = Math.min(SEGMENTASYON.length - 1, Math.max(0, Math.round(g['tuval'] ?? VARSAYILAN.tuval)));
  const atlama = Math.min(1, Math.max(0, Math.round(g['atlama'] ?? VARSAYILAN.atlama)));
  const katman = Math.min(KATMANLAR.length - 1, Math.max(0, Math.round(g['katman'] ?? VARSAYILAN.katman)));
  const t = SEGMENTASYON[tuval]!;
  const { ileri, olcut } = calistir(tuval, atlama === 1);
  const hata = ileri.sinif.filter((s, i) => s !== t.etiket[i]).length;
  return { tuval, atlama, katman, t, ileri, olcut, hata, parametre: toplamParametre(atlama) };
}

// Seçilen katmanın kanalları; girdi tek kanallı tuvaldir.
function katmanKanallari(ileri: ReturnType<typeof unetIleri>, resim: readonly number[], k: number) {
  const ad = KATMANLAR[k]!.ad;
  if (ad === 'x') return { kanallar: [resim.map((b) => b / 255)], n: N };
  const t = ileri[ad];
  return { kanallar: Array.from({ length: t.c }, (_, i) => kanal(t, i)), n: t.h };
}

// Harita yığını: kanal sayısına göre tek satır ya da iki satır, ortalanmış. Önceki adımda daha çok kanal varsa
// fazlası silinir.
function yigin(kanallar: readonly (readonly number[])[], n: number): StatePatch {
  const c = kanallar.length;
  const [boy, aralik, sutun] = c > 8 ? [34, 4, 8] : c > 3 ? [52, 6, 8] : [64, 8, c];
  const en = sutun * boy + (sutun - 1) * aralik;
  const fazla = Array.from({ length: EN_COK_KANAL - c }, (_, i) => [`resim-k-${c + i}`, null]);
  return { ...haritaYigini('k', kanallar, n, { x: ORTA_X - en / 2, y: YIGIN_Y, boy, aralik, sutun }), ...Object.fromEntries(fazla) };
}
const yiginSil = (): StatePatch => Object.fromEntries(Array.from({ length: EN_COK_KANAL }, (_, i) => [`resim-k-${i}`, null]));

// U biçimli şerit: blokların eni ve boyu mimariSeridi'nden, y'si derinlikten.
function serit(ileri: ReturnType<typeof unetIleri>, vurgu: number): StatePatch {
  const asamalar: AsamaSonucu[] = KATMANLAR.map((k) => {
    if (k.ad === 'x') return { ad: k.ad, sekil: [1, N, N], parametre: 0 };
    const t = ileri[k.ad];
    return { ad: k.ad, sekil: [t.c, t.h, t.w], parametre: 0 };
  });
  const patch = mimariSeridi(
    asamalar,
    KATMANLAR.map((k) => k.tur),
    SERIT,
    vurgu,
  );
  return Object.fromEntries(
    KATMANLAR.map((k, i) => {
      const b = patch[`tensor-${i}`]!;
      return [`tensor-${i}`, { ...b, y: Number((DERINLIK_Y[k.derinlik] - Number(b['h']) / 2).toFixed(2)) }];
    }),
  );
}
const seritSil = (): StatePatch => ({ ...Object.fromEntries(KATMANLAR.map((_, i) => [`tensor-${i}`, null])), 'kutu-a0': null, 'kutu-a1': null });

// Atlama bağlantıları: daralan yoldaki bloğun sağından genişleyen yoldaki aynı boy bloğun soluna kesikli çizgi.
// Açıkken pirinç, kapalıyken soluk.
function atlamaCizgileri(s: StatePatch, acik: boolean): StatePatch {
  const tur = acik ? 'oneri' : 'elenen';
  const cizgi = (ad: string, bas: number, son: number, y: number): StatePatch => {
    const a = s[`tensor-${bas}`]!;
    const b = s[`tensor-${son}`]!;
    const x = Number(a['x']) + Number(a['w']);
    return { [`kutu-${ad}`]: { x: Number(x.toFixed(2)), y, w: Number((Number(b['x']) - x).toFixed(2)), h: 2, tur, etiket: '' } };
  };
  // e1 → y2 ve e2 → y1.
  return { ...cizgi('a0', 1, 6, DERINLIK_Y[0] - 30), ...cizgi('a1', 2, 4, DERINLIK_Y[1] - 18) };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { t, ileri, olcut } = h;
  const acik = h.atlama === 1;
  const iki = { a: calistir(h.tuval, true), b: calistir(h.tuval, false) };
  const hataSay = (s: readonly number[]) => s.filter((x, i) => x !== t.etiket[i]).length;
  const k1 = kesisimBirlesim(ileri.sinif, t.etiket, 1);
  const k2 = kesisimBirlesim(ileri.sinif, t.etiket, 2);
  const secili = katmanKanallari(ileri, t.resim.v, h.katman);
  const kagit = t.etiket.filter((e) => e === 0).length;
  // Örnek segmentasyonu: gerçek etiketteki her rakam ayrı bir bağlantılı bileşen.
  const rakamlar = bilesenler({ n: N, m: N, v: t.etiket.map((e) => (e === 1 ? 255 : 0)) }, 0.5);

  const deger = {
    tuval: h.tuval,
    atlama: h.atlama,
    katman: h.katman,
    kAd: KATMANLAR[h.katman]!.ad,
    kc: secili.kanallar.length,
    kn: secili.n,
    kp: katmanParametresi(h.atlama, KATMANLAR[h.katman]!.ad),
    pA: toplamParametre(1),
    pB: toplamParametre(0),
    hata: h.hata,
    hataA: hataSay(iki.a.ileri.sinif),
    hataB: hataSay(iki.b.ileri.sinif),
    rakamA: iki.a.olcut.iou[1]!,
    rakamB: iki.b.olcut.iou[1]!,
    harfA: iki.a.olcut.iou[2]!,
    harfB: iki.b.olcut.iou[2]!,
    kagit: (100 * kagit) / ALAN,
    // Eğitimde ayrılan 300 deneme tuvalinde ölçülenler.
    dDogruA: UNET_OLCUT.unet.piksel,
    dDogruB: UNET_OLCUT.atlamasiz.piksel,
    dRakamA: UNET_OLCUT.unet.iou[1]!,
    dRakamB: UNET_OLCUT.atlamasiz.iou[1]!,
    dHarfA: UNET_OLCUT.unet.iou[2]!,
    dHarfB: UNET_OLCUT.atlamasiz.iou[2]!,
  };
  const hesap = {
    dogruSayi: ALAN - h.hata,
    dogru: olcut.dogru,
    iou0: olcut.iou[0]!,
    kes1: k1.kesisim,
    bir1: k1.birlesim,
    iou1: olcut.iou[1]!,
    kes2: k2.kesisim,
    bir2: k2.birlesim,
    iou2: olcut.iou[2]!,
    parametre: h.parametre,
  };

  const altlar = (ust: string, alt?: string): StatePatch => ({ ...yazi('alt', ORTA_X, ust, 300), ...(alt ? yazi('alt2', ORTA_X, alt, 326) : { 'yazi-alt2': null }) });
  const ikiBaslik = (sol: string, sag: string): StatePatch => ({ ...yazi('sol', ORTA.sol, sol), ...yazi('sag', ORTA.sag, sag) });
  const tahminBasligi = acik ? 'tahminA' : 'tahminB';
  const mimari = (vurgu: number) => serit(ileri, vurgu);
  const seritAtlamali = (vurgu: number) => {
    const s = mimari(vurgu);
    return { ...s, ...atlamaCizgileri(s, acik) };
  };
  const katmanYigini = (k: number) => {
    const s = katmanKanallari(ileri, t.resim.v, k);
    return yigin(s.kanallar, s.n);
  };
  const cubuklar: StatePatch = Object.fromEntries(
    [0, 1, 2].map((c) => [`cubuk-${c}`, { x: CUBUK.x, y: CUBUK.y + c * CUBUK.aralik, uzunluk: CUBUK.uzunluk, deger: olcut.iou[c]!, etiket: String(c), vurgu: c === 1 ? 1 : 0 }]),
  );
  const nesneKutulari: StatePatch = Object.assign({}, ...rakamlar.map((k, i) => kutuYamasi(`n${i}`, k, SAG, 'gercek', `n${i + 1}`)));

  const steps: Step[] = [
    {
      id: 'tuval',
      duration: 900,
      patch: {
        ...resimYeri('sol', t.resim, SOL, tuvalAdres(t.resim)),
        ...sinifYamasi('sag', t.etiket, N, { x: SAG.x, y: SAG.y, h: SAG.olcek }),
        ...ikiBaslik('tuval', 'etiket'),
        ...altlar('siniflar', 'lejant'),
      },
    },
    {
      id: 'daralan',
      duration: 1100,
      patch: {
        'resim-sol': null,
        'izgara-sag': null,
        'yazi-sol': null,
        'yazi-sag': null,
        ...mimari(ORTA_KATMAN),
        ...katmanYigini(ORTA_KATMAN),
        ...yazi('baslik', ORTA_X, 'mimari'),
        ...altlar('daralan', 'renkler'),
      },
    },
    {
      id: 'genisleyen',
      duration: 1100,
      patch: { ...mimari(Y1_KATMAN), ...katmanYigini(Y1_KATMAN), ...altlar('genisleyen', 'renkler') },
    },
    {
      id: acik ? 'atlama' : 'atlama-kapali',
      duration: 1100,
      patch: { ...seritAtlamali(D1_KATMAN), ...katmanYigini(D1_KATMAN), ...altlar(acik ? 'atlamaAcik' : 'atlamaKapali', acik ? 'atlamaCizgi' : 'atlamaSoluk') },
    },
    {
      id: 'katman',
      duration: 1100,
      patch: { ...seritAtlamali(h.katman), ...katmanYigini(h.katman), ...altlar(`k${h.katman}`, 'kSekil') },
    },
    {
      id: acik ? 'tahmin' : 'tahmin-atlamasiz',
      duration: 1100,
      patch: {
        ...seritSil(),
        ...yiginSil(),
        'yazi-baslik': null,
        ...sinifYamasi('sol', t.etiket, N, { x: SOL.x, y: SOL.y, h: SOL.olcek }),
        ...sinifYamasi('sag', ileri.sinif, N, { x: SAG.x, y: SAG.y, h: SAG.olcek }),
        ...ikiBaslik('etiket', tahminBasligi),
        ...altlar('tahmin', 'lejant'),
      },
    },
    {
      id: 'hata',
      duration: 1100,
      patch: {
        'izgara-sag': null,
        ...resimYeri('sag', t.resim, SAG, maskeliAdres(t.resim, ileri.sinif.map((s, i) => (s === t.etiket[i] ? 0 : 1)))),
        ...yazi('sag', ORTA.sag, 'hataBaslik'),
        ...altlar('hata', 'dogruluk'),
      },
    },
    {
      id: 'olcut',
      duration: 1200,
      patch: {
        'resim-sag': null,
        ...sinifYamasi('sol', ileri.sinif, N, { x: SOL.x, y: SOL.y, h: SOL.olcek }),
        ...cubuklar,
        ...ikiBaslik(tahminBasligi, 'iouBaslik'),
        ...altlar('olcut', 'kagit'),
      },
    },
    {
      id: 'karsilastirma',
      duration: 1200,
      patch: {
        'cubuk-0': null,
        'cubuk-1': null,
        'cubuk-2': null,
        ...sinifYamasi('sol', iki.a.ileri.sinif, N, { x: SOL.x, y: SOL.y, h: SOL.olcek }),
        ...sinifYamasi('sag', iki.b.ileri.sinif, N, { x: SAG.x, y: SAG.y, h: SAG.olcek }),
        ...ikiBaslik('atlamali', 'atlamasiz'),
        ...altlar('karsilastirma', 'hataKarsi'),
      },
    },
    {
      id: 'ornek',
      duration: 1100,
      patch: {
        ...sinifYamasi('sol', t.etiket, N, { x: SOL.x, y: SOL.y, h: SOL.olcek }),
        ...sinifYamasi('sag', t.etiket, N, { x: SAG.x, y: SAG.y, h: SAG.olcek }),
        ...nesneKutulari,
        ...ikiBaslik('anlamsal', 'ornekSeg'),
        ...altlar('ornek'),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'anlamsal-segmentasyon',
  sira: 7,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/iou', 'evrisimli-aglar/pooling'],
  ilgili: ['goruntu-isleme/segmentasyon', 'bilgisayarli-goru/tek-asamali-tespit', 'evrisimli-aglar/katmanlar-ne-gorur', 'evrisimli-aglar/resnet'],
  girdiler: [
    { id: 'tuval', min: 0, max: SEGMENTASYON.length - 1, adim: 1, varsayilan: VARSAYILAN.tuval },
    { id: 'atlama', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.atlama },
    { id: 'katman', min: 0, max: KATMANLAR.length - 1, adim: 1, varsayilan: VARSAYILAN.katman },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.parametre, h.hata, h.olcut.dogru, ...h.olcut.iou];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def evr(x, w, b):',
        '    k = w.shape[-1]',
        '    q = k // 2',
        '    _, n, m = x.shape',
        '    p = np.pad(x, [(0, 0), (q, q),',
        '                   (q, q)])',
        '    y = np.zeros((len(b), n, m))',
        '    for a in range(k):',
        '        for d in range(k):',
        '            z = p[:, a:a + n, d:d + m]',
        '            v = w[:, :, a, d]',
        '            y += np.einsum(',
        "                'oi,inm->onm', v, z)",
        '    return y + b[:, None, None]',
        '',
        'def havuz(x):',
        '    c, n, m = x.shape',
        '    x = x.reshape(c, n // 2, 2,',
        '                  m // 2, 2)',
        '    return x.max(axis=(2, 4))',
        '',
        'def ters(x, w, b):',
        '    y = np.einsum(',
        "        'inm,ioad->onamd', x, w)",
        '    o, n, _, m, _ = y.shape',
        '    y = y.reshape(o, 2 * n, 2 * m)',
        '    return y + b[:, None, None]',
        '',
        'def relu(z):',
        '    return np.maximum(z, 0)',
        '',
        'def unet(x, W, atlama):',
        '    L = lambda ad, z: evr(z, *W[ad])',
        "    e1 = relu(L('e1', x))",
        "    e2 = relu(L('e2', havuz(e1)))",
        "    u = relu(L('orta', havuz(e2)))",
        "    u = relu(ters(u, *W['y1']))",
        '    if atlama:',
        '        u = np.concatenate([u, e2])',
        "    u = relu(L('d1', u))",
        "    u = relu(ters(u, *W['y2']))",
        '    if atlama:',
        '        u = np.concatenate([u, e1])',
        "    u = relu(L('d2', u))",
        "    return L('cikis', u)",
        '',
        'a = {atlama:t}',
        'K, S = AGIRLIK[a], SEKIL[a]',
        'W = {ad: (np.reshape(w, S[ad]),',
        '          np.array(b))',
        '     for ad, (w, b) in K.items()}',
        'x = np.array(TUVAL[{tuval:t}]) / 255',
        's = unet(x.reshape(1, 48, 48), W, a)',
        't = s.argmax(0).ravel()',
        'g = np.array(ETIKET[{tuval:t}])',
        'print((t != g).sum(), (t == g).mean())',
        'for c in range(3):',
        '    ke = ((t == c) & (g == c)).sum()',
        '    bi = ((t == c) | (g == c)).sum()',
        '    print(c, ke / bi)',
      ],
      isaret: {
        tuval: [54, 57],
        daralan: [18, 19, 20, 21, 22, 36, 37, 38],
        genisleyen: [24, 25, 26, 27, 28, 29, 39, 43],
        atlama: [40, 41, 44, 45],
        'atlama-kapali': [40, 44],
        katman: [3, 12, 13, 14, 15, 16, 34, 35],
        tahmin: [55, 56],
        'tahmin-atlamasiz': [49, 55, 56],
        hata: [58],
        olcut: [59, 60, 61, 62],
        karsilastirma: [49],
        ornek: [56],
        ozet: [34, 47],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'from torch import nn',
        'import torch.nn.functional as F',
        '',
        'torch.set_default_dtype(torch.float64)',
        '',
        'def C(i, o, k=3):',
        '    return nn.Conv2d(i, o, k,',
        '                     padding=k // 2)',
        '',
        'def T(i, o):',
        '    return nn.ConvTranspose2d(',
        '        i, o, 2, stride=2)',
        '',
        'class UNet(nn.Module):',
        '    def __init__(s, atlama):',
        '        super().__init__()',
        '        s.atlama = atlama',
        '        a = 1 if atlama else 0',
        '        s.e1 = C(1, 8)',
        '        s.e2 = C(8, 16)',
        '        s.orta = C(16, 16)',
        '        s.y1 = T(16, 8)',
        '        s.d1 = C(8 + 16 * a, 8)',
        '        s.y2 = T(8, 8)',
        '        s.d2 = C(8 + 8 * a, 8)',
        '        s.cikis = C(8, 3, 1)',
        '',
        '    def forward(s, x):',
        '        e1 = F.relu(s.e1(x))',
        '        p = F.max_pool2d(e1, 2)',
        '        e2 = F.relu(s.e2(p))',
        '        p = F.max_pool2d(e2, 2)',
        '        u = F.relu(s.orta(p))',
        '        u = F.relu(s.y1(u))',
        '        if s.atlama:',
        '            u = torch.cat([u, e2], 1)',
        '        u = F.relu(s.d1(u))',
        '        u = F.relu(s.y2(u))',
        '        if s.atlama:',
        '            u = torch.cat([u, e1], 1)',
        '        u = F.relu(s.d2(u))',
        '        return s.cikis(u)',
        '',
        'a = {atlama:t}',
        'ag = UNet(a == 1)',
        'sd = {}',
        'for ad, (w, b) in AGIRLIK[a].items():',
        '    p = getattr(ag, ad).weight',
        "    sd[ad + '.weight'] = torch.tensor(",
        '        w).reshape(p.shape)',
        "    sd[ad + '.bias'] = torch.tensor(b)",
        'ag.load_state_dict(sd)',
        'print(sum(p.numel()',
        '          for p in ag.parameters()))',
        'x = torch.tensor(TUVAL[{tuval:t}])',
        'x = x.reshape(1, 1, 48, 48) / 255',
        'with torch.no_grad():',
        '    t = ag(x).argmax(1).ravel()',
        'g = torch.tensor(ETIKET[{tuval:t}])',
        'print((t != g).sum().item(),',
        '      (t == g).double().mean().item())',
        'for c in range(3):',
        '    ke = ((t == c) & (g == c)).sum()',
        '    bi = ((t == c) | (g == c)).sum()',
        '    print(c, (ke / bi).item())',
      ],
      isaret: {
        tuval: [56, 57, 60],
        daralan: [20, 21, 22, 30, 31, 32, 33, 34],
        genisleyen: [11, 12, 13, 23, 25, 35, 39],
        atlama: [24, 26, 36, 37, 40, 41],
        'atlama-kapali': [19, 24, 26, 36, 40],
        katman: [7, 8, 9, 29],
        tahmin: [58, 59],
        'tahmin-atlamasiz': [46, 58, 59],
        hata: [61, 62],
        olcut: [63, 64, 65, 66],
        karsilastirma: [45, 46],
        ornek: [59],
        ozet: [15, 54, 55],
      },
    },
  },
});
