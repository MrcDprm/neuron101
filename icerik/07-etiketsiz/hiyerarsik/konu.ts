import type { StatePatch, Step } from '@root101/cekirdek';
import { EKSEN_KAFE_ON, HARFLER, KAFE_ON, noktaAletleri, noktaGirdileri, noktaId, noktalarOf } from '@/lib/etiketsiz-veri.ts';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { belirleyenCift, dallar, enUzunBosluk, hiyerarsik, kes, kumeRengi, yaprakSirasi, type Baglanti } from '@/lib/kumeleme.ts';

const N = KAFE_ON.x.length;
// Bağlantı girdisinin değerleri: 1 tek, 2 tam, 3 ortalama.
export const BAGLANTILAR: readonly Baglanti[] = ['tek', 'tam', 'ortalama'];

// Dendrogram ekseninin tepesi ve çentik aralığı: tepe en yüksek dalın üstünde, en çok altı aralık.
export function eksenOf(enYuksek: number): { ust: number; adim: number } {
  for (const adim of [1, 2, 5, 10, 20, 50]) {
    const ust = (Math.floor(enYuksek / adim) + 1) * adim;
    if (ust / adim <= 6) return { ust, adim };
  }
  return { ust: Math.ceil(enYuksek) + 1, adim: Math.ceil(enYuksek) + 1 };
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const p = noktalarOf(KAFE_ON, g);
  const tur = BAGLANTILAR[Math.min(3, Math.max(1, Math.round(g['baglanti'] ?? 3))) - 1]!;
  const k = Math.min(4, Math.max(1, Math.round(g['k'] ?? 3)));
  const b = hiyerarsik(p, tur);
  const kok = b[N - 2]!;
  const uyeler = (id: number) => (id < N ? [id] : b[id - N]!.uyeler);
  const [A, B] = [uyeler(kok.a), uyeler(kok.b)];
  const bosluk = enUzunBosluk(b);
  // En uzun boşluğun önerdiği küme sayısı. Bütün birleşmeler aynı yükseklikteyse boşluk yoktur, öneri de yoktur: 0.
  const kd = bosluk.m > 0 ? N - bosluk.m : 0;
  return {
    p,
    tur,
    k,
    b,
    A,
    B,
    // Tek ve tam bağlantıda kökteki uzaklığı belirleyen iki müşteri; ortalamada bütün çiftler.
    cift: tur === 'ortalama' ? null : belirleyenCift(p, A, B, tur),
    sira: yaprakSirasi(N, b),
    etiket: kes(N, b, k),
    kd,
    bosluk,
    // Önerinin kümeleri; öneri yoksa kesim kullanıcının k'sında kalır.
    etiketD: kes(N, b, kd > 0 ? kd : k),
  };
}

export function uret(girdi: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdi);
  const yukseklik = h.b.map((m) => m.h);
  const { ust, adim } = eksenOf(yukseklik[N - 2]!);
  const dal = dallar(N, h.b);
  // Ağacı k küme kalacak yerden kesmek: yapılan son birleşmeyle sıradaki birleşmenin ortası. k = 1 iken kesim kökün
  // üstünde, eksenin tepesiyle kökün ortasında.
  const kesimOf = (k: number) => (k <= 1 ? (yukseklik[N - 2]! + ust) / 2 : (yukseklik[N - k - 1]! + yukseklik[N - k]!) / 2);

  const noktalar = (renk: (i: number) => string): StatePatch =>
    Object.fromEntries(h.p.map(([x, y], i) => [noktaId(KAFE_ON, i), { x, y, renk: renk(i), harf: HARFLER[i]! }]));
  // İlk t dal; her dal, ağaç kesilince altında kaldığı kümenin rengini alır. Kesimin üstündeki dallar mürekkep.
  const dalPatch = (t: number, renk: (s: number) => string): StatePatch =>
    Object.fromEntries(dal.slice(0, t).map((d, s) => [`dal-${s + 1}`, { ...d, renk: renk(s) }]));
  const kesimRengi = (etiket: readonly number[], k: number) => (s: number) => (s < N - k ? kumeRengi(etiket[h.b[s]!.uyeler[0]!]!) : 'murekkep');
  const kesim = (etiket: readonly number[], k: number): StatePatch => ({
    dendrogram: { ust, adim, kesim: kesimOf(k) },
    ...noktalar((i) => kumeRengi(etiket[i]!)),
    ...dalPatch(N - 1, kesimRengi(etiket, k)),
  });

  // Kökteki birleşmenin uzaklığını gösteren çizgiler: tek ve tam bağlantıda belirleyen iki müşteri, ortalamada iki
  // kümenin bütün üye çiftleri.
  const ciftler: [number, number][] = h.cift ? [h.cift] : h.A.flatMap((i) => h.B.map((j) => [i, j] as [number, number]));
  const cizgiler = (gorunur: boolean): StatePatch =>
    Object.fromEntries(
      ciftler.map(([i, j]) => {
        const [[x0, y0], [x, y]] = [h.p[i]!, h.p[j]!];
        return [`parca-c${i}-${j}`, gorunur ? { x0, y0, x, y, renk: 'pirinc', kesik: h.cift ? 0 : 1, kalin: h.cift ? 1 : 0 } : null];
      }),
    );

  const ilk = h.b[0]!;
  const ikiKume = kes(N, h.b, 2);
  const [a, b] = ilk.uyeler;
  const steps: Step[] = [
    {
      id: 'veri',
      duration: 700,
      patch: {
        ...noktalar(() => 'murekkep'),
        dendrogram: { ust, adim, kesim: -1 },
        ...Object.fromEntries(h.sira.map((i, s) => [`yaprak-${i}`, { sira: s, harf: HARFLER[i]! }])),
      },
    },
    {
      id: 'ilk',
      duration: 900,
      patch: {
        ...noktalar((i) => (ilk.uyeler.includes(i) ? 'rota' : 'murekkep')),
        ...dalPatch(1, () => 'rota'),
        'parca-ilk': { x0: h.p[a!]![0], y0: h.p[a!]![1], x: h.p[b!]![0], y: h.p[b!]![1], renk: 'rota', kesik: 0, kalin: 1 },
      },
    },
    {
      id: 'buyume',
      duration: 1200,
      patch: {
        ...noktalar((i) => kumeRengi(ikiKume[i]!)),
        ...dalPatch(N - 2, (s) => kumeRengi(ikiKume[h.b[s]!.uyeler[0]!]!)),
        'parca-ilk': null,
      },
    },
    { id: `baglanti-${h.tur}`, duration: 1000, patch: { [`dal-${N - 1}`]: { ...dal[N - 2]!, renk: 'pirinc' }, ...cizgiler(true) } },
    { id: h.k === 1 ? 'kesim-tek' : 'kesim', duration: 1000, patch: { ...cizgiler(false), ...kesim(h.etiket, h.k) } },
    {
      id: h.kd === 0 ? 'bosluk-yok' : h.kd === h.k ? 'bosluk-ayni' : 'bosluk',
      duration: 1000,
      patch: kesim(h.etiketD, h.kd > 0 ? h.kd : h.k),
    },
    { id: 'ozet', duration: 700, patch: kesim(h.etiket, h.k) },
  ];

  const say = (etiket: readonly number[], c: number) => etiket.filter((v) => v === c).length;
  const deger = {
    n: N,
    k: h.k,
    kd: h.kd,
    a: HARFLER[a!]!,
    b: HARFLER[b!]!,
    ilk: ilk.h,
    ara: N - 2,
    solN: say(ikiKume, 0),
    sagN: say(ikiKume, 1),
    p: h.cift ? HARFLER[h.cift[0]]! : '',
    q: h.cift ? HARFLER[h.cift[1]]! : '',
    cift: h.A.length * h.B.length,
    kok: yukseklik[N - 2]!,
    kAlt: h.k > 1 ? yukseklik[N - h.k - 1]! : yukseklik[N - 2]!,
    kUst: h.k > 1 ? yukseklik[N - h.k]! : yukseklik[N - 2]!,
    bAlt: h.bosluk.alt,
    bUst: h.bosluk.ust,
  };
  // Kesimin iki yanındaki birleşmeler aynı yükseklikteyse k küme, eşit uzaklıktaki çiftlerin sırasına bağlıdır.
  const esit = h.k > 1 && Math.abs(yukseklik[N - h.k]! - yukseklik[N - h.k - 1]!) < 1e-9;
  return { timeline: { initial: { deger, hesap: {} }, steps }, ...(esit ? { uyari: 'esit' } : h.kd > 4 ? { uyari: 'renk' } : {}) };
}

export default konuTanimla({
  unite: 'etiketsiz',
  slug: 'hiyerarsik',
  sira: 4,
  sahne: { tur: 'veri', veri: EKSEN_KAFE_ON },
  onKosul: ['etiketsiz/k-means', 'etiketsiz/k-secimi'],
  ilgili: ['etiketsiz/dbscan', 'etiketsiz/etiketsiz-veri'],
  girdiler: [
    { id: 'baglanti', min: 1, max: 3, adim: 1, varsayilan: 3 },
    { id: 'k', min: 1, max: 4, adim: 1, varsayilan: 3 },
    ...noktaGirdileri(KAFE_ON),
  ],
  aletler: noktaAletleri(KAFE_ON),
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [...h.b.flatMap((m) => [m.a, m.b, m.h]), ...h.sira, ...h.etiket, h.kd, ...h.etiketD, ...(h.cift ?? [-1, -1])];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'Python',
      satirlar: [
        'tur = {baglanti:t}  # 1 tek, 2 tam, 3 ortalama',
        '',
        'def uzaklik(A, B):',
        '    d = [math.dist(P[i], P[j])',
        '         for i in A for j in B]',
        '    if tur == 1:',
        '        return min(d)',
        '    if tur == 2:',
        '        return max(d)',
        '    return sum(d) / len(d)',
        '',
        'K = [[i] for i in range(n)]',
        'agac = []',
        'while len(K) > 1:',
        '    h, a, b = min(',
        '        (uzaklik(K[i], K[j]), i, j)',
        '        for i in range(len(K))',
        '        for j in range(i + 1, len(K)))',
        '    agac.append((h, K[a], K[b]))',
        '    yeni = K[a] + K[b]',
        '    del K[b], K[a]',
        '    K.append(yeni)',
        '',
        'for h, A, B in agac:',
        '    print(round(h, 2), A, B)',
        '',
        'k = {k:t}',
        'K = [[i] for i in range(n)]',
        'for h, A, B in agac[:n - k]:',
        '    K.remove(A)',
        '    K.remove(B)',
        '    K.append(A + B)',
        'print(K)',
      ],
      isaret: {
        veri: [12],
        ilk: [14, 15, 16, 17, 18, 19],
        buyume: [14, 15, 16, 17, 18, 19, 20, 21, 22],
        'baglanti-tek': [3, 4, 5, 6, 7],
        'baglanti-tam': [3, 4, 5, 8, 9],
        'baglanti-ortalama': [3, 4, 5, 10],
        kesim: [27, 28, 29, 30, 31, 32, 33],
        'kesim-tek': [27, 29, 33],
        bosluk: [24, 25],
        'bosluk-ayni': [24, 25],
        'bosluk-yok': [24, 25],
        ozet: [1, 15, 29],
      },
    },
    kutuphane: {
      kutuphane: 'SciPy',
      satirlar: [
        'from scipy.cluster.hierarchy import (',
        '    linkage, dendrogram)',
        'from sklearn.cluster import (',
        '    AgglomerativeClustering)',
        '',
        "tur = ['single', 'complete',",
        "       'average'][{baglanti:t} - 1]",
        'Z = linkage(P, method=tur)',
        'print(Z[:, 2])',
        'dendrogram(Z, labels=list(',
        "    'ABCDEFGHIJ'))",
        '',
        'model = AgglomerativeClustering(',
        '    n_clusters={k:t}, linkage=tur)',
        'print(model.fit_predict(P))',
      ],
      isaret: {
        veri: [1, 2, 3, 4],
        ilk: [8],
        buyume: [8, 9],
        'baglanti-tek': [6, 7, 8],
        'baglanti-tam': [6, 7, 8],
        'baglanti-ortalama': [6, 7, 8],
        kesim: [13, 14, 15],
        'kesim-tek': [13, 14, 15],
        bosluk: [9, 10, 11],
        'bosluk-ayni': [9, 10, 11],
        'bosluk-yok': [9, 10, 11],
        ozet: [8, 13, 14],
      },
    },
  },
});
