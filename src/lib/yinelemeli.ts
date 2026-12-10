import { softmax } from './dizi.ts';

// Yinelemeli ağlar: RNN, LSTM ve GRU hücresi, hatırlama görevinde zamanda geri yayılım, RNN dil modeli ve
// kodlayıcı-çözücü çeviri. Ağırlıklar scripts/dizi_egit.py'nin yazdığı JSON'lardan gelir; anahtarlar PyTorch'un
// state_dict adlarıdır. Formüller PyTorch'un nn.RNN, nn.LSTM, nn.GRU ve nn.GRUCell belgelerindeki gibidir, kapıların
// sırası da: LSTM'de i, f, g, o; GRU'da r, z, n. Testte PyTorch'un float64 sonucuyla 1e-9 içinde aynıdır.

export type Agirlik = Readonly<Record<string, readonly number[]>>;

export function al(A: Agirlik, ad: string): readonly number[] {
  const v = A[ad];
  if (!v) throw new Error(`ağırlık yok: ${ad}`);
  return v;
}

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

// W satır satır: cikis × girdi. Sonuç W x + b; b verilmezse sıfır.
export function carp(W: readonly number[], x: readonly number[], b?: readonly number[], olcek = 1): number[] {
  const n = x.length;
  if (n === 0 || W.length % n !== 0) throw new Error(`matris ${W.length} sayı, vektör ${n} sayı: boyutlar uymuyor`);
  const m = W.length / n;
  if (b && b.length !== m) throw new Error(`sapma ${b.length} sayı, çıkış ${m} sayı olmalı`);
  const y: number[] = [];
  for (let o = 0; o < m; o++) {
    let t = 0;
    for (let i = 0; i < n; i++) t += W[o * n + i]! * x[i]!;
    y.push(olcek * t + (b ? b[o]! : 0));
  }
  return y;
}

// W'nun devriğiyle çarpım: geri yayılımda gradyanı bir katman geri taşır.
export function devrikCarp(W: readonly number[], d: readonly number[], n: number, olcek = 1): number[] {
  if (W.length !== d.length * n) throw new Error(`matris ${W.length} sayı, ${d.length} × ${n} olmalı`);
  const y = new Array<number>(n).fill(0);
  for (let o = 0; o < d.length; o++) for (let i = 0; i < n; i++) y[i]! += olcek * W[o * n + i]! * d[o]!;
  return y;
}

export const topla = (a: readonly number[], b: readonly number[]) => a.map((x, i) => x + b[i]!);
export const norm = (a: readonly number[]) => Math.sqrt(a.reduce((t, x) => t + x * x, 0));
export const gommeSatiri = (W: readonly number[], i: number, d: number) => W.slice(i * d, (i + 1) * d);

export interface Hucre {
  readonly wih: readonly number[];
  readonly whh: readonly number[];
  readonly bih: readonly number[];
  readonly bhh: readonly number[];
  readonly gizli: number;
}

// nn.RNN, nn.LSTM ve nn.GRU'nun tek katmanı '_l0' ekli; nn.GRUCell eksiz.
export function hucre(A: Agirlik, onek: string, gizli: number, ek = '_l0'): Hucre {
  return {
    wih: al(A, `${onek}weight_ih${ek}`),
    whh: al(A, `${onek}weight_hh${ek}`),
    bih: al(A, `${onek}bias_ih${ek}`),
    bhh: al(A, `${onek}bias_hh${ek}`),
    gizli,
  };
}

// --- RNN ---

export interface RnnAdimi {
  readonly a: readonly number[];
  readonly h: readonly number[];
}

// h' = tanh(W_ih x + b_ih + W_hh h + b_hh). olcek yalnızca W_hh'yi büyütür ya da küçültür: zamanda geri yayılımda
// gradyanın patlamasını göstermek için.
export function rnnAdim(p: Hucre, x: readonly number[], h: readonly number[], olcek = 1): RnnAdimi {
  const a = topla(carp(p.wih, x, p.bih), carp(p.whh, h, p.bhh, olcek));
  return { a, h: a.map(Math.tanh) };
}

export function rnnIleri(p: Hucre, xs: readonly (readonly number[])[], olcek = 1): RnnAdimi[] {
  let h = new Array<number>(p.gizli).fill(0);
  return xs.map((x) => {
    const s = rnnAdim(p, x, h, olcek);
    h = [...s.h];
    return s;
  });
}

// --- LSTM ---

export interface LstmAdimi {
  readonly i: readonly number[];
  readonly f: readonly number[];
  readonly g: readonly number[];
  readonly o: readonly number[];
  readonly c: readonly number[];
  readonly h: readonly number[];
}

export function lstmAdim(p: Hucre, x: readonly number[], h: readonly number[], c: readonly number[]): LstmAdimi {
  const z = topla(carp(p.wih, x, p.bih), carp(p.whh, h, p.bhh));
  const H = p.gizli;
  const i = z.slice(0, H).map(sigmoid);
  const f = z.slice(H, 2 * H).map(sigmoid);
  const g = z.slice(2 * H, 3 * H).map(Math.tanh);
  const o = z.slice(3 * H).map(sigmoid);
  const cy = c.map((cv, k) => f[k]! * cv + i[k]! * g[k]!);
  return { i, f, g, o, c: cy, h: cy.map((cv, k) => o[k]! * Math.tanh(cv)) };
}

export function lstmIleri(p: Hucre, xs: readonly (readonly number[])[]): LstmAdimi[] {
  let h = new Array<number>(p.gizli).fill(0);
  let c = new Array<number>(p.gizli).fill(0);
  return xs.map((x) => {
    const s = lstmAdim(p, x, h, c);
    [h, c] = [[...s.h], [...s.c]];
    return s;
  });
}

// --- GRU ---

export interface GruAdimi {
  readonly r: readonly number[];
  readonly z: readonly number[];
  readonly n: readonly number[];
  readonly h: readonly number[];
}

// r = σ(·), z = σ(·), n = tanh(W_in x + b_in + r ⊙ (W_hn h + b_hn)), h' = (1 − z) ⊙ n + z ⊙ h.
export function gruAdim(p: Hucre, x: readonly number[], h: readonly number[]): GruAdimi {
  const gx = carp(p.wih, x, p.bih);
  const gh = carp(p.whh, h, p.bhh);
  const H = p.gizli;
  const r = gx.slice(0, H).map((v, k) => sigmoid(v + gh[k]!));
  const z = gx.slice(H, 2 * H).map((v, k) => sigmoid(v + gh[H + k]!));
  const n = gx.slice(2 * H).map((v, k) => Math.tanh(v + r[k]! * gh[2 * H + k]!));
  return { r, z, n, h: n.map((nv, k) => (1 - z[k]!) * nv + z[k]! * h[k]!) };
}

export function gruIleri(p: Hucre, xs: readonly (readonly number[])[], h0?: readonly number[]): GruAdimi[] {
  let h = h0 ? [...h0] : new Array<number>(p.gizli).fill(0);
  return xs.map((x) => {
    const s = gruAdim(p, x, h);
    h = [...s.h];
    return s;
  });
}

// --- Hatırlama görevi ---

export type HatirlamaTuru = 'rnn' | 'lstm' | 'gru';

// İlk adım hedefin one-hot'u, sonra gecikme kadar aynı dört kanala gürültü, son adımda beşinci kanal: soru.
// Gürültü sahnede her seferinde aynıdır; betiğin kaydettiği sayılardan gecikme kadarı alınır.
export function hatirlamaGirdisi(hedef: number, gecikme: number, gurultu: readonly number[]): number[][] {
  if (gecikme * 4 > gurultu.length) throw new Error(`gürültü ${gurultu.length / 4} adımlık, gecikme ${gecikme} istendi`);
  const xs: number[][] = [[0, 1, 2, 3, 4].map((k) => (k === hedef ? 1 : 0))];
  for (let t = 0; t < gecikme; t++) xs.push([...gurultu.slice(t * 4, t * 4 + 4), 0]);
  xs.push([0, 0, 0, 0, 1]);
  return xs;
}

export interface HatirlamaSonucu {
  readonly adimlar: readonly (RnnAdimi | LstmAdimi | GruAdimi)[];
  readonly logit: readonly number[];
  readonly p: readonly number[];
}

export function hatirlamaIleri(tur: HatirlamaTuru, A: Agirlik, gizli: number, xs: readonly (readonly number[])[], olcek = 1): HatirlamaSonucu {
  const p = hucre(A, 'ag.', gizli);
  const adimlar = tur === 'rnn' ? rnnIleri(p, xs, olcek) : tur === 'lstm' ? lstmIleri(p, xs) : gruIleri(p, xs);
  const logit = carp(al(A, 'cikis.weight'), adimlar[adimlar.length - 1]!.h, al(A, 'cikis.bias'));
  return { adimlar, logit, p: softmax(logit) };
}

// Kayıp son adımda: −log p(hedef). Son gizli durumun gradyanı W_cikis'in devriği çarpı (p − hedefin one-hot'u).
function sonGradyan(A: Agirlik, gizli: number, p: readonly number[], hedef: number): number[] {
  return devrikCarp(
    al(A, 'cikis.weight'),
    p.map((v, k) => v - (k === hedef ? 1 : 0)),
    gizli,
  );
}

// RNN'de zamanda geri yayılım: δh_{t−1} = W_hhᵀ ((1 − h_t²) ⊙ δh_t). Her adımda kaybın o adımın gizli durumuna
// göre gradyanı; PyTorch'ta h_t.grad.
export function rnnGeri(A: Agirlik, gizli: number, s: HatirlamaSonucu, hedef: number, olcek = 1): number[][] {
  const p = hucre(A, 'ag.', gizli);
  const adimlar = s.adimlar as readonly RnnAdimi[];
  const d: number[][] = new Array<number[]>(adimlar.length);
  let dh = sonGradyan(A, gizli, s.p, hedef);
  for (let t = adimlar.length - 1; t >= 0; t--) {
    d[t] = dh;
    const da = dh.map((v, k) => v * (1 - adimlar[t]!.h[k]! ** 2));
    dh = devrikCarp(p.whh, da, gizli, olcek);
  }
  return d;
}

// LSTM'de zamanda geri yayılım. Gradyan iki yoldan geriye akar: gizli durumdan W_hh ile, hücre durumundan yalnızca
// unutma kapısıyla çarpılarak: δc_{t−1} = δc_t ⊙ f_t. Uzun gecikmede gradyanı taşıyan ikinci yoldur.
// dh[t]: kaybın h_t'ye göre gradyanı; dc[t]: c_t'ye göre, h_t üstünden gelen pay dahil.
export function lstmGeri(A: Agirlik, gizli: number, s: HatirlamaSonucu, hedef: number) {
  const p = hucre(A, 'ag.', gizli);
  const adimlar = s.adimlar as readonly LstmAdimi[];
  const n = adimlar.length;
  const dhs: number[][] = new Array<number[]>(n);
  const dcs: number[][] = new Array<number[]>(n);
  let dh = sonGradyan(A, gizli, s.p, hedef);
  let dcSonraki = new Array<number>(gizli).fill(0);
  for (let t = n - 1; t >= 0; t--) {
    const a = adimlar[t]!;
    const cOnce = t > 0 ? adimlar[t - 1]!.c : new Array<number>(gizli).fill(0);
    const tc = a.c.map(Math.tanh);
    const dc = dcSonraki.map((v, k) => v + dh[k]! * a.o[k]! * (1 - tc[k]! ** 2));
    dhs[t] = dh;
    dcs[t] = dc;
    const dai = dc.map((v, k) => v * a.g[k]! * a.i[k]! * (1 - a.i[k]!));
    const daf = dc.map((v, k) => v * cOnce[k]! * a.f[k]! * (1 - a.f[k]!));
    const dag = dc.map((v, k) => v * a.i[k]! * (1 - a.g[k]! ** 2));
    const dao = dh.map((v, k) => v * tc[k]! * a.o[k]! * (1 - a.o[k]!));
    dh = devrikCarp(p.whh, [...dai, ...daf, ...dag, ...dao], gizli);
    dcSonraki = dc.map((v, k) => v * a.f[k]!);
  }
  return { dh: dhs, dc: dcs };
}

// --- RNN dil modeli ---

export interface DilAdimi {
  readonly h: readonly number[];
  readonly p: readonly number[];
}

// Girdi kelime numaraları; her adımda gizli durum ve sonraki kelimenin olasılıkları.
export function rnnDil(A: Agirlik, ids: readonly number[], gizli = 16, gomme = 16): DilAdimi[] {
  const p = hucre(A, 'rnn.', gizli);
  const E = al(A, 'gomme.weight');
  return rnnIleri(
    p,
    ids.map((i) => gommeSatiri(E, i, gomme)),
  ).map((s) => ({
    h: s.h,
    p: softmax(carp(al(A, 'cikis.weight'), s.h, al(A, 'cikis.bias'))),
  }));
}

// --- Çeviri ---

export interface CozucuAdimi {
  readonly girdi: number;
  readonly s: readonly number[];
  readonly p: readonly number[];
  readonly cikti: number;
  // Dikkatli çözücüde kodlayıcı durumlarına verilen ağırlıklar ve bağlam vektörü.
  readonly dikkat: readonly number[] | null;
  readonly baglam: readonly number[] | null;
}

export function kodla(A: Agirlik, ids: readonly number[], gizli: number, gomme = 16): GruAdimi[] {
  const E = al(A, 'kod.gomme.weight');
  return gruIleri(
    hucre(A, 'kod.gru.', gizli),
    ids.map((i) => gommeSatiri(E, i, gomme)),
  );
}

// Çözücünün bir adımı. Dikkatli çözücü Bahdanau'nun toplamalı dikkatini kullanır: e_j = v · tanh(W s + U h_j + b),
// a = softmax(e), c = Σ a_j h_j; GRU'nun girdisi önceki kelimenin vektörü ve c, çıktı katmanının girdisi s ve c.
export function cozAdim(A: Agirlik, dikkatli: boolean, y: number, s: readonly number[], kod: readonly (readonly number[])[], gizli: number, gomme = 16) {
  const e = gommeSatiri(al(A, 'coz.gomme.weight'), y, gomme);
  const p = hucre(A, 'coz.gru.', gizli, '');
  if (!dikkatli) {
    const yeni = gruAdim(p, e, s).h;
    return {
      s: yeni,
      p: softmax(carp(al(A, 'coz.cikis.weight'), yeni, al(A, 'coz.cikis.bias'))),
      dikkat: null,
      baglam: null,
    };
  }
  const ws = carp(al(A, 'coz.W.weight'), s);
  const skor = kod.map((hj) => {
    const u = carp(al(A, 'coz.U.weight'), hj, al(A, 'coz.U.bias'));
    return carp(
      al(A, 'coz.v.weight'),
      u.map((v, k) => Math.tanh(v + ws[k]!)),
    )[0]!;
  });
  const a = softmax(skor);
  const c = new Array<number>(gizli).fill(0).map((_, k) => kod.reduce((t, hj, j) => t + a[j]! * hj[k]!, 0));
  const yeni = gruAdim(p, [...e, ...c], s).h;
  return {
    s: yeni,
    p: softmax(carp(al(A, 'coz.cikis.weight'), [...yeni, ...c], al(A, 'coz.cikis.bias'))),
    dikkat: a,
    baglam: c,
  };
}

// Açgözlü çeviri: her adımda en olası kelime seçilir ve bir sonraki adıma girdi olur. Çözücünün ilk girdisi
// İngilizce noktadır, cümle başı gibi; nokta çıkınca ya da en_cok adımda durur.
export function cevir(A: Agirlik, dikkatli: boolean, ids: readonly number[], nokta: number, gizli: number, enCok = 30): CozucuAdimi[] {
  if (ids.length === 0) throw new Error('çevrilecek cümle boş');
  const durumlar = kodla(A, ids, gizli).map((d) => d.h);
  let s = durumlar[durumlar.length - 1]!;
  let y = nokta;
  const adimlar: CozucuAdimi[] = [];
  for (let k = 0; k < enCok; k++) {
    const r = cozAdim(A, dikkatli, y, s, durumlar, gizli);
    const cikti = r.p.reduce((e, v, i) => (v > r.p[e]! ? i : e), 0);
    adimlar.push({
      girdi: y,
      s: r.s,
      p: r.p,
      cikti,
      dikkat: r.dikkat,
      baglam: r.baglam,
    });
    s = r.s;
    y = cikti;
    if (cikti === nokta) break;
  }
  return adimlar;
}
