import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { kisaSayi } from '@/lib/bicim.ts';
import { vektorYazisi } from '@/components/sahneler/AgSahnesi.tsx';
import HAT from '@/lib/dizi-hatirlama.json';
import { al, carp, devrikCarp, hatirlamaGirdisi, hatirlamaIleri, norm, rnnGeri, type Agirlik, type RnnAdimi } from '@/lib/yinelemeli.ts';

// Zamanda geri yayılım: hatırlama görevinde kayıp yalnızca son adımda doğar, gradyan oradan adım adım geriye akar.
// Her adımda W_hh'nin devriğinden ve tanh'ın türevinden geçer. Sahnedeki RNN 4 adımlık gecikmeyle eğitildi;
// ölçek W_hh'yi çarpar. Bu modelde tanh doyumdadır: ölçek büyüdükçe 1 − h² daha da küçülür ve gradyan daha hızlı
// söner. Gradyanın geriye doğru büyüdüğü tek yer ölçek 0,3 civarıdır: gizli durum doyumdan çıkar, ölçekli matrisin
// en büyük tekil değeri yine 1'in üstündedir. Varsayılan 8 adımlık gecikme: model doğru cevap verir ama ilk adımın
// gradyanı sondakinin 1e−13 katına iner.
const VARSAYILAN = { gecikme: 8, olcek: 1, adim: 5 } as const;

const A: Agirlik = HAT.agirlik.rnn;
const H = HAT.gizli;
// Sahnede ilk sembol hep A'dır; görevde dört sembol var: A, B, C, D.
export const HEDEF = 0;
const SEMBOL = ['A', 'B', 'C', 'D'];
// Gradyan kırpmanın eşiği; sitedeki modeller de bu eşikle kırpılarak eğitildi.
export const ESIK = 1;

const ortalama = (v: readonly number[]) => v.reduce((t, x) => t + x, 0) / v.length;

// W_hh'nin en büyük tekil değeri: WᵀW'nin en büyük özdeğerinin karekökü, kuvvet yöntemiyle.
export function enBuyukTekil(W: readonly number[], n: number): number {
  let v = new Array<number>(n).fill(1);
  for (let k = 0; k < 300; k++) {
    const u = devrikCarp(W, carp(W, v), n);
    const b = norm(u);
    v = u.map((x) => x / b);
  }
  return norm(carp(W, v));
}

// Bir girdinin ileri ve geri geçişi. Parametre gradyanının normu PyTorch'un clip_grad_norm_'unun ölçtüğü sayıdır:
// W_ih, ölçekli W_hh, iki sapma ve çıkış katmanı birlikte.
export function gecis(gecikme: number, olcek: number) {
  const xs = hatirlamaGirdisi(HEDEF, gecikme, HAT.gurultu);
  const s = hatirlamaIleri('rnn', A, H, xs, olcek);
  const dh = rnnGeri(A, H, s, HEDEF, olcek);
  const adimlar = s.adimlar as readonly RnnAdimi[];
  const d = s.p.map((v, k) => v - (k === HEDEF ? 1 : 0));
  const hSon = adimlar[adimlar.length - 1]!.h;
  // Ağırlıkların gradyanı adımların paylarının toplamıdır: W_ih için δa_t x_tᵀ, W_hh için δa_t h_t−1ᵀ, iki sapma için δa_t.
  const gx = new Array<number>(H * 5).fill(0);
  const gh = new Array<number>(H * H).fill(0);
  const gb = new Array<number>(H).fill(0);
  adimlar.forEach((a, t) => {
    const da = dh[t]!.map((v, k) => v * (1 - a.h[k]! ** 2));
    const hOnce = t > 0 ? adimlar[t - 1]!.h : new Array<number>(H).fill(0);
    for (let i = 0; i < H; i++) {
      for (let j = 0; j < 5; j++) gx[i * 5 + j]! += da[i]! * xs[t]![j]!;
      for (let j = 0; j < H; j++) gh[i * H + j]! += da[i]! * hOnce[j]!;
      gb[i]! += da[i]!;
    }
  });
  const kare = (v: readonly number[]) => v.reduce((t, x) => t + x * x, 0);
  const top = kare(gx) + kare(gh) + 2 * kare(gb) + kare(d) * (1 + kare(hSon));
  return { xs, s, adimlar, gNorm: dh.map(norm), gTop: Math.sqrt(top) };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const gecikme = Math.min(32, Math.max(2, Math.round(g['gecikme'] ?? VARSAYILAN.gecikme)));
  const olcek = Math.min(2, Math.max(0.25, g['olcek'] ?? VARSAYILAN.olcek));
  const n = gecikme + 2;
  const t = Math.min(n, Math.max(1, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const { xs, s, adimlar, gNorm, gTop } = gecis(gecikme, olcek);
  const turev = adimlar.map((a) => ortalama(a.h.map((v) => 1 - v * v)));
  const cevap = s.p.reduce((e, v, i) => (v > s.p[e]! ? i : e), 0);
  const gIlk = gNorm[0]!;
  const gSon = gNorm[n - 1]!;
  const sv = enBuyukTekil(al(A, 'ag.weight_hh_l0'), H);
  // Karşılaştırma için aynı gecikmede ölçek 1, 2 ve 0,3.
  const bir = olcek === 1 ? { gNorm } : gecis(gecikme, 1);
  const iki = gecis(gecikme, 2);
  const uc = gecis(gecikme, 0.3);
  const uc24 = gecis(24, 0.3);
  return {
    gecikme,
    olcek,
    n,
    t,
    xs,
    adimlar,
    gNorm,
    turev,
    cevap,
    dogru: cevap === HEDEF,
    pHedef: s.p[HEDEF]!,
    kayip: -Math.log(s.p[HEDEF]!),
    gIlk,
    gSon,
    gOnceki: gNorm[n - 2]!,
    oran: gIlk / gSon,
    turevSon: turev[n - 1]!,
    // Gürültü adımlarında tanh türevinin ortalaması: doyumun ölçüsü.
    turevOrt: ortalama(turev.slice(1, n - 1)),
    hOrt: ortalama(adimlar.slice(1, n - 1).map((a) => ortalama(a.h.map(Math.abs)))),
    svMax: sv,
    kazanc: olcek * sv,
    gIlkBir: bir.gNorm[0]!,
    gIlkIki: iki.gNorm[0]!,
    oranIki: iki.gNorm[0]! / iki.gNorm[n - 1]!,
    oranUc: uc.gNorm[0]! / uc.gNorm[n - 1]!,
    oranUc24: uc24.gNorm[0]! / uc24.gNorm[25]!,
    gTop,
    kirpCarpan: Math.min(1, ESIK / (gTop + 1e-6)),
  };
}

type Hesap = ReturnType<typeof hesapla>;

// Sahne: üstte her adımın girdisi, ortada gizli durumu, altta gradyan normunun çubuğu, logaritmik ölçekte.
const SOL = 74;
const GENISLIK = 470;
const ORTA = 280;
const Y = { baslik: 18, x: 30, h: 92, cubukUst: 214, taban: 300, alt: 326 } as const;
const CUBUK_BOY = Y.taban - Y.cubukUst;

function yerlesim(n: number) {
  const aralik = Math.min(40, GENISLIK / n);
  const bas = SOL + (GENISLIK - n * aralik) / 2;
  return {
    aralik,
    merkez: (t: number) => bas + aralik * (t + 0.5),
    hx: Math.min(10, Math.floor(aralik - 3)),
    hh: Math.min(7, Math.floor(aralik - 3)),
    cubuk: Math.min(16, Math.floor(aralik - 4)),
  };
}

const us = (v: number) => (v > 0 ? Math.log10(v) : -320);
const usYazisi = (k: number) => (k === 0 ? '1' : `1e${k}`.replace('-', '−'));

// Çubukların ekseni: en büyük normun üstündeki on kuvvetinden en küçüğün altındakine, en az 4, en çok 40 basamak.
function eksen(gNorm: readonly number[]) {
  const ust = Math.ceil(Math.max(...gNorm.map(us)));
  const enAz = Math.floor(Math.min(...gNorm.map(us)));
  const alt = ust - Math.min(40, Math.max(4, ust - enAz));
  return { ust, alt, boy: (v: number) => Math.max(2, ((Math.max(us(v), alt) - alt) / (ust - alt)) * CUBUK_BOY) };
}

// Yama adım adım kurulurken yazılabilir olmalı; StatePatch salt okunur.
type Yama = Record<string, StatePatch[string]>;

const yazi = (ad: string, x: number, y: number, etiket: string): StatePatch => ({ [`yazi-${ad}`]: { x, y, etiket } });

function sahneTemeli(h: Hesap): StatePatch {
  const y = yerlesim(h.n);
  const yama: Yama = { ...yazi('baslik', ORTA, Y.baslik, 'baslik') };
  h.xs.forEach((x, t) => {
    yama[`vektor-x-${t}`] = { x: y.merkez(t) - y.hx / 2, y: Y.x, v: vektorYazisi(x), hucre: y.hx, yon: 'dikey', olcek: 1, ...(t === 0 ? { metin: 'x', yer: 'sol' } : {}) };
  });
  return yama;
}

function gizliYamasi(h: Hesap): StatePatch {
  const y = yerlesim(h.n);
  return Object.fromEntries(
    h.adimlar.map((a, t) => [`vektor-h-${t}`, { x: y.merkez(t) - y.hh / 2, y: Y.h, v: vektorYazisi(a.h), hucre: y.hh, yon: 'dikey', olcek: 1, ...(t === 0 ? { metin: 'h', yer: 'sol' } : {}) }]),
  );
}

// Son k adımın gradyan çubukları ve eksen yazıları.
function cubukYamasi(h: Hesap, k: number): StatePatch {
  const y = yerlesim(h.n);
  const e = eksen(h.gNorm);
  const yama: Yama = {
    'yazi-eksen-ust': { x: 38, y: Y.cubukUst + 5, metin: usYazisi(e.ust) },
    'yazi-eksen-alt': { x: 38, y: Y.taban, metin: usYazisi(e.alt) },
  };
  for (let t = h.n - k; t < h.n; t++) {
    const boy = e.boy(h.gNorm[t]!);
    yama[`blok-g-${t}`] = { x: y.merkez(t) - y.cubuk / 2, y: Y.taban - boy, w: y.cubuk, h: boy, renk: 'pirinc' };
  }
  return yama;
}

const alt = (etiket: string) => yazi('alt', ORTA, Y.alt, etiket);

// Seçili adımın girdisi, gizli durumu ve çubuğu vurgulanır.
const vurgu = (t: number, acik: 0 | 1): StatePatch => ({ [`vektor-x-${t}`]: { vurgu: acik }, [`vektor-h-${t}`]: { vurgu: acik }, [`blok-g-${t}`]: { vurgu: acik } });

function olcekAdimi(h: Hesap): string {
  if (h.oran > 10) return 'patlama';
  if (h.olcek === 1) return 'olcek-bir';
  return h.gIlk < h.gIlkBir ? 'olcek-kuculdu' : 'olcek-buyudu';
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const ti = h.t - 1;
  // 8 adımlık gecikmede baştan eğitilen RNN'in doğruluğu, yüzde olarak.
  const deger = { gecikme: h.gecikme, olcek: h.olcek, n: h.n, t: h.t, egitim: HAT.egitim.rnn, esik: ESIK, gizli: H, rnn8: Math.round(HAT.tablo.rnn[3]! * 100) };
  const hesap = {
    pHedef: h.pHedef,
    kayip: h.kayip,
    gSon: h.gSon,
    gOnceki: h.gOnceki,
    turevSon: h.turevSon,
    gIlk: h.gIlk,
    oran: h.oran,
    hOrt: h.hOrt,
    turevOrt: h.turevOrt,
    gSecili: h.gNorm[ti]!,
    turevSecili: h.turev[ti]!,
    // Seçili adımdan bir öncekine geçerken gradyanın çarpanı; ilk adımda tanımsız, 0 yazılmaz.
    oranSecili: ti > 0 ? h.gNorm[ti - 1]! / h.gNorm[ti]! : 1,
    svMax: h.svMax,
    kazanc: h.kazanc,
    gIlkBir: h.gIlkBir,
    gIlkIki: h.gIlkIki,
    oranIki: h.oranIki,
    oranUc: h.oranUc,
    oranUc24: h.oranUc24,
    gTop: h.gTop,
    kirpCarpan: h.kirpCarpan,
    kirpilmis: h.gTop * h.kirpCarpan,
  };
  const cevapYazisi = {
    'yazi-cevap': { x: ORTA, y: Y.alt, metinTr: `p(A) = ${kisaSayi(h.pHedef, 'tr')}, cevap ${SEMBOL[h.cevap]}`, metinEn: `p(A) = ${kisaSayi(h.pHedef, 'en')}, answer ${SEMBOL[h.cevap]}` },
  };
  const ileri = h.dogru ? 'ileri-dogru' : h.olcek === 1 ? 'ileri-tek' : 'ileri-yanlis';
  const steps: Step[] = [
    { id: 'gorev', duration: 900, patch: yamaBirlestir(sahneTemeli(h), alt('gorev'), { 'vektor-x-0': { vurgu: 1 } }) },
    { id: ileri, duration: 1100, patch: { ...gizliYamasi(h), 'vektor-x-0': { vurgu: 0 }, 'yazi-alt': null, ...cevapYazisi } },
    { id: 'kayip', duration: 1000, patch: { 'yazi-cevap': null, ...cubukYamasi(h, 1), ...alt('kayip') } },
    { id: 'bir-adim', duration: 1000, patch: { ...cubukYamasi(h, 2), ...alt('birAdim') } },
    { id: h.oran > 1 ? 'akis-buyudu' : 'akis-sondu', duration: 1200, patch: { ...cubukYamasi(h, h.n), ...alt('akis') } },
    { id: ti > 0 ? 'secili' : 'secili-ilk', duration: 1000, patch: { ...vurgu(ti, 1), ...alt(ti > 0 ? 'secili' : 'seciliIlk') } },
    { id: olcekAdimi(h), duration: 1100, patch: { ...vurgu(ti, 0), ...alt('olcek') } },
    { id: h.gTop > ESIK ? 'kirpma-var' : 'kirpma-yok', duration: 1000, patch: { ...alt(h.gTop > ESIK ? 'kirpmaVar' : 'kirpmaYok') } },
    { id: 'ozet', duration: 500, patch: { ...alt('ozet') } },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'zamanda-geri-yayilim',
  sira: 5,
  sahne: { tur: 'ag' },
  onKosul: ['diziler/rnn', 'derin-egitim/kaybolan-gradyan'],
  ilgili: ['diziler/lstm-gru', 'sinir-agi/geri-yayilim'],
  girdiler: [
    { id: 'gecikme', min: 2, max: 32, adim: 1, varsayilan: VARSAYILAN.gecikme },
    { id: 'olcek', min: 0.25, max: 2, adim: 0.05, varsayilan: VARSAYILAN.olcek },
    { id: 'adim', min: 1, max: 34, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      // Küçük normlar on tabanında logaritmayla karşılaştırılır: 1e−9 toleransı 1e−20 gibi bir sayıyı ayırt etmez.
      return [h.pHedef, Math.log10(h.gSon), Math.log10(h.gIlk), Math.log10(h.gNorm[h.t - 1]!), Math.log10(h.gTop), h.svMax];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'L, s = {gecikme:t}, {olcek}',
        'G = np.array(GURULTU).reshape(-1, 4)',
        'x = np.zeros((L + 2, 5))',
        'x[0, 0] = 1  # ilk sembol A',
        'x[1:L + 1, :4] = G[:L]',
        'x[-1, 4] = 1  # soru',
        '',
        "a = lambda k: np.array(A['ag.' + k])",
        "Wx = a('weight_ih_l0').reshape(16, 5)",
        "Wh = a('weight_hh_l0').reshape(16, 16)",
        'Wh = s * Wh',
        "b = a('bias_ih_l0') + a('bias_hh_l0')",
        "Wo = np.array(A['cikis.weight'])",
        'Wo = Wo.reshape(4, 16)',
        "bo = np.array(A['cikis.bias'])",
        '',
        'h = [np.zeros(16)]',
        'for t in range(L + 2):',
        '    z = Wx @ x[t] + Wh @ h[-1] + b',
        '    h.append(np.tanh(z))',
        'o = Wo @ h[-1] + bo',
        'p = np.exp(o - o.max())',
        'p /= p.sum()',
        "print('p(A) =', p[0])",
        '',
        'd = p.copy()',
        'd[0] -= 1  # kayıp: −log p(A)',
        'dh = Wo.T @ d',
        'g, gx, gh = [], 0 * Wx, 0 * Wh',
        'gb = np.zeros(16)',
        'for t in range(L + 1, -1, -1):',
        '    g.insert(0, np.linalg.norm(dh))',
        '    da = dh * (1 - h[t + 1] ** 2)',
        '    gx += np.outer(da, x[t])',
        '    gh += np.outer(da, h[t])',
        '    gb += da',
        '    dh = Wh.T @ da',
        "print('ilk:', g[0], 'son:', g[-1])",
        '',
        'n = np.sqrt((gx ** 2).sum()',
        '    + (gh ** 2).sum() + 2 * gb @ gb',
        '    + d @ d * (1 + h[-1] @ h[-1]))',
        'k = min(1, 1 / (n + 1e-6))',
        "print('norm:', n, 'çarpan:', k)",
      ],
      isaret: {
        gorev: [3, 4, 5, 6, 7, 8],
        'ileri-dogru': [19, 20, 21, 22, 23, 24, 25, 26],
        'ileri-tek': [19, 20, 21, 22, 23, 24, 25, 26],
        'ileri-yanlis': [12, 13, 19, 20, 21, 22, 26],
        kayip: [28, 29, 30],
        'bir-adim': [35, 39],
        'akis-sondu': [33, 34, 35, 39, 40],
        'akis-buyudu': [33, 34, 35, 39, 40],
        secili: [34, 35],
        'secili-ilk': [34, 36],
        'olcek-bir': [12, 13, 39],
        'olcek-kuculdu': [12, 13, 35, 39],
        'olcek-buyudu': [12, 13, 35, 39],
        patlama: [13, 39, 40],
        'kirpma-var': [42, 43, 44, 45, 46],
        'kirpma-yok': [42, 43, 44, 45, 46],
        ozet: [33, 34, 35, 39],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'L, s = {gecikme:t}, {olcek}',
        'm = nn.ModuleDict({',
        "    'ag': nn.RNN(5, 16),",
        "    'cikis': nn.Linear(16, 4)})",
        'T = torch.tensor',
        'sd = {k: T(A[k]) for k in A}',
        'for k, v in m.state_dict().items():',
        '    sd[k] = sd[k].view_as(v)',
        'm.load_state_dict(sd)',
        'with torch.no_grad():',
        '    m.ag.weight_hh_l0 *= s',
        '',
        'x = torch.zeros(L + 2, 1, 5)',
        'x[0, 0, 0] = 1',
        'G = torch.tensor(GURULTU).view(-1, 4)',
        'x[1:L + 1, 0, :4] = G[:L]',
        'x[-1, 0, 4] = 1',
        '',
        '# Adım adım: her h_t ayrı bir tensör',
        'h, hs = torch.zeros(1, 1, 16), []',
        'for t in range(L + 2):',
        '    _, h = m.ag(x[t:t + 1], h)',
        '    h.retain_grad()',
        '    hs.append(h)',
        'o = m.cikis(h[0, 0])',
        'kayip = -torch.log_softmax(o, 0)[0]',
        'kayip.backward()',
        'g = [v.grad.norm() for v in hs]',
        'print(g[0].item(), g[-1].item())',
        '',
        'n = nn.utils.clip_grad_norm_(',
        '    m.parameters(), max_norm=1.0)',
        "print('kırpmadan önce:', n.item())",
      ],
      isaret: {
        gorev: [17, 18, 19, 20, 21],
        'ileri-dogru': [24, 25, 26, 29],
        'ileri-tek': [24, 25, 26, 29],
        'ileri-yanlis': [14, 15, 25, 26, 29],
        kayip: [30, 31],
        'bir-adim': [27, 31],
        'akis-sondu': [31, 32, 33],
        'akis-buyudu': [31, 32, 33],
        secili: [27, 32],
        'secili-ilk': [27, 32],
        'olcek-bir': [14, 15],
        'olcek-kuculdu': [14, 15, 32, 33],
        'olcek-buyudu': [14, 15, 32, 33],
        patlama: [14, 15, 32, 33],
        'kirpma-var': [35, 36, 37],
        'kirpma-yok': [35, 36, 37],
        ozet: [31, 32, 33],
      },
    },
  },
});
