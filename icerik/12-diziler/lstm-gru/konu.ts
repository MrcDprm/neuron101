import type { StatePatch, Step } from '@root101/cekirdek';
import { kisaSayi } from '@/lib/bicim.ts';
import { konuTanimla, type Uretim, yamaBirlestir } from '@/lib/konu.ts';
import { vektorYazisi } from '@/components/sahneler/AgSahnesi.tsx';
import HAT from '@/lib/dizi-hatirlama.json';
import { hatirlamaGirdisi, hatirlamaIleri, lstmGeri, norm, rnnGeri, type Agirlik, type GruAdimi, type LstmAdimi } from '@/lib/yinelemeli.ts';

// LSTM ve GRU: zamanda geri yayılımdaki hatırlama görevi, aynı boyda iki kapılı ağla. Model 0 LSTM, 1 GRU; ikisi de
// 16 adımlık gecikmeyle eğitildi. Sahnede her adımın girdisi, LSTM'de hücre durumu, GRU'da gizli durum sütun sütun
// akar; seçilen adımın kapıları altta yan yana durur. LSTM'de hücre durumunun gradyanı da çizilir, GRU'nunki
// çizilmez: karar kaydı 008, bölüm 2. Varsayılan 16 adımlık gecikme: modellerin eğitildiği uzunluk; aynı gecikmede
// RNN'de ilk adıma ulaşan gradyan sondakinin 1e−28 katına iner, LSTM'de 1e−4 katına.
const VARSAYILAN = { model: 0, gecikme: 16, adim: 9 } as const;
// İki model de sahnedeki sabit gürültüyle 1'den 32'ye her gecikmede doğru cevap verir; ölçüldü, bu yüzden cevap
// adımının yanlış cevap için ayrı bir metni yoktur. Ayrı ayrı eğitilen ağların tablosu başka şey söyler: 32 adımla
// baştan eğitilen LSTM şans düzeyinde kaldı.

const H = HAT.gizli;
export const HEDEF = 0;
const SEMBOL = ['A', 'B', 'C', 'D'];
const AG: Readonly<Record<'rnn' | 'lstm' | 'gru', Agirlik>> = HAT.agirlik;

// Parametre sayısı ağırlık dizilerinin boylarının toplamıdır.
export const parametre = (A: Agirlik) => Object.values(A).reduce((t, v) => t + v.length, 0);
// Ayrı ayrı eğitilen ağların deneme doğruluğu, gecikmeler 1, 2, 4, 8, 16, 32; yüzde olarak.
const yuzde = (tur: 'rnn' | 'lstm' | 'gru') => Object.fromEntries(HAT.gecikmeler.map((L, i) => [`${tur}${L}`, Math.round(HAT.tablo[tur][i]! * 100)]));

const ortalama = (v: readonly number[]) => v.reduce((t, x) => t + x, 0) / v.length;

// Bir kapının adımlar boyunca çarpımı, birim birim; en büyüğü. LSTM'de hücre durumunun ilk adımdaki değerinin
// sona doğrudan taşınan payı ve hücre yolundaki gradyanın çarpanı budur: δc_t−1 = δc_t ⊙ f_t. GRU'da z aynı rolü
// gizli durum için oynar: h_t = (1 − z_t) ⊙ n_t + z_t ⊙ h_t−1.
function enIyiCarpim(kapilar: readonly (readonly number[])[]): number {
  let enIyi = 0;
  for (let k = 0; k < H; k++) enIyi = Math.max(enIyi, kapilar.reduce((c, g) => c * g[k]!, 1));
  return enIyi;
}

// Gürültü adımlarında ortalaması 0,9'u geçen birim sayısı.
const acikBirim = (kapilar: readonly (readonly number[])[]) =>
  Array.from({ length: H }, (_, k) => ortalama(kapilar.map((g) => g[k]!))).filter((v) => v > 0.9).length;

function rnnOrani(gecikme: number) {
  const xs = hatirlamaGirdisi(HEDEF, gecikme, HAT.gurultu);
  const g = rnnGeri(AG.rnn, H, hatirlamaIleri('rnn', AG.rnn, H, xs), HEDEF).map(norm);
  return g[0]! / g[g.length - 1]!;
}

function lstmOrani(gecikme: number) {
  const xs = hatirlamaGirdisi(HEDEF, gecikme, HAT.gurultu);
  const g = lstmGeri(AG.lstm, H, hatirlamaIleri('lstm', AG.lstm, H, xs), HEDEF);
  return norm(g.dc[0]!) / norm(g.dh[g.dh.length - 1]!);
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const model = Math.round(g['model'] ?? VARSAYILAN.model) === 1 ? 1 : 0;
  const gecikme = Math.min(32, Math.max(1, Math.round(g['gecikme'] ?? VARSAYILAN.gecikme)));
  const n = gecikme + 2;
  const t = Math.min(n, Math.max(1, Math.round(g['adim'] ?? VARSAYILAN.adim)));
  const tur = model === 0 ? 'lstm' : 'gru';
  const xs = hatirlamaGirdisi(HEDEF, gecikme, HAT.gurultu);
  const s = hatirlamaIleri(tur, AG[tur], H, xs);
  const cevap = s.p.reduce((e, v, i) => (v > s.p[e]! ? i : e), 0);
  const ortak = { model, gecikme, n, t, xs, p: s.p, cevap, pHedef: s.p[HEDEF]! };
  // Gürültü adımları: ilk adımdan sonra, sorudan önce. Çarpım ikinci adımdan sona: ilk adımın durumundan sona giden yol.
  const gurultu = <T>(v: readonly T[]) => v.slice(1, n - 1);
  if (model === 0) {
    const a = s.adimlar as readonly LstmAdimi[];
    const geri = lstmGeri(AG.lstm, H, s, HEDEF);
    const f = a.map((x) => x.f);
    const dc = geri.dc.map(norm);
    const gHSon = norm(geri.dh[n - 1]!);
    const lstm = {
      fT: ortalama(a[t - 1]!.f),
      iT: ortalama(a[t - 1]!.i),
      oT: ortalama(a[t - 1]!.o),
      fOrt: ortalama(gurultu(f).map(ortalama)),
      koruyan: acikBirim(gurultu(f)),
      carpim: enIyiCarpim(f.slice(1)),
      cSon: ortalama(a[n - 1]!.c.map(Math.abs)),
      gC1: dc[0]!,
      gHSon,
      oranC: dc[0]! / gHSon,
      oranRnn: rnnOrani(gecikme),
    };
    return { ...ortak, lstmAdimlari: a, gruAdimlari: null, seritler: a.map((x) => x.c), kapilar: f, dc, lstm, gru: null };
  }
  const a = s.adimlar as readonly GruAdimi[];
  const z = a.map((x) => x.z);
  const gru = {
    zT: ortalama(a[t - 1]!.z),
    rT: ortalama(a[t - 1]!.r),
    zOrt: ortalama(gurultu(z).map(ortalama)),
    kopya: acikBirim(gurultu(z)),
    carpim: enIyiCarpim(z.slice(1)),
  };
  return { ...ortak, lstmAdimlari: null, gruAdimlari: a, seritler: a.map((x) => x.h), kapilar: z, dc: null, lstm: null, gru };
}

type Hesap = ReturnType<typeof hesapla>;

// Sahne: üstte her adımın girdisi, ortada şerit: LSTM'de hücre durumu, GRU'da gizli durum. LSTM'de altında hücre
// durumunun gradyan normu, logaritmik ölçekte. En altta seçilen adımın kapıları, yanında ortalamaları.
const SOL = 74;
const GENISLIK = 470;
const ORTA = 280;
const Y = { baslik: 18, x: 28, serit: 78, cubukUst: 186, taban: 240, kapi: 252, alt: 328 } as const;
const KAPI = { x: 96, hucre: 12, aralik: 20, yaziX: 400 } as const;
// Hücre durumu tanh'tan geçmez, 1'i aşar; renk 3'te tam doygun.
const C_OLCEK = 3;

function yerlesim(n: number) {
  const aralik = Math.min(40, GENISLIK / n);
  const bas = SOL + (GENISLIK - n * aralik) / 2;
  return {
    merkez: (t: number) => bas + aralik * (t + 0.5),
    hx: Math.min(8, Math.floor(aralik - 3)),
    hs: Math.min(6, Math.floor(aralik - 3)),
    cubuk: Math.min(16, Math.floor(aralik - 4)),
  };
}

const us = (v: number) => (v > 0 ? Math.log10(v) : -320);
const usYazisi = (k: number) => (k === 0 ? '1' : `1e${k}`.replace('-', '−'));

// Yama adım adım kurulurken yazılabilir olmalı; StatePatch salt okunur.
type Yama = Record<string, StatePatch[string]>;

const yazi = (ad: string, x: number, y: number, etiket: string): StatePatch => ({ [`yazi-${ad}`]: { x, y, etiket } });
const alt = (etiket: string) => yazi('alt', ORTA, Y.alt, etiket);

function girdiYamasi(h: Hesap): StatePatch {
  const y = yerlesim(h.n);
  const yama: Yama = { ...yazi('baslik', ORTA, Y.baslik, h.model === 0 ? 'baslikLstm' : 'baslikGru') };
  h.xs.forEach((x, t) => {
    yama[`vektor-x-${t}`] = { x: y.merkez(t) - y.hx / 2, y: Y.x, v: vektorYazisi(x), hucre: y.hx, yon: 'dikey', olcek: 1, ...(t === 0 ? { metin: 'x', yer: 'sol' } : {}) };
  });
  return yama;
}

// Şerit: her adımda bir sütun. ad şeridin solunda yazar: c, h ya da kapının adı.
function seritYamasi(h: Hesap, degerler: readonly (readonly number[])[], ad: string, olcek: number): StatePatch {
  const y = yerlesim(h.n);
  return Object.fromEntries(
    degerler.map((v, t) => [`vektor-s-${t}`, { x: y.merkez(t) - y.hs / 2, y: Y.serit, v: vektorYazisi(v), hucre: y.hs, yon: 'dikey', olcek, ...(t === 0 ? { metin: ad, yer: 'sol' } : {}) }]),
  );
}

const durumSeridi = (h: Hesap) => seritYamasi(h, h.seritler, h.model === 0 ? 'c' : 'h', h.model === 0 ? C_OLCEK : 1);

// LSTM'de hücre durumunun gradyan çubukları.
function cubukYamasi(h: Hesap): StatePatch {
  if (!h.dc) return {};
  const y = yerlesim(h.n);
  const ust = Math.ceil(Math.max(...h.dc.map(us)));
  const enAz = Math.floor(Math.min(...h.dc.map(us)));
  const altUs = ust - Math.min(40, Math.max(4, ust - enAz));
  const boy = (v: number) => Math.max(2, ((Math.max(us(v), altUs) - altUs) / (ust - altUs)) * (Y.taban - Y.cubukUst));
  const yama: Yama = {
    'yazi-eksen-ust': { x: 38, y: Y.cubukUst + 5, metin: usYazisi(ust) },
    'yazi-eksen-alt': { x: 38, y: Y.taban, metin: usYazisi(altUs) },
  };
  h.dc.forEach((v, t) => {
    yama[`blok-g-${t}`] = { x: y.merkez(t) - y.cubuk / 2, y: Y.taban - boy(v), w: y.cubuk, h: boy(v), renk: 'pirinc' };
  });
  return yama;
}

// Seçilen adımın kapıları: LSTM'de f, i, o; GRU'da z ve r. Yanlarında ortalamaları.
function kapiYamasi(h: Hesap): StatePatch {
  const t = h.t - 1;
  const l = h.lstmAdimlari?.[t];
  const g = h.gruAdimlari?.[t];
  const satirlar: [string, readonly number[], string][] = l
    ? [
        ['f', l.f, 'kapiF'],
        ['i', l.i, 'kapiI'],
        ['o', l.o, 'kapiO'],
      ]
    : g
      ? [
          ['z', g.z, 'kapiZ'],
          ['r', g.r, 'kapiR'],
        ]
      : [];
  const yama: Yama = {};
  satirlar.forEach(([ad, v, etiket], k) => {
    const yk = Y.kapi + k * KAPI.aralik;
    yama[`vektor-kapi-${ad}`] = { x: KAPI.x, y: yk, v: vektorYazisi(v), hucre: KAPI.hucre, olcek: 1, metin: ad, yer: 'sol' };
    Object.assign(yama, yazi(`kapi-${ad}`, KAPI.yaziX, yk + 11, etiket));
  });
  return yama;
}

const vurgu = (t: number, acik: 0 | 1): StatePatch => ({ [`vektor-x-${t}`]: { vurgu: acik }, [`vektor-s-${t}`]: { vurgu: acik } });

function cevapYazisi(h: Hesap): StatePatch {
  const yaz = (dil: 'tr' | 'en') => `p(A) = ${kisaSayi(h.pHedef, dil)}, ${dil === 'tr' ? 'cevap' : 'answer'} ${SEMBOL[h.cevap]}`;
  return { 'yazi-alt': null, 'yazi-cevap': { x: ORTA, y: Y.alt, metinTr: yaz('tr'), metinEn: yaz('en') } };
}

function lstmAdimlari(h: Hesap): Step[] {
  const t = h.t - 1;
  return [
    { id: 'gorev', duration: 900, patch: yamaBirlestir(girdiYamasi(h), alt('gorev'), { 'vektor-x-0': { vurgu: 1 } }) },
    { id: 'bant', duration: 1100, patch: { ...durumSeridi(h), 'vektor-x-0': { vurgu: 0 }, ...alt('bant') } },
    { id: 'kapilar', duration: 1100, patch: { ...kapiYamasi(h), ...vurgu(t, 1), ...alt('kapilar') } },
    { id: 'unutma', duration: 1100, patch: yamaBirlestir(seritYamasi(h, h.kapilar, 'f', 1), vurgu(t, 0), alt('unutma')) },
    { id: 'cevap', duration: 1000, patch: { ...durumSeridi(h), ...cevapYazisi(h) } },
    { id: 'gradyan', duration: 1200, patch: { 'yazi-cevap': null, ...cubukYamasi(h), ...alt('gradyan') } },
    { id: 'tablo', duration: 1000, patch: { ...alt('tablo') } },
    { id: 'ozet', duration: 500, patch: { ...alt('ozetLstm') } },
  ];
}

function gruAdimlari(h: Hesap): Step[] {
  const t = h.t - 1;
  return [
    { id: 'gorev', duration: 900, patch: yamaBirlestir(girdiYamasi(h), alt('gorev'), { 'vektor-x-0': { vurgu: 1 } }) },
    { id: 'gru-bant', duration: 1100, patch: { ...durumSeridi(h), 'vektor-x-0': { vurgu: 0 }, ...alt('gruBant') } },
    { id: 'gru-kapilar', duration: 1100, patch: { ...kapiYamasi(h), ...vurgu(t, 1), ...alt('kapilar') } },
    { id: 'guncelleme', duration: 1100, patch: yamaBirlestir(seritYamasi(h, h.kapilar, 'z', 1), vurgu(t, 0), alt('guncelleme')) },
    { id: 'gru-cevap', duration: 1000, patch: { ...durumSeridi(h), ...cevapYazisi(h) } },
    { id: 'tablo', duration: 1000, patch: { 'yazi-cevap': null, ...alt('tablo') } },
    { id: 'ozet', duration: 500, patch: { ...alt('ozetGru') } },
  ];
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const deger = {
    model: h.model,
    gecikme: h.gecikme,
    n: h.n,
    t: h.t,
    egitim: HAT.egitim.lstm,
    gizli: H,
    pRnn: parametre(AG.rnn),
    pLstm: parametre(AG.lstm),
    pGru: parametre(AG.gru),
    ...yuzde('rnn'),
    ...yuzde('lstm'),
    ...yuzde('gru'),
    oranRnn16: rnnOrani(16),
    oranLstm16: lstmOrani(16),
  };
  const hesap = { pHedef: h.pHedef, ...(h.lstm ?? h.gru) };
  const steps = h.model === 0 ? lstmAdimlari(h) : gruAdimlari(h);
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'diziler',
  slug: 'lstm-gru',
  sira: 6,
  sahne: { tur: 'ag' },
  onKosul: ['diziler/zamanda-geri-yayilim'],
  ilgili: ['diziler/rnn', 'diziler/kodlayici-cozucu'],
  girdiler: [
    { id: 'model', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.model },
    { id: 'gecikme', min: 1, max: 32, adim: 1, varsayilan: VARSAYILAN.gecikme },
    { id: 'adim', min: 1, max: 34, adim: 1, varsayilan: VARSAYILAN.adim },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      // Küçük gradyan normları on tabanında logaritmayla karşılaştırılır.
      return h.lstm
        ? [h.pHedef, h.lstm.fT, h.lstm.iT, h.lstm.oT, h.lstm.carpim, Math.log10(h.lstm.gC1), Math.log10(h.lstm.gHSon)]
        : [h.pHedef, h.gru.zT, h.gru.rT, h.gru.carpim];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'L, tur = {gecikme:t}, {model:t}  # 0 LSTM',
        'W = [LSTM, GRU][tur]',
        'G = np.array(GURULTU).reshape(-1, 4)',
        'x = np.zeros((L + 2, 5))',
        'x[0, 0] = 1  # ilk sembol A',
        'x[1:L + 1, :4] = G[:L]',
        'x[-1, 4] = 1  # soru',
        '',
        "a = lambda k: np.array(W['ag.' + k])",
        "Wx = a('weight_ih_l0').reshape(-1, 5)",
        "Wh = a('weight_hh_l0').reshape(-1, 16)",
        "bx = a('bias_ih_l0')",
        "bh = a('bias_hh_l0')",
        'sg = lambda z: 1 / (1 + np.exp(-z))',
        '',
        'h, c, K = np.zeros(16), 0, []',
        'for t in range(L + 2):',
        '    zx = Wx @ x[t] + bx',
        '    zh = Wh @ h + bh',
        '    if tur == 0:  # i, f, g, o',
        '        z4 = zx + zh',
        '        i, f, g, o = np.split(z4, 4)',
        '        i, f, o = sg(i), sg(f), sg(o)',
        '        c = f * c + i * np.tanh(g)',
        '        h = o * np.tanh(c)',
        '        K.append(f)',
        '    else:  # r, z, n',
        '        rx, ux, nx = np.split(zx, 3)',
        '        rh, uh, nh = np.split(zh, 3)',
        '        r = sg(rx + rh)',
        '        z = sg(ux + uh)',
        '        n = np.tanh(nx + r * nh)',
        '        h = (1 - z) * n + z * h',
        '        K.append(z)',
        '',
        "Wo = np.array(W['cikis.weight'])",
        'y = Wo.reshape(4, 16) @ h',
        "y = y + np.array(W['cikis.bias'])",
        'p = np.exp(y - y.max())',
        "print('p(A) =', p[0] / p.sum())",
        '',
        '# İlk adımdan sona doğrudan yol',
        'K = np.array(K[1:])',
        "print('çarpım:', K.prod(0).max())",
      ],
      isaret: {
        gorev: [3, 4, 5, 6, 7, 8, 9],
        bant: [19, 26, 27],
        kapilar: [24, 25],
        unutma: [26, 28],
        cevap: [38, 39, 40, 41, 42],
        'gru-cevap': [38, 39, 40, 41, 42],
        gradyan: [26, 44, 45, 46],
        tablo: [12, 13],
        ozet: [26, 27],
        'gru-bant': [19, 35],
        'gru-kapilar': [32, 33, 34],
        guncelleme: [35, 36],
      },
    },
    kutuphane: {
      kutuphane: 'PyTorch',
      satirlar: [
        'import torch',
        'import torch.nn as nn',
        'torch.set_default_dtype(torch.float64)',
        '',
        'L, tur = {gecikme:t}, {model:t}  # 0 LSTM',
        "# c'nin tam gradyanı için hücre sınıfı",
        'Ag = [nn.LSTMCell, nn.GRUCell][tur]',
        'W = [LSTM, GRU][tur]',
        'm = nn.ModuleDict({',
        "    'ag': Ag(5, 16),",
        "    'cikis': nn.Linear(16, 4)})",
        'sd = m.state_dict()',
        'for k, v in sd.items():',
        "    a = W.get(k) or W[k + '_l0']",
        '    sd[k] = torch.tensor(a).view_as(v)',
        'm.load_state_dict(sd)',
        '',
        'x = torch.zeros(L + 2, 1, 5)',
        'x[0, 0, 0] = 1',
        'G = torch.tensor(GURULTU).view(-1, 4)',
        'x[1:L + 1, 0, :4] = G[:L]',
        'x[-1, 0, 4] = 1',
        '',
        'h = c = torch.zeros(1, 16)',
        'cs = []',
        'for t in range(L + 2):',
        '    if tur == 0:',
        '        h, c = m.ag(x[t], (h, c))',
        '        c.retain_grad()',
        '        cs.append(c)',
        '    else:',
        '        h = m.ag(x[t], h)',
        'o = m.cikis(h[0])',
        'p = o.softmax(0)',
        "print('p(A) =', p[0].item())",
        'kayip = -o.log_softmax(0)[0]',
        'kayip.backward()',
        'if tur == 0:',
        '    g = [v.grad.norm() for v in cs]',
        '    print(g[0].item(), g[-1].item())',
        '',
        'for A in (nn.RNN, nn.LSTM, nn.GRU):',
        '    n = sum(p.numel() for p in',
        '            A(5, 16).parameters())',
        '    print(A.__name__, n + 16 * 4 + 4)',
      ],
      isaret: {
        gorev: [18, 19, 20, 21, 22],
        bant: [27, 28],
        kapilar: [7, 10],
        unutma: [28],
        cevap: [33, 34, 35],
        'gru-cevap': [33, 34, 35],
        gradyan: [29, 36, 37, 38, 39, 40],
        tablo: [42, 43, 44, 45],
        ozet: [28, 29],
        'gru-bant': [31, 32],
        'gru-kapilar': [7, 10],
        guncelleme: [32],
      },
    },
  },
});
