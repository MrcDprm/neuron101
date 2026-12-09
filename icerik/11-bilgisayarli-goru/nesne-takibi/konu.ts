import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import {
  EN_AZ_IOU,
  EN_COK_KAYIP,
  elips,
  KARELER,
  kalmanDuzelt,
  kalmanTahmin,
  koseli,
  merkezli,
  olcumler,
  takip,
  VIDEO_BOY,
  VIDEO_EN,
  type Iz,
  type Kutu,
  type TakipKaresi,
} from '@/lib/goru.ts';
import { etiketSec, izYamasi, kutuYamasi, resimYeri, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';

// Nesne takibi: SORT'un küçük hali. Videonun her karesinde rakamların gürültülü tespitleri gelir; her iz Kalman
// filtresiyle bir kare ileri tahmin edilir, tahmin kutularıyla tespitler 1 − IoU maliyetiyle eşlenir, eşlenen iz
// ölçümle düzeltilir. Varsayılanlar hesaplanarak seçildi: σ = 0,5 piksellik gürültü ve örtme açıkken Kalman'lı
// takipte hiç kimlik değişimi yok, yalnızca son konumla eşlemede 2 ile 7 kesişirken kimliklerini değiştiriyor.
// 2 rakamı 13. ve 14. karelerde 7'nin arkasında kalır; 14. karede izi ikinci kez ölçümsüzdür ve elipsi iki kez
// büyümüştür, aynı karede ölçüm alan izlerin elipsi küçülür. q = 0,5 elipsin büyüyüp küçülmesini sahnede açıkça
// gösterir: tahminde yarı eksen yaklaşık 3 kat büyür, düzeltmede yeniden 1 pikselin altına iner.
const VARSAYILAN = { sigma: 0.5, q: 0.5, ortme: 1, kare: 14 } as const;
// İlk tespitler 3. karede gelir; 4. kareden önce tahmin edilecek iz yoktur.
const ILK_KARE = 4;
const SON_KARE = KARELER.length - 1;

const OLCEK = BOY / VIDEO_EN;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: OLCEK };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: OLCEK };
const SINIR = { n: VIDEO_EN, m: VIDEO_BOY };

// 2 rakamının 7'nin arkasında kaldığı kareler: örtme açıkken tespit sayısının azaldığı kareler.
const ORTME_KARELERI = KARELER.map((_, t) => t).filter((t) => olcumler(t, 0, true).length < olcumler(t, 0, false).length);

// Bir karede her tespitin aldığı kimlik: eşlenen tespit izin kimliğini, eşlenmeyen yeni izinkini alır. Yeni izler
// izler listesinin sonuna, eşlenmeyen tespitlerin sırasıyla eklenir.
function atanan(f: TakipKaresi): number[] {
  const yeni = f.izler.slice(f.izler.length - (f.olcumler.length - f.eslesme.length));
  let s = 0;
  return f.olcumler.map((_, j) => f.eslesme.find((e) => e.olcum === j)?.kimlik ?? yeni[s++]!.kimlik);
}

// Kimlik değişimi: bir rakamın tespiti bir önceki tespitinden başka bir kimlik alınca bir sayılır.
function kimlikDegisimi(kareler: readonly TakipKaresi[]): number {
  const son = new Map<number, number>();
  let d = 0;
  for (const f of kareler) {
    atanan(f).forEach((kimlik, j) => {
      const n = f.olcumler[j]!.nesne;
      if (son.has(n) && son.get(n) !== kimlik) d++;
      son.set(n, kimlik);
    });
  }
  return d;
}

export function hesapla(g: Readonly<Record<string, number>>) {
  const sigma = Math.min(2, Math.max(0, Math.round((g['sigma'] ?? VARSAYILAN.sigma) * 2) / 2));
  const q = Math.min(10, Math.max(0, Math.round((g['q'] ?? VARSAYILAN.q) * 10))) / 10;
  const ortme = Math.round(g['ortme'] ?? VARSAYILAN.ortme) >= 1;
  const t = Math.min(SON_KARE, Math.max(ILK_KARE, Math.round(g['kare'] ?? VARSAYILAN.kare)));
  const r = Math.max(0.25, sigma * sigma);
  const acik = takip(sigma, q, ortme, true);
  const kapali = takip(sigma, q, ortme, false);
  const f = acik[t]!;
  const onceki = acik[t - 1]!;
  const eslenen = new Set(f.eslesme.map((e) => e.kimlik));
  // Tahmin adımında anlatılan iz: bu karede ölçüm alamayan iz varsa o, yoksa ilk iz.
  const odak = f.tahminler.find((p) => !eslenen.has(p.kimlik)) ?? f.tahminler[0];
  const odakOnce = odak ? onceki.izler.find((z) => z.kimlik === odak.kimlik) : undefined;
  // Düzeltme adımında anlatılan iz: ilk eşlenen iz. Kazancı Kalman'ın kendi adımlarıyla yeniden hesaplanır.
  const ilk = f.eslesme[0];
  const dzOnce = ilk ? onceki.izler.find((z) => z.kimlik === ilk.kimlik)! : undefined;
  const dzTahmin = ilk ? f.tahminler.find((p) => p.kimlik === ilk.kimlik)! : undefined;
  const dzSonra = ilk ? f.izler.find((z) => z.kimlik === ilk.kimlik)! : undefined;
  const dzOlcum = ilk ? merkezli(f.olcumler[ilk.olcum]!.kutu) : undefined;
  const duzeltme = dzOnce && dzOlcum ? kalmanDuzelt(kalmanTahmin(dzOnce.kalman, q), [dzOlcum[0], dzOlcum[1]], r) : undefined;
  const kayipIz = f.izler.find((z) => z.kayip > 0);
  return {
    sigma,
    q,
    ortme,
    t,
    r,
    acik,
    kapali,
    f,
    onceki,
    odak,
    e0: odakOnce ? elips(odakOnce.kalman.P).rx : 0,
    e1: odak ? elips(odak.P).rx : 0,
    dzKimlik: ilk?.kimlik ?? 0,
    e1d: dzTahmin ? elips(dzTahmin.P).rx : 0,
    e2: dzSonra ? elips(dzSonra.kalman.P).rx : 0,
    kazanc: duzeltme ? duzeltme.kazanc[0]! : 0,
    enAzIou: f.eslesme.length ? Math.min(...f.eslesme.map((e) => e.iou)) : 0,
    yeniIz: f.olcumler.length - f.eslesme.length,
    kayipIz,
    atanan: atanan(f),
    degisim: kimlikDegisimi(acik),
    degisimKapali: kimlikDegisimi(kapali),
  };
}

// --- Sahne parçaları ---

const icinde = (p: readonly [number, number]) => p[0] >= 0 && p[0] <= VIDEO_EN && p[1] >= 0 && p[1] <= VIDEO_BOY;
const renk = (kimlik: number) => (kimlik - 1) % 4;

// İz: kadrajın içindeki geçmiş noktaları; tahmin noktası kadrajın dışındaysa elips de çizilmez.
function iz(ad: string, gecmis: readonly (readonly [number, number])[], kimlik: number, tahmin?: readonly [number, number], P?: readonly number[]): StatePatch {
  const icerde = tahmin && icinde(tahmin);
  return izYamasi(ad, gecmis.filter(icinde), SAG, renk(kimlik), icerde ? tahmin : undefined, icerde ? P : undefined);
}

// Kimlik etiketli kutular. Kutu kadraja kırpılır; kadrajın tamamen dışındaysa çizilmez. Etiketi önceki bir etikete
// binen kutu etiketsiz çizilir: kutular sırayla, önce ölçüm alanlar gelir.
function etiketliKutular(kutular: readonly { ad: string; kutu: Kutu; yer: Yer; tur: 'tahmin' | 'oneri'; etiket: string }[]): StatePatch {
  const kirp = (k: Kutu): Kutu => [Math.max(0, k[0]), Math.max(0, k[1]), Math.min(SINIR.n, k[2]), Math.min(SINIR.m, k[3])];
  const gorunen = kutular.filter((k) => {
    const c = kirp(k.kutu);
    return c[2] > c[0] && c[3] > c[1];
  });
  const yaz = etiketSec(gorunen.map((k) => ({ kutu: k.kutu, yer: k.yer, etiket: k.etiket, sinir: SINIR })));
  const yama: Record<string, StatePatch[string]> = Object.fromEntries(kutular.filter((k) => !gorunen.includes(k)).map((k) => [`kutu-${k.ad}`, null]));
  gorunen.forEach((k, i) => Object.assign(yama, kutuYamasi(k.ad, kirp(k.kutu), k.yer, k.tur, yaz[i] ? k.etiket : '')));
  return yama;
}

const izKutusu = (z: Iz): Kutu => koseli([z.kalman.x[0]!, z.kalman.x[1]!, z.en, z.boy]);
// Önce ölçüm alan izler: kayıp izin etiketi ancak yer kalırsa yazılır.
const sirali = (izler: readonly Iz[]) => [...izler].sort((a, b) => Number(a.kayip > 0) - Number(b.kayip > 0));

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { f, onceki, t } = h;
  const kare = KARELER[t]!;
  const tumKimlikler = [...new Set([...f.tahminler.map((p) => p.kimlik), ...f.izler.map((z) => z.kimlik)])];
  const kapaliIzler = h.kapali[t]!.izler;
  const gizli = h.ortme && ORTME_KARELERI.includes(t);

  const deger = {
    kare: t,
    sigma: h.sigma,
    q: h.q,
    tespit: f.olcumler.length,
    izSayisi: f.tahminler.length,
    odak: h.odak?.kimlik ?? 0,
    e0: h.e0,
    e1: h.e1,
    eslesen: f.eslesme.length,
    yeniIz: h.yeniIz,
    enAzIou: h.enAzIou,
    esikIou: EN_AZ_IOU,
    dzKimlik: h.dzKimlik,
    e1d: h.e1d,
    e2: h.e2,
    kazanc: h.kazanc,
    kayipKimlik: h.kayipIz?.kimlik ?? 0,
    kayipSure: h.kayipIz?.kayip ?? 0,
    kayipElips: h.kayipIz ? elips(h.kayipIz.kalman.P).rx : 0,
    enCokKayip: EN_COK_KAYIP,
    ortmeIlk: ORTME_KARELERI[0]!,
    ortmeSon: ORTME_KARELERI[ORTME_KARELERI.length - 1]!,
  };
  const hesap = { r: h.r, degisim: h.degisim, degisimKapali: h.degisimKapali };
  const alt = (anahtar: string) => yazi('alt', 280, anahtar, 300);

  // Soldaki tespitler: önce etiketsiz, eşlemeden sonra aldıkları kimlikle.
  const tespitler = (etiketli: boolean) =>
    etiketliKutular(f.olcumler.map((o, j) => ({ ad: `o${j}`, kutu: o.kutu, yer: SOL, tur: 'tahmin', etiket: etiketli ? String(h.atanan[j]) : '' })));
  // Sağdaki tahminler: bir önceki karenin izi, Kalman'ın tahmin noktası, P⁻ elipsi ve tahmin kutusu.
  const tahminIzleri: StatePatch = Object.assign(
    {},
    ...f.tahminler.map((p) => {
      const z = onceki.izler.find((x) => x.kimlik === p.kimlik)!;
      const m = merkezli(p.kutu);
      return iz(`k${p.kimlik}`, z.gecmis, p.kimlik, [m[0], m[1]], p.P);
    }),
  );
  const tahminKutulari = etiketliKutular(
    [...f.tahminler]
      .sort((a, b) => Number(!f.eslesme.some((e) => e.kimlik === a.kimlik)) - Number(!f.eslesme.some((e) => e.kimlik === b.kimlik)))
      .map((p) => ({ ad: `p${p.kimlik}`, kutu: p.kutu, yer: SAG, tur: 'oneri', etiket: String(p.kimlik) })),
  );
  // Düzeltmeden sonra: izlerin güncel geçmişi, kestirimi ve P elipsi. Bu karede silinen izler kalkar.
  const guncelIzler: StatePatch = Object.assign(
    {},
    ...tumKimlikler.map((k) => {
      const z = f.izler.find((x) => x.kimlik === k);
      return z ? iz(`k${k}`, z.gecmis, k, [z.kalman.x[0]!, z.kalman.x[1]!], z.kalman.P) : { [`iz-k${k}`]: null };
    }),
  );
  const izKutulari = etiketliKutular(sirali(f.izler).map((z) => ({ ad: `i${z.kimlik}`, kutu: izKutusu(z), yer: SAG, tur: 'oneri', etiket: String(z.kimlik) })));
  // Kalman kapalıyken izler: tahmin son konumdur, elips yoktur.
  const kapaliCizim: StatePatch = {
    ...Object.fromEntries(tumKimlikler.flatMap((k) => [[`iz-k${k}`, null], [`kutu-i${k}`, null]])),
    ...Object.assign({}, ...kapaliIzler.map((z) => iz(`y${z.kimlik}`, z.gecmis, z.kimlik))),
    ...etiketliKutular(sirali(kapaliIzler).map((z) => ({ ad: `y${z.kimlik}`, kutu: izKutusu(z), yer: SAG, tur: 'oneri', etiket: String(z.kimlik) }))),
  };

  const steps: Step[] = [
    {
      id: 'video',
      duration: 900,
      patch: {
        ...resimYeri('sol', kare, SOL, tuvalAdres(kare)),
        ...resimYeri('sag', kare, SAG, tuvalAdres(kare)),
        ...yazi('sol', ORTA.sol, 'solBaslik'),
        ...yazi('sag', ORTA.sag, 'sagBaslik'),
        ...alt('video'),
      },
    },
    { id: gizli ? 'olcum-ortme' : 'olcum', duration: 1000, patch: { ...tespitler(false), ...alt(gizli ? 'olcumOrtme' : 'olcum'), ...yazi('lejant', 280, 'lejant', 326) } },
    { id: 'tahmin', duration: 1200, patch: { ...tahminIzleri, ...tahminKutulari, ...alt('tahmin') } },
    { id: 'eslesme', duration: 1100, patch: { ...tespitler(true), ...alt('eslesme') } },
    {
      id: f.eslesme.length ? 'duzeltme' : 'duzeltme-yok',
      duration: 1200,
      patch: {
        ...Object.fromEntries(f.tahminler.map((p) => [`kutu-p${p.kimlik}`, null])),
        ...guncelIzler,
        ...izKutulari,
        ...alt(f.eslesme.length ? 'duzeltme' : 'duzeltmeYok'),
      },
    },
    { id: h.kayipIz ? 'kayip' : h.ortme ? 'ortme-yok' : 'ortme-kapali', duration: 1100, patch: { ...alt(h.kayipIz ? 'kayip' : h.ortme ? 'ortmeYok' : 'ortmeKapali') } },
    {
      id: h.degisimKapali > h.degisim ? (h.degisim ? 'kalmansiz-ikisi' : 'kalmansiz-karisir') : 'kalmansiz-ayni',
      duration: 1200,
      patch: { ...kapaliCizim, ...yazi('sol', ORTA.sol, 'kalmanAcik'), ...yazi('sag', ORTA.sag, 'kalmanKapali'), ...alt('kalmansiz') },
    },
    { id: 'ozet', duration: 500 },
  ];
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'nesne-takibi',
  sira: 8,
  sahne: { tur: 'piksel' },
  onKosul: ['bilgisayarli-goru/iou', 'bilgisayarli-goru/tek-asamali-tespit'],
  ilgili: ['bilgisayarli-goru/arka-plan-cikarma', 'bilgisayarli-goru/nms'],
  girdiler: [
    { id: 'sigma', min: 0, max: 2, adim: 0.5, varsayilan: VARSAYILAN.sigma },
    { id: 'q', min: 0, max: 1, adim: 0.1, varsayilan: VARSAYILAN.q },
    { id: 'ortme', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.ortme },
    { id: 'kare', min: ILK_KARE, max: SON_KARE, adim: 1, varsayilan: VARSAYILAN.kare },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [
        h.f.olcumler.length,
        h.f.eslesme.length,
        h.yeniIz,
        h.e0,
        h.e1,
        h.e1d,
        h.e2,
        h.kazanc,
        h.degisim,
        h.degisimKapali,
        ...h.f.izler.flatMap((z) => [z.kimlik, z.kalman.x[0]!, z.kalman.x[1]!, z.kayip]),
      ];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        'from itertools import permutations',
        '',
        'F = np.eye(4)',
        'F[0, 2] = F[1, 3] = 1',
        'H = np.eye(2, 4)',
        's, q = {sigma:t}, {q:t}',
        'r = max(0.25, s * s)',
        'P0 = np.diag([r, r, 25, 25])',
        '',
        'def tahmin(x, P):',
        '    P = F @ P @ F.T + q * np.eye(4)',
        '    return F @ x, P',
        '',
        'def duzelt(x, P, z):',
        '    S = H @ P @ H.T + r * np.eye(2)',
        '    K = P @ H.T @ np.linalg.inv(S)',
        '    x = x + K @ (z - H @ x)',
        '    return x, P - K @ H @ P',
        '',
        'def esle(M):',
        '    n, m = M.shape',
        '    if n > m:',
        '        return [(i, j) for j, i',
        '                in esle(M.T)]',
        '    tum = permutations(range(m), n)',
        '    p = min(tum, key=lambda p:',
        '            M[range(n), p].sum())',
        '    return list(enumerate(p))',
        '',
        'izler, yeni = [], 1',
        'for t in range({kare:t} + 1):',
        '    O = olcumler(t, s, {ortme:t})',
        '    for z in izler:',
        '        z["x"], z["P"] = tahmin(',
        '            z["x"], z["P"])',
        '    M = np.array([[',
        '        1 - iou(kutu(z), o)',
        '        for o in O] for z in izler])',
        '    M = M.reshape(len(izler), len(O))',
        '    es = {i: j for i, j in esle(M)',
        '          if M[i, j] <= 0.9}',
        '    for i, z in enumerate(izler):',
        '        z["kayip"] += 1',
        '        if i in es:',
        '            m = merkez(O[es[i]])',
        '            zz = np.array(m[:2])',
        '            z["x"], z["P"] = duzelt(',
        '                z["x"], z["P"], zz)',
        '            z["wh"] = m[2:]',
        '            z["kayip"] = 0',
        '    izler = [z for z in izler',
        '             if z["kayip"] <= 3]',
        '    for j in range(len(O)):',
        '        if j in es.values():',
        '            continue',
        '        m = merkez(O[j])',
        '        z = {"id": yeni, "kayip": 0}',
        '        z["x"] = np.r_[m[:2], 0, 0]',
        '        z["P"], z["wh"] = P0, m[2:]',
        '        izler.append(z)',
        '        yeni += 1',
        'for z in izler:',
        '    print(z["id"], z["x"][:2])',
      ],
      isaret: {
        video: [32],
        olcum: [7, 33],
        'olcum-ortme': [33],
        tahmin: [4, 5, 11, 12, 13, 34, 35, 36],
        eslesme: [21, 22, 23, 24, 25, 26, 27, 28, 29, 37, 38, 39, 40, 41, 42],
        duzeltme: [6, 8, 15, 16, 17, 18, 19, 45, 46, 47, 48, 49, 50, 51],
        'duzeltme-yok': [43, 44],
        kayip: [43, 44, 52, 53],
        'ortme-yok': [33],
        'ortme-kapali': [33],
        'kalmansiz-karisir': [11, 35],
        'kalmansiz-ikisi': [11, 35],
        'kalmansiz-ayni': [11, 35],
        ozet: [32, 33, 34, 37, 43],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV, SciPy',
      satirlar: [
        'import cv2',
        'import numpy as np',
        'from scipy.optimize import (',
        '    linear_sum_assignment as esle)',
        '',
        's, q = {sigma:t}, {q:t}',
        'r = max(0.25, s * s)',
        '',
        'def filtre(m):',
        '    k = cv2.KalmanFilter(',
        '        4, 2, 0, cv2.CV_64F)',
        '    k.transitionMatrix = np.array(',
        '        [[1, 0, 1, 0], [0, 1, 0, 1],',
        '         [0, 0, 1, 0], [0, 0, 0, 1.]])',
        '    k.measurementMatrix = np.eye(2, 4)',
        '    k.processNoiseCov = q * np.eye(4)',
        '    k.measurementNoiseCov = (',
        '        r * np.eye(2))',
        '    k.statePost = np.array(',
        '        [[m[0]], [m[1]], [0.], [0.]])',
        '    k.errorCovPost = np.diag(',
        '        [r, r, 25., 25.])',
        '    return k',
        '',
        'izler, yeni = [], 1',
        'for t in range({kare:t} + 1):',
        '    O = olcumler(t, s, {ortme:t})',
        '    for z in izler:',
        '        p = z["k"].predict()',
        '        z["x"] = p[:2, 0]',
        '    M = np.array([[',
        '        1 - iou(kutu(z), o)',
        '        for o in O] for z in izler])',
        '    M = M.reshape(len(izler), len(O))',
        '    i, j = esle(M)',
        '    es = {a: b for a, b in zip(i, j)',
        '          if M[a, b] <= 0.9}',
        '    for a, z in enumerate(izler):',
        '        z["kayip"] += 1',
        '        if a in es:',
        '            m = merkez(O[es[a]])',
        '            zz = np.array(m[:2])',
        '            c = z["k"].correct(',
        '                zz.reshape(2, 1))',
        '            z["x"] = c[:2, 0]',
        '            z["wh"] = m[2:]',
        '            z["kayip"] = 0',
        '    izler = [z for z in izler',
        '             if z["kayip"] <= 3]',
        '    for b in range(len(O)):',
        '        if b in es.values():',
        '            continue',
        '        m = merkez(O[b])',
        '        z = {"id": yeni, "kayip": 0}',
        '        z["k"] = filtre(m)',
        '        z["x"], z["wh"] = m[:2], m[2:]',
        '        izler.append(z)',
        '        yeni += 1',
        'for z in izler:',
        '    print(z["id"], z["x"])',
      ],
      isaret: {
        video: [26],
        olcum: [6, 27],
        'olcum-ortme': [27],
        tahmin: [10, 11, 12, 13, 14, 16, 28, 29, 30],
        eslesme: [3, 4, 31, 32, 33, 34, 35, 36, 37],
        duzeltme: [7, 15, 17, 18, 40, 41, 42, 43, 44, 45, 46, 47],
        'duzeltme-yok': [38, 39],
        kayip: [38, 39, 48, 49],
        'ortme-yok': [27],
        'ortme-kapali': [27],
        'kalmansiz-karisir': [29],
        'kalmansiz-ikisi': [29],
        'kalmansiz-ayni': [29],
        ozet: [26, 27, 28, 31, 38],
      },
    },
  },
});
