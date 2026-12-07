import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { C1, evrisim, girdi, kanal, ornek } from '@/lib/evrisimli.ts';
import { cikisBoyu } from '@/lib/mimari.ts';
import { haritaAdres, rakamAdres, resimYamasi } from '@/lib/evrisimli-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Stride ve padding: çekirdek girdinin üstünde stride kadar atlayarak gezer, padding girdinin çevresine sıfırlardan
// bir çerçeve ekler. Çıktı boyu, dolgulu girdide çekirdeğin kaç konuma sığdığıdır:
// ⌊(n + 2p − k) / s⌋ + 1. Önce genel bir ızgarada çekirdeğin uğradığı konumlar, sonra küçük ağın ilk katmanı
// 16 × 16 rakama aynı stride ve padding ile uygulanır.
const VARSAYILAN = { boy: 7, cekirdek: 3, stride: 2, dolgu: 1 } as const;
// Gerçek örnek: evrişim katmanı konusundaki rakam ve yatay kenar filtresi.
const RAKAM = 3;
const FILTRE = 6;
const RAKAM_BOY = 16;

// Hücre değerleri ısı biçimindedir: dolgu göl mavisi, çekirdeğin uğradığı girdi hücresi rota kırmızısı ve kaç kez
// uğrandıysa o kadar koyu. Hücreler seçilsin diye satranç tahtası gibi hafif bir ton farkı eklenir.
const DAMA = 0.07;

const sinirla = (v: number | undefined, alt: number, ust: number, varsayilan: number) => Math.min(ust, Math.max(alt, Math.round(v ?? varsayilan)));

export function hesapla(g: Readonly<Record<string, number>>) {
  const boy = sinirla(g['boy'], 5, 9, VARSAYILAN.boy);
  const cekirdek = sinirla(g['cekirdek'], 1, 5, VARSAYILAN.cekirdek);
  const stride = sinirla(g['stride'], 1, 3, VARSAYILAN.stride);
  const dolgu = sinirla(g['dolgu'], 0, 2, VARSAYILAN.dolgu);
  const dolguluBoy = boy + 2 * dolgu;
  const cikis = cikisBoyu(boy, cekirdek, stride, dolgu);
  // Dolgulu ızgaranın her hücresinin üstünden kaç pencere geçtiği.
  const kapsam = Array<number>(dolguluBoy * dolguluBoy).fill(0);
  for (let i = 0; i < cikis; i++) {
    for (let j = 0; j < cikis; j++) {
      for (let a = 0; a < cekirdek; a++) for (let b = 0; b < cekirdek; b++) kapsam[(i * stride + a) * dolguluBoy + j * stride + b]! += 1;
    }
  }
  const dolguMu = (r: number, c: number) => r < dolgu || c < dolgu || r >= dolgu + boy || c >= dolgu + boy;
  let kapsanmayan = 0;
  for (let r = 0; r < dolguluBoy; r++) for (let c = 0; c < dolguluBoy; c++) if (!dolguMu(r, c) && kapsam[r * dolguluBoy + c] === 0) kapsanmayan++;
  // Son pencereden sonra sağda ve altta kalan, çekirdeğin sığmadığı şerit.
  const kalan = dolguluBoy - ((cikis - 1) * stride + cekirdek);
  // Küçük ağın ilk katmanı aynı stride ve padding ile; çekirdek her zaman 3 × 3.
  const bayt = ornek(RAKAM);
  const h = evrisim(girdi(bayt), C1, stride, dolgu);
  const harita = kanal(h, FILTRE);
  return {
    boy,
    cekirdek,
    stride,
    dolgu,
    dolguluBoy,
    cikis,
    kapsam,
    dolguMu,
    kapsanmayan,
    kalan,
    bayt,
    agBoy: h.h,
    harita,
    enBuyuk: Math.max(...harita),
    enKucuk: Math.min(...harita),
  };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const T = h.dolguluBoy;
  const o = h.cikis;
  const deger = {
    boy: h.boy,
    cekirdek: h.cekirdek,
    stride: h.stride,
    dolgu: h.dolgu,
    dolguluBoy: T,
    cikis: o,
    konum: o * o,
    kalan: h.kalan,
    kapsanmayan: h.kapsanmayan,
    agBoy: h.agBoy,
  };
  const hesap = { enBuyuk: h.enBuyuk, enKucuk: h.enKucuk };

  // Iki ızgara aynı hücre boyuyla çizilir: çıktının girdiden ne kadar küçük olduğu böylece görünür.
  const hucre = Math.min(36, Math.floor(BOY / T));
  const solX = YER.sol.x + (BOY - T * hucre) / 2;
  const solY = YER.sol.y + (BOY - T * hucre) / 2;
  const sagX = YER.sag.x + (BOY - o * hucre) / 2;
  const sagY = YER.sag.y + (BOY - o * hucre) / 2;
  const dama = (r: number, c: number) => ((r + c) % 2) * DAMA;
  const iki = (x: number) => Number(x.toFixed(2));

  // kapsamli: kırmızı tonu çekirdeğin kaç kez uğradığını gösterir; değilse yalnızca dolgu mavi, girdi kağıt rengi.
  const enCok = Math.max(1, ...h.kapsam);
  const girdiIzgarasi = (kapsamli: boolean): StatePatch => {
    const v = Array.from({ length: T * T }, (_, i) => {
      const [r, c] = [Math.floor(i / T), i % T];
      const k = h.kapsam[i]!;
      if (h.dolguMu(r, c)) return -(kapsamli && k > 0 ? 0.6 : 0.3) - dama(r, c);
      return kapsamli && k > 0 ? 0.3 + (0.55 * k) / enCok + dama(r, c) : dama(r, c);
    });
    return { 'izgara-girdi': { x: solX, y: solY, h: hucre, n: T, m: T, mod: 'isi', v: v.map(iki).join(',') } };
  };
  const cikti = (vurgu: number): StatePatch => ({
    'izgara-cikti': { x: sagX, y: sagY, h: hucre, n: o, m: o, mod: 'gri', vurgu, v: Array.from({ length: o * o }, (_, i) => 0.12 + ((Math.floor(i / o) + (i % o)) % 2) * 0.1).map(iki).join(',') },
    ...yazi('sag', ORTA.sag, 'cikti'),
  });
  // Çıktının i. satır, j. sütunundaki hücresini üreten pencere.
  const pencere = (i: number, j: number): StatePatch => ({
    'kutu-pencere': { x: solX + j * h.stride * hucre, y: solY + i * h.stride * hucre, w: h.cekirdek * hucre, h: h.cekirdek * hucre },
  });

  const kalanYama: StatePatch =
    h.kalan > 0
      ? {
          'kutu-kalan-x': { x: solX + (T - h.kalan) * hucre, y: solY, w: h.kalan * hucre, h: T * hucre },
          'kutu-kalan-y': { x: solX, y: solY + (T - h.kalan) * hucre, w: T * hucre, h: h.kalan * hucre },
        }
      : { ...pencere(o - 1, o - 1), ...cikti(o * o - 1) };

  // Gerçek örnek: dolgulu rakam solda, harita sağda. Harita, girdinin pikseliyle aynı ölçekte çizilir; stride 2
  // haritayı yarıya indirir, padding 1 boyunu korur.
  const agGirdi = RAKAM_BOY + 2 * h.dolgu;
  const olcek = BOY / agGirdi;
  const dolgulu = Array.from({ length: agGirdi * agGirdi }, (_, i) => {
    const [r, c] = [Math.floor(i / agGirdi) - h.dolgu, (i % agGirdi) - h.dolgu];
    return r >= 0 && r < RAKAM_BOY && c >= 0 && c < RAKAM_BOY ? h.bayt[r * RAKAM_BOY + c]! : 0;
  });
  const haritaBoy = Number((h.agBoy * olcek).toFixed(2));
  const haritaX = Number((YER.sag.x + (BOY - haritaBoy) / 2).toFixed(2));
  const haritaY = Number((YER.sag.y + (BOY - haritaBoy) / 2).toFixed(2));

  const steps: Step[] = [
    {
      id: 'girdi',
      duration: 800,
      patch: {
        'izgara-girdi': { x: solX + h.dolgu * hucre, y: solY + h.dolgu * hucre, h: hucre, n: h.boy, m: h.boy, mod: 'isi', v: Array.from({ length: h.boy * h.boy }, (_, i) => dama(Math.floor(i / h.boy), i % h.boy)).map(iki).join(',') },
        ...yazi('sol', ORTA.sol, 'girdi'),
      },
    },
    { id: h.dolgu > 0 ? 'dolgu' : 'dolgu-yok', duration: 900, patch: { ...girdiIzgarasi(false), ...yazi('sol', ORTA.sol, h.dolgu > 0 ? 'dolgulu' : 'girdi') } },
    { id: 'ilk', duration: 1000, patch: { ...pencere(0, 0), ...cikti(0) } },
    o > 1 ? { id: 'kayma', duration: 1000, patch: { ...pencere(0, 1), ...cikti(1) } } : { id: 'kayma-yok', duration: 900 },
    { id: h.kapsanmayan > 0 ? 'konumlar-atlanan' : 'konumlar', duration: 1100, patch: { 'kutu-pencere': null, ...girdiIzgarasi(true), ...cikti(-1) } },
    { id: h.kalan > 0 ? 'kalan' : 'kalan-yok', duration: 1000, patch: kalanYama },
    {
      id: 'formul',
      duration: 1000,
      patch: { 'kutu-pencere': null, 'kutu-kalan-x': null, 'kutu-kalan-y': null, ...cikti(-1), ...yazi('formul', 280, 'formul', 304) },
    },
    {
      id: 'rakam',
      duration: 1200,
      patch: {
        'izgara-girdi': null,
        'izgara-cikti': null,
        ...resimYamasi('rakam', YER.sol.x, YER.sol.y, BOY, rakamAdres(dolgulu)),
        // Dolgunun içindeki asıl 16 × 16 rakam.
        ...(h.dolgu > 0 ? { 'kutu-rakam': { x: YER.sol.x + h.dolgu * olcek, y: YER.sol.y + h.dolgu * olcek, w: RAKAM_BOY * olcek, h: RAKAM_BOY * olcek } } : {}),
        'resim-harita': { x: haritaX, y: haritaY, w: haritaBoy, h: haritaBoy, src: haritaAdres(h.harita, h.agBoy) },
        ...yazi('sol', ORTA.sol, 'rakamGirdi'),
        ...yazi('sag', ORTA.sag, 'rakamHarita'),
        ...yazi('formul', 280, 'rakamFormul', 304),
      },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'evrisimli-aglar',
  slug: 'stride-padding',
  sira: 2,
  sahne: { tur: 'piksel' },
  onKosul: ['evrisimli-aglar/evrisim-katmani'],
  ilgili: ['evrisimli-aglar/pooling', 'evrisimli-aglar/lenet-alexnet', 'goruntu-isleme/evrisim'],
  girdiler: [
    { id: 'boy', min: 5, max: 9, adim: 1, varsayilan: VARSAYILAN.boy },
    { id: 'cekirdek', min: 1, max: 5, adim: 1, varsayilan: VARSAYILAN.cekirdek },
    { id: 'stride', min: 1, max: 3, adim: 1, varsayilan: VARSAYILAN.stride },
    { id: 'dolgu', min: 0, max: 2, adim: 1, varsayilan: VARSAYILAN.dolgu },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.cikis, h.kapsanmayan, h.kalan, h.agBoy, h.enBuyuk, h.enKucuk];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'n, k = {boy:t}, {cekirdek:t}',
        's, p = {stride:t}, {dolgu:t}',
        'o = (n + 2 * p - k) // s + 1',
        'print(o)',
        'kap = np.zeros((n + 2 * p,) * 2, int)',
        'for i in range(o):',
        '    for j in range(o):',
        '        r, c = i * s, j * s',
        '        kap[r:r + k, c:c + k] += 1',
        'ic = kap[p:p + n, p:p + n]',
        'print(kap)',
        'print((ic == 0).sum())',
        'x = np.array(rakam(3), float) / 255',
        'x = np.pad(x, p)',
        'W = np.array(W1).reshape(8, 3, 3)',
        'm = (16 + 2 * p - 3) // s + 1',
        'h = np.zeros((m, m))',
        'for i in range(m):',
        '    for j in range(m):',
        '        q = x[i*s:i*s+3, j*s:j*s+3]',
        '        t = (q * W[6]).sum()',
        '        h[i, j] = t + B1[6]',
        'print(h.shape, h.max(), h.min())',
      ],
      isaret: {
        girdi: [3],
        dolgu: [4, 7],
        'dolgu-yok': [4, 7],
        ilk: [8, 9, 10, 11],
        kayma: [10],
        'kayma-yok': [5],
        konumlar: [11, 13],
        'konumlar-atlanan': [12, 14],
        kalan: [5, 13],
        'kalan-yok': [5, 13],
        formul: [5, 6],
        rakam: [15, 16, 18, 22, 25],
        ozet: [5],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        '',
        'torch.set_default_dtype(torch.float64)',
        's, p = {stride:t}, {dolgu:t}',
        'x = torch.zeros(1, 1, {boy:t}, {boy:t})',
        'conv = nn.Conv2d(1, 1, {cekirdek:t},',
        '                 stride=s, padding=p)',
        'print(conv(x).shape)',
        'r = torch.tensor(rakam(3)) / 255',
        'r = r.reshape(1, 1, 16, 16)',
        'c1 = nn.Conv2d(1, 8, 3, stride=s,',
        '               padding=p)',
        'W = torch.tensor(W1).view(8, 1, 3, 3)',
        'with torch.no_grad():',
        '    c1.weight.copy_(W)',
        '    c1.bias.copy_(torch.tensor(B1))',
        'h = c1(r)',
        'print(h.shape)',
        'print(h[0, 6].max().item())',
      ],
      isaret: {
        girdi: [6],
        dolgu: [5, 8],
        'dolgu-yok': [5, 8],
        ilk: [7],
        kayma: [5, 8],
        'kayma-yok': [7],
        konumlar: [9],
        'konumlar-atlanan': [9],
        kalan: [9],
        'kalan-yok': [9],
        formul: [9],
        rakam: [10, 11, 12, 13, 18, 19, 20],
        ozet: [7, 8],
      },
    },
  },
});
