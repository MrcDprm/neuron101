import type { StatePatch, Step } from '@root101/cekirdek';
import { konuTanimla, type Uretim } from '@/lib/konu.ts';
import { arkaPlanlar, esikle, fark, KARE_SAYISI, KARELER, NESNELER, onPlan, VIDEO_BOY, VIDEO_EN, type Kutu } from '@/lib/goru.ts';
import { kutuYamasi, maskeliAdres, resimYeri, tuvalAdres, type Yer } from '@/lib/goru-sahnesi.ts';
import { BOY, ORTA, YER, yazi } from '@/lib/goruntu-sahnesi.ts';
import type { Resim } from '@/lib/goruntu.ts';
import { SAHNE } from '@/components/sahneler/PikselSahnesi.tsx';

// Arka plan çıkarma: sabit kameranın 48 × 32'lik 24 karesinde hareket eden rakamları bulmak. Yöntem 0 kare farkı,
// her kare bir öncekinden çıkarılır. Yöntem 1 koşan ortalama: arka plan her karede öğrenme hızı kadar yeni kareye
// kayar, kare ondan çıkarılır, fark eşiklenir ve 3 × 3 medyan filtreyle temizlenir. 3 × 3 açma bu videodaki 2 piksel
// kalın çizgileri de sildiği için medyan seçildi.
// Varsayılan: hız 0,25, eşik 20, kare 14. 4 rakamı 5. kareden 14. kareye kadar yerinde durur; 14. karede arka plan
// onu 9 kare boyunca öğrenmiştir, payı 1 − 0,75⁹ ≈ 0,92 olur ve 4 temizlenmiş maskeden tamamen silinir; yürüyen 2 ile
// 7 maskede kalır. Eşik 20 zeminde birkaç gürültü pikselini geçirir, medyan bunları siler: temizliğin işe yaradığı
// görünür. Hız 0,05'e inince aynı karede 4 maskede kalır.
const VARSAYILAN = { yontem: 1, hiz: 0.25, esik: 20, kare: 14 } as const;
const PENCERE = 3;

const OLCEK = BOY / VIDEO_EN;
const SOL: Yer = { x: YER.sol.x, y: YER.sol.y, olcek: OLCEK };
const SAG: Yer = { x: YER.sag.x, y: YER.sag.y, olcek: OLCEK };
const SINIR = { n: VIDEO_EN, m: VIDEO_BOY };
const TAM: Kutu = [0, 0, VIDEO_EN, VIDEO_BOY];

// Şerit: seçilen kare çevresindeki 7 kare, görüntülerin altında.
const SERIT = { adet: 7, olcek: 1.4, aralik: 10, y: 214 } as const;
const SERIT_EN = VIDEO_EN * SERIT.olcek;
const SERIT_X = (SAHNE.genislik - (SERIT.adet * SERIT_EN + (SERIT.adet - 1) * SERIT.aralik)) / 2;
const seritYeri = (i: number): Yer => ({ x: SERIT_X + i * (SERIT_EN + SERIT.aralik), y: SERIT.y, olcek: SERIT.olcek });

// Kutular: yoksa null. ayni iki kutunun aynı yerde olduğunu söyler.
const ayni = (a: Kutu | null | undefined, b: Kutu | null | undefined) => !!a && !!b && a.every((x, i) => x === b[i]);
const icinde = (k: Kutu, x: number, y: number, pay = 0) => x >= k[0] - pay && x < k[2] + pay && y >= k[1] - pay && y < k[3] + pay;

// Videoda bir süre yerinde duran rakam: 4. Durduğu ilk ve son kare NESNELER'den çıkar.
const DURAN = NESNELER.findIndex((n) => n.kutular.some((k, t) => t > 0 && ayni(k, n.kutular[t - 1])));
const DUR_KUTULAR = NESNELER[DURAN]!.kutular;
const DUR_ILK = DUR_KUTULAR.findIndex((k, t) => ayni(k, DUR_KUTULAR[t + 1]));
const DUR_SON = DUR_KUTULAR.reduce((s, k, t) => (t > 0 && ayni(k, DUR_KUTULAR[t - 1]) ? t : s), DUR_ILK);
const DUR_KUTU = DUR_KUTULAR[DUR_ILK]!;
export const DURAN_RAKAM = NESNELER[DURAN]!.rakam;

// Koşan ortalama her öğrenme hızı için bir kez hesaplanır.
const ARKALAR = new Map<number, Resim[]>();
function arkalar(hiz: number): Resim[] {
  if (!ARKALAR.has(hiz)) ARKALAR.set(hiz, arkaPlanlar(KARELER, hiz));
  return ARKALAR.get(hiz)!;
}

const sayi = (m: Resim) => m.v.filter((x) => x > 0).length;

// Bir rakamın t'nci karedeki mürekkep pikselleri: kutusunun içinde, başka rakamın kutusuna düşmeyen koyu pikseller.
function murekkep(i: number, t: number): boolean[] {
  const k = NESNELER[i]!.kutular[t];
  const digerleri = NESNELER.filter((_, j) => j !== i).map((n) => n.kutular[t]).filter((x): x is Kutu => !!x);
  return KARELER[t]!.v.map((b, p) => {
    const [x, y] = [p % VIDEO_EN, Math.floor(p / VIDEO_EN)];
    return !!k && icinde(k, x, y) && b > 128 && !digerleri.some((d) => icinde(d, x, y));
  });
}

// Zemin: 0'dan t'ye kadar hiçbir rakamın kutusuna, bir piksel payla, girmemiş pikseller. Arka planda rakam izi
// kalmamıştır; buradaki ön plan pikselleri ışık değişiminden ve gürültüden gelir.
function zemin(t: number): boolean[] {
  const kutular = NESNELER.flatMap((n) => n.kutular.slice(0, t + 1)).filter((x): x is Kutu => !!x);
  return Array.from({ length: VIDEO_EN * VIDEO_BOY }, (_, p) => !kutular.some((k) => icinde(k, p % VIDEO_EN, Math.floor(p / VIDEO_EN), 1)));
}
const ortalama = (v: readonly number[], z: readonly boolean[]) => {
  let [s, n] = [0, 0];
  v.forEach((x, p) => {
    if (z[p]) [s, n] = [s + x, n + 1];
  });
  return n ? s / n : 0;
};

export function hesapla(g: Readonly<Record<string, number>>) {
  const yontem = Math.min(1, Math.max(0, Math.round(g['yontem'] ?? VARSAYILAN.yontem)));
  const hiz = Math.min(0.5, Math.max(0.05, Math.round((g['hiz'] ?? VARSAYILAN.hiz) * 100) / 100));
  const esik = Math.min(100, Math.max(10, Math.round(g['esik'] ?? VARSAYILAN.esik)));
  const t = Math.min(KARE_SAYISI - 1, Math.max(1, Math.round(g['kare'] ?? VARSAYILAN.kare)));
  const kare = KARELER[t]!;
  const ab = arkalar(hiz);
  // Kare farkında arka plan bir önceki karedir; koşan ortalamada t'nci kare gelmeden önceki ortalama.
  const arka = yontem === 0 ? KARELER[t - 1]! : ab[t]!;
  const farkR = fark(kare, arka);
  const ham = onPlan(kare, arka, esik, false);
  const temiz = onPlan(kare, arka, esik, true);
  // Seçilen yöntemle bir karenin medyandan geçmiş maskesi; şeritte kullanılır. İlk karenin karşılaştırılacağı kare yoktur.
  const maskeOf = (f: number): Resim | null => (f === 0 ? null : onPlan(KARELER[f]!, yontem === 0 ? KARELER[f - 1]! : ab[f]!, esik));
  // Koşan ortalamada karşılaştırma için kare farkının ham maskesi.
  const kareFarki = esikle(fark(kare, KARELER[t - 1]!), esik);
  return { yontem, hiz, esik, t, kare, arka, farkR, ham, temiz, maskeOf, kareFarki };
}

type Hesap = ReturnType<typeof hesapla>;

// Duran rakamın durumu: daha durmadı, duruyor, yerinden ayrıldı.
function duranDurumu(h: Hesap) {
  const { t, hiz, temiz } = h;
  const m = murekkep(DURAN, t);
  const toplam = m.filter(Boolean).length;
  const bulunan = m.filter((x, p) => x && temiz.v[p]! > 0).length;
  const oran = toplam ? bulunan / toplam : 0;
  const dur = t >= DUR_ILK && t <= DUR_SON ? t - DUR_ILK : 0;
  const pay = 1 - (1 - hiz) ** dur;
  // Yerinden ayrıldıktan sonra arka planda kalan payı ve eski yerinde ön plan sayılan pikseller.
  const sonra = t > DUR_SON ? t - DUR_SON - 1 : 0;
  const kalan = t > DUR_SON ? (1 - (1 - hiz) ** (DUR_SON - DUR_ILK + 1)) * (1 - hiz) ** sonra : 0;
  const simdiki = NESNELER.map((n) => n.kutular[t]).filter((x): x is Kutu => !!x);
  const hayalet = temiz.v.filter((x, p) => {
    const [px, py] = [p % VIDEO_EN, Math.floor(p / VIDEO_EN)];
    return x > 0 && icinde(DUR_KUTU, px, py) && !simdiki.some((k) => icinde(k, px, py));
  }).length;
  return { oran, dur, pay, kalan, hayalet };
}

// Kare farkında yürüyen bir rakam: iki karede de görünen ilk rakam, duran rakam hariç.
function yuruyenRakam(h: Hesap) {
  const { t, temiz } = h;
  const i = NESNELER.findIndex((n) => n.kutular[t] && n.kutular[t - 1] && !ayni(n.kutular[t], n.kutular[t - 1]));
  if (i < 0) return null;
  const m = murekkep(i, t);
  const onceki = murekkep(i, t - 1);
  const [k0, k1] = [NESNELER[i]!.kutular[t - 1]!, NESNELER[i]!.kutular[t]!];
  // yeni: bu karedeki mürekkepten maskede kalan; eski: önceki karede mürekkep olup artık kağıt olan ve maskede
  // kalan pikseller, yani rakamın bıraktığı iz.
  let [yeni, eski] = [0, 0];
  temiz.v.forEach((x, p) => {
    if (!x) return;
    if (m[p]) yeni++;
    else if (onceki[p]) eski++;
  });
  return { rakam: NESNELER[i]!.rakam, onceki: k0, simdi: k1, murekkep: m.filter(Boolean).length, yeni, eski };
}

export function uret(girdiler: Readonly<Record<string, number>>): Uretim {
  const h = hesapla(girdiler);
  const { t, kare } = h;
  const d = duranDurumu(h);
  const y = h.yontem === 0 ? yuruyenRakam(h) : null;
  const z = zemin(t);
  const zeminSay = z.filter(Boolean).length;
  const zeminHam = h.ham.v.filter((x, p) => x > 0 && z[p]).length;
  const zeminTemiz = h.temiz.v.filter((x, p) => x > 0 && z[p]).length;
  const zeminT = ortalama(kare.v, z);
  const zeminArka = ortalama(h.arka.v, z);
  const bas = Math.min(KARE_SAYISI - SERIT.adet, Math.max(0, t - Math.floor(SERIT.adet / 2)));

  const deger = {
    kare: t,
    onceki: t - 1,
    bas,
    son: bas + SERIT.adet - 1,
    hiz: h.hiz,
    yari: Math.log(0.5) / Math.log(1 - h.hiz),
    farkHam: sayi(h.kareFarki),
    duran: DURAN_RAKAM,
    durIlk: DUR_ILK,
    durSon: DUR_SON,
    dur: d.dur,
    pay: d.pay,
    yuzde4: Math.round(100 * d.oran),
    kalan: d.kalan,
    hayalet: d.hayalet,
    zemin0: ortalama(KARELER[0]!.v, z),
    zeminT,
    zeminArka,
    gecikme: zeminT - zeminArka,
    zeminSay,
    zeminHam,
    zeminTemiz,
    rakam: y?.rakam ?? 0,
    murekkep: y?.murekkep ?? 0,
    yeni: y?.yeni ?? 0,
    eski: y?.eski ?? 0,
    pencere: PENCERE,
  };
  const hesap = { esik: h.esik, ham: sayi(h.ham), temiz: sayi(h.temiz) };

  // Alt yazı bir ya da iki satır; ikinci satır yoksa önceki adımdan kalanı silinir.
  const alt = (anahtar: string, ikinci?: string): StatePatch => ({
    ...yazi('alt', 280, anahtar, 300),
    ...(ikinci ? yazi('alt2', 280, ikinci, 326) : { 'yazi-alt2': null }),
  });
  const sag = (src: string, baslik: string): StatePatch => ({ ...resimYeri('sag', kare, SAG, src), ...yazi('sag', ORTA.sag, baslik) });
  const serit = (maskeli: boolean): StatePatch =>
    Object.fromEntries(
      Array.from({ length: SERIT.adet }, (_, i) => {
        const f = bas + i;
        const m = maskeli ? h.maskeOf(f) : null;
        return [`resim-s${i}`, resimYeri('s', KARELER[f]!, seritYeri(i), m ? maskeliAdres(KARELER[f]!, m.v) : tuvalAdres(KARELER[f]!))['resim-s']!];
      }),
    );
  const gercekKutular: StatePatch = Object.fromEntries(
    NESNELER.map((n, i) => [`kutu-g${i}`, n.kutular[t] ? kutuYamasi('x', n.kutular[t]!, SOL, 'gercek', '', SINIR)['kutu-x']! : null]),
  );
  const maskeli = (m: Resim) => maskeliAdres(kare, m.v);

  const giris: Step = {
    id: 'video',
    duration: 1000,
    patch: {
      ...resimYeri('sol', kare, SOL, tuvalAdres(kare)),
      ...sag(tuvalAdres(KARELER[t - 1]!), 'onceki'),
      ...yazi('sol', ORTA.sol, 'kare'),
      ...serit(false),
      ...kutuYamasi('simdi', TAM, seritYeri(t - bas), 'tahmin'),
      ...alt('serit'),
    },
  };

  // Medyan: eşiklenmiş maske temizlenir; zeminde gürültü yoksa silecek bir şey olmadığını ayrıca söyler.
  const medyan: Step = {
    id: zeminHam > 0 ? 'medyan' : 'medyan-temiz',
    duration: 1100,
    patch: { ...sag(maskeli(h.temiz), 'temiz'), ...alt('medyanAlt', zeminHam > 0 ? 'medyanAlt2' : 'medyanTemizAlt2') },
  };

  const steps: Step[] = [giris];
  if (h.yontem === 0) {
    steps.push(
      { id: 'onceki-fark', duration: 1000, patch: { ...sag(tuvalAdres(h.farkR), 'oncekiFark'), ...alt('oncekiFarkAlt') } },
      { id: 'onceki-esik', duration: 1000, patch: { ...sag(maskeli(h.ham), 'maske'), ...gercekKutular, ...alt('maskeAlt') } },
      medyan,
    );
    if (y) {
      steps.push({
        id: 'kenarlar',
        duration: 1200,
        patch: {
          ...kutuYamasi('yerOnceki', y.onceki, SAG, 'elenen', '', SINIR),
          ...kutuYamasi('yerSimdi', y.simdi, SAG, 'gercek', '', SINIR),
          ...alt('kenarAlt', 'kenarLejant'),
        },
      });
    }
    const duruyor = t > DUR_ILK && t <= DUR_SON;
    steps.push({
      id: duruyor ? 'duran' : 'duran-yok',
      duration: 1200,
      patch: {
        'kutu-yerOnceki': null,
        'kutu-yerSimdi': null,
        ...(duruyor ? kutuYamasi('durYer', DUR_KUTU, SAG, 'oneri') : { 'kutu-durYer': null }),
        ...serit(true),
        ...alt(duruyor ? 'duranFarkAlt' : 'duranYokAlt'),
      },
    });
  } else {
    let durum: string;
    if (t < DUR_ILK) durum = 'yuruyen';
    else if (t <= DUR_SON) durum = d.oran < 0.5 ? 'karisti' : 'gorunur';
    else durum = d.hayalet >= 3 ? 'hayalet' : 'hayalet-yok';
    const durumAlt: Record<string, string> = { yuruyen: 'yuruyenAlt', karisti: 'duranAlt', gorunur: 'duranAlt', hayalet: 'hayaletAlt', 'hayalet-yok': 'hayaletAlt' };
    const isikSizdi = zeminTemiz > 0.01 * zeminSay;
    steps.push(
      { id: 'kare-farki', duration: 1100, patch: { ...sag(maskeli(h.kareFarki), 'kareFarki'), ...alt('kareFarkiAlt') } },
      { id: 'arka', duration: 1100, patch: { ...sag(tuvalAdres(h.arka), 'arka'), ...alt('arkaAlt', 'yariAlt') } },
      { id: 'fark', duration: 1000, patch: { ...sag(tuvalAdres(h.farkR), 'fark'), ...alt('farkAlt') } },
      { id: 'esik', duration: 1000, patch: { ...sag(maskeli(h.ham), 'maske'), ...gercekKutular, ...alt('maskeAlt') } },
      medyan,
      {
        id: durum,
        duration: 1300,
        patch: {
          ...(durum === 'yuruyen' ? { 'kutu-durYer': null } : kutuYamasi('durYer', DUR_KUTU, SAG, 'oneri')),
          ...serit(true),
          ...alt(durumAlt[durum]!),
        },
      },
      { id: isikSizdi ? 'isik-sizdi' : 'isik', duration: 1100, patch: { 'kutu-durYer': null, ...alt('isikAlt', 'isikAlt2') } },
    );
  }
  steps.push({ id: 'ozet', duration: 500 });
  return { timeline: { initial: { deger, hesap }, steps } };
}

export default konuTanimla({
  unite: 'bilgisayarli-goru',
  slug: 'arka-plan-cikarma',
  sira: 1,
  sahne: { tur: 'piksel' },
  onKosul: ['goruntu-isleme/esikleme', 'goruntu-isleme/yumusatma'],
  ilgili: ['bilgisayarli-goru/nesne-takibi', 'goruntu-isleme/morfoloji', 'bilgisayarli-goru/iou'],
  girdiler: [
    { id: 'yontem', min: 0, max: 1, adim: 1, varsayilan: VARSAYILAN.yontem },
    { id: 'hiz', min: 0.05, max: 0.5, adim: 0.05, varsayilan: VARSAYILAN.hiz },
    { id: 'esik', min: 10, max: 100, adim: 5, varsayilan: VARSAYILAN.esik },
    { id: 'kare', min: 1, max: KARE_SAYISI - 1, adim: 1, varsayilan: VARSAYILAN.kare },
  ],
  uret,
  defter: {
    hesapla: (g) => {
      const h = hesapla(g);
      return [h.farkR.v.reduce((s, x) => s + x, 0), sayi(h.ham), sayi(h.temiz)];
    },
  },
  kod: {
    sifirdan: {
      kutuphane: 'NumPy',
      satirlar: [
        'import numpy as np',
        '',
        'def medyan(m):',
        '    p = np.pad(m, 1, mode="edge")',
        '    k = [p[i:i + 32, j:j + 48]',
        '         for i in range(3)',
        '         for j in range(3)]',
        '    return np.median(k, axis=0)',
        '',
        'K = np.array(KARELER, float)',
        'K = K.reshape(24, 32, 48)',
        't, a = {kare:t}, {hiz}',
        'arka = K[0].copy()',
        'for k in K[:t]:',
        '    arka = (1 - a) * arka + a * k',
        'if {yontem:t} == 0:',
        '    arka = K[t - 1]',
        'fark = np.abs(K[t] - arka)',
        'ham = np.where(fark > {esik:t}, 255, 0)',
        'on = medyan(ham)',
        'print((ham > 0).sum(),',
        '      (on > 0).sum())',
      ],
      isaret: {
        video: [10, 11],
        'kare-farki': [16, 17, 18],
        arka: [13, 14, 15],
        fark: [18],
        esik: [19],
        medyan: [3, 4, 5, 6, 7, 8, 20],
        'medyan-temiz': [3, 4, 8, 20],
        yuruyen: [19, 20],
        gorunur: [14, 15],
        karisti: [14, 15],
        hayalet: [14, 15],
        'hayalet-yok': [14, 15],
        isik: [15, 19],
        'isik-sizdi': [15, 19],
        'onceki-fark': [16, 17, 18],
        'onceki-esik': [19],
        kenarlar: [18, 19, 20],
        duran: [18, 19, 20],
        'duran-yok': [18, 19, 20],
        ozet: [15, 18, 19, 20],
      },
    },
    kutuphane: {
      kutuphane: 'OpenCV',
      satirlar: [
        'import cv2',
        'import numpy as np',
        '',
        'K = np.array(KARELER, np.float64)',
        'K = K.reshape(24, 32, 48)',
        't, a = {kare:t}, {hiz}',
        'arka = K[0].copy()',
        'for k in K[:t]:',
        '    cv2.accumulateWeighted(',
        '        k, arka, a)',
        'if {yontem:t} == 0:',
        '    arka = K[t - 1]',
        'fark = cv2.absdiff(K[t], arka)',
        '_, ham = cv2.threshold(',
        '    fark, {esik:t}, 255,',
        '    cv2.THRESH_BINARY)',
        'ham = ham.astype(np.uint8)',
        'on = cv2.medianBlur(ham, 3)',
        'print((ham > 0).sum(),',
        '      (on > 0).sum())',
      ],
      isaret: {
        video: [4, 5],
        'kare-farki': [11, 12, 13],
        arka: [7, 8, 9, 10],
        fark: [13],
        esik: [14, 15, 16],
        medyan: [17, 18],
        'medyan-temiz': [17, 18],
        yuruyen: [14, 15, 16, 18],
        gorunur: [9, 10],
        karisti: [9, 10],
        hayalet: [9, 10],
        'hayalet-yok': [9, 10],
        isik: [9, 10, 15],
        'isik-sizdi': [9, 10, 15],
        'onceki-fark': [11, 12, 13],
        'onceki-esik': [14, 15, 16],
        kenarlar: [13, 14, 18],
        duran: [13, 14, 18],
        'duran-yok': [13, 14, 18],
        ozet: [9, 13, 14, 18],
      },
    },
  },
});
