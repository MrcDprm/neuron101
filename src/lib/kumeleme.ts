import { tohumluUretec } from './rastgele.ts';

// 7. ünitenin kümeleme algoritmaları: k-means ve k-means++ başlangıcı, küme içi kareler toplamı, siluet, DBSCAN,
// hiyerarşik kümeleme. Hepsi iki boyutlu noktalarla çalışır; uzaklık Öklid uzaklığıdır.
export type Nokta = readonly [number, number];

// Küme renkleri: k en fazla 4. Veri tahtası hem noktaları hem zemini bu sırayla boyar; zemin yazısındaki 0, 1, 2, 3
// harfleri bu listenin sırasıdır.
export const KUME_RENK = ['gol', 'rota', 'pirinc', 'toprak'] as const;
export const kumeRengi = (c: number): string => KUME_RENK[c] ?? 'murekkep';

export const uzaklik2 = (a: Nokta, b: Nokta) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
export const uzaklik = (a: Nokta, b: Nokta) => Math.sqrt(uzaklik2(a, b));

// En yakın merkezin sırası; eşitlikte sırası küçük olan.
export function enYakin(p: Nokta, merkezler: readonly Nokta[]): number {
  let en = 0;
  for (let c = 1; c < merkezler.length; c++) if (uzaklik2(p, merkezler[c]!) < uzaklik2(p, merkezler[en]!)) en = c;
  return en;
}

// Küme içi kareler toplamı: her noktanın kendi merkezine uzaklığının karesi, toplanır. k-means bunu küçültür.
export const kareler = (noktalar: readonly Nokta[], atama: readonly number[], merkezler: readonly Nokta[]) =>
  noktalar.reduce((s, p, i) => s + uzaklik2(p, merkezler[atama[i] ?? 0] ?? p), 0);

export type Baslangic = 'rastgele' | 'arti';

// İlk merkezler. Rastgele: k ayrı nokta eşit olasılıkla seçilir; seçilmiş bir sıra gelirse yeniden çekilir.
// k-means++: ilk merkez rastgele bir nokta; sonrakiler, en yakın merkeze uzaklığının karesiyle orantılı olasılıkla.
// Uzak noktalar daha çok seçilir, merkezler verinin farklı yerlerinden başlar. Bütün noktalar seçilmiş merkezlerin
// üstündeyse, örneğin hepsi aynı yere sürüklenmişse, sonraki merkez yine rastgele bir noktadır.
export function baslangic(noktalar: readonly Nokta[], k: number, yontem: Baslangic, tohum: number): number[] {
  const r = tohumluUretec(tohum);
  const n = noktalar.length;
  const rastgeleSira = () => Math.min(n - 1, Math.floor(r.sayi() * n));
  const secilen: number[] = [];
  if (yontem === 'rastgele') {
    while (secilen.length < Math.min(k, n)) {
      const i = rastgeleSira();
      if (!secilen.includes(i)) secilen.push(i);
    }
    return secilen;
  }
  secilen.push(rastgeleSira());
  while (secilen.length < Math.min(k, n)) {
    const d = noktalar.map((p) => Math.min(...secilen.map((s) => uzaklik2(p, noktalar[s]!))));
    const toplam = d.reduce((a, b) => a + b, 0);
    if (toplam <= 0) {
      secilen.push(rastgeleSira());
      continue;
    }
    const s = r.sayi() * toplam;
    let birikim = 0;
    let secim = n - 1;
    for (let i = 0; i < n; i++) {
      birikim += d[i]!;
      if (s < birikim) {
        secim = i;
        break;
      }
    }
    secilen.push(secim);
  }
  return secilen;
}

export interface KmeansTuru {
  // Bu turda kullanılan merkezler, atama, atamadan sonra kaydırılmış merkezler.
  readonly once: Nokta[];
  readonly atama: number[];
  readonly sonra: Nokta[];
  // Önceki tura göre küme değiştiren nokta sayısı; ilk turda bütün noktalar.
  readonly degisen: number;
  // Atamadan sonra eski merkezlerle ve merkezler kaydıktan sonra kareler toplamı.
  readonly karelerOnce: number;
  readonly karelerSonra: number;
  // Bu turda boş kalan bir küme var mı; boş kümenin merkezi yerinde kalır.
  readonly bos: boolean;
}

export interface KmeansSonucu {
  readonly ilk: number[];
  readonly turlar: KmeansTuru[];
  readonly atama: number[];
  readonly merkezler: Nokta[];
  readonly kareler: number;
  // Atamalar değişmeyince durdu mu; durmadıysa tur sınırına ulaştı.
  readonly yakinsadi: boolean;
}

export const KMEANS_TUR = 20;

// Lloyd algoritması: her nokta en yakın merkeze atanır, her merkez kendi noktalarının ortalamasına kayar. Atamalar
// bir önceki turla aynı olunca durur; o turun kaydı tutulmaz, çünkü hiçbir şey değişmemiştir.
export function kmeans(noktalar: readonly Nokta[], k: number, yontem: Baslangic, tohum: number, enFazla = KMEANS_TUR): KmeansSonucu {
  const ilk = baslangic(noktalar, k, yontem, tohum);
  let merkezler: Nokta[] = ilk.map((i) => noktalar[i]!);
  let atama: number[] = [];
  const turlar: KmeansTuru[] = [];
  let yakinsadi = false;
  for (let t = 0; t < enFazla; t++) {
    const yeni = noktalar.map((p) => enYakin(p, merkezler));
    if (t > 0 && yeni.every((c, i) => c === atama[i])) {
      yakinsadi = true;
      break;
    }
    const degisen = t === 0 ? noktalar.length : yeni.filter((c, i) => c !== atama[i]).length;
    const sonra = merkezler.map((m, c): Nokta => {
      const uyeler = noktalar.filter((_, i) => yeni[i] === c);
      if (uyeler.length === 0) return m;
      return [uyeler.reduce((s, p) => s + p[0], 0) / uyeler.length, uyeler.reduce((s, p) => s + p[1], 0) / uyeler.length];
    });
    turlar.push({
      once: merkezler,
      atama: yeni,
      sonra,
      degisen,
      karelerOnce: kareler(noktalar, yeni, merkezler),
      karelerSonra: kareler(noktalar, yeni, sonra),
      bos: merkezler.some((_, c) => !yeni.includes(c)),
    });
    atama = yeni;
    merkezler = sonra;
  }
  return { ilk, turlar, atama, merkezler, kareler: kareler(noktalar, atama, merkezler), yakinsadi };
}

// k-means++ ile 1'den deneme sayısına kadar her tohumla bir kez çalıştırır, kareler toplamı en küçük olanı döndürür;
// eşitlikte önceki tohum. scikit-learn'ün n_init seçeneği aynı işi yapar.
export const DENEME = 10;
export function enIyiKmeans(noktalar: readonly Nokta[], k: number, deneme = DENEME): KmeansSonucu {
  let en = kmeans(noktalar, k, 'arti', 1);
  for (let t = 2; t <= deneme; t++) {
    const s = kmeans(noktalar, k, 'arti', t);
    if (s.kareler < en.kareler) en = s;
  }
  return en;
}

// Siluet: her nokta için a kendi kümesindeki öteki noktalara ortalama uzaklık, b en yakın öteki kümenin noktalarına
// ortalama uzaklık; s = (b − a) / max(a, b). Tek noktalı kümede ya da tek bir dolu küme varsa s = 0.
export function siluetNoktasi(noktalar: readonly Nokta[], atama: readonly number[], i: number): { a: number; b: number; s: number } {
  const p = noktalar[i]!;
  const c = atama[i]!;
  const kumeler = [...new Set(atama)];
  const kendi = noktalar.filter((_, j) => j !== i && atama[j] === c);
  if (kendi.length === 0 || kumeler.length < 2) return { a: 0, b: 0, s: 0 };
  const a = kendi.reduce((t, q) => t + uzaklik(p, q), 0) / kendi.length;
  let b = Infinity;
  for (const d of kumeler) {
    if (d === c) continue;
    const oteki = noktalar.filter((_, j) => atama[j] === d);
    b = Math.min(b, oteki.reduce((t, q) => t + uzaklik(p, q), 0) / oteki.length);
  }
  const m = Math.max(a, b);
  return { a, b, s: m > 0 ? (b - a) / m : 0 };
}

export function siluet(noktalar: readonly Nokta[], atama: readonly number[]): { ort: number; s: number[] } {
  const s = noktalar.map((_, i) => siluetNoktasi(noktalar, atama, i).s);
  return { ort: s.reduce((t, v) => t + v, 0) / Math.max(1, s.length), s };
}

// Siluet ortalaması en büyük olan k; eşitlikte küçük k. s[0], k = 2'nin değeridir.
export function enIyiSiluet(s: readonly number[]): number {
  let en = 0;
  for (let i = 1; i < s.length; i++) if (s[i]! > s[en]! + 1e-12) en = i;
  return en + 2;
}

// Dirsek: ilk ve son k'nın kareler toplamı düz bir çizgiyle birleştirilir; dirsek, toplamı bu çizginin en çok
// altında kalan k'dır. Eşitlikte küçük k. w[0], k = 1'in değeridir. İkinci farka bakan kural, düşüşler
// geometrik azaldığında hep k = 2'yi seçer; bu kural gözün gördüğü kırılmayı bulur.
export function dirsek(w: readonly number[]): number {
  const n = w.length;
  const [a, z] = [w[0]!, w[n - 1]!];
  let en = 1;
  let enBosluk = -Infinity;
  for (let k = 1; k <= n; k++) {
    const bosluk = a + ((z - a) * (k - 1)) / (n - 1) - w[k - 1]!;
    if (bosluk > enBosluk + 1e-9) {
      enBosluk = bosluk;
      en = k;
    }
  }
  return en;
}

// Uzaklığı r'den küçük ya da eşit olan noktaları birbirine bağlayınca oluşan gruplar. sirali: büyükten küçüğe,
// eşit boyda ilk noktası önce gelen; her grubun noktaları sıralı.
export function baglantiliGruplar(noktalar: readonly Nokta[], r: number): { sayi: number; sirali: number[][] } {
  const ata = noktalar.map((_, i) => i);
  const kok = (i: number): number => {
    while (ata[i] !== i) i = ata[i]!;
    return i;
  };
  for (let i = 0; i < noktalar.length; i++) {
    for (let j = 0; j < i; j++) if (uzaklik(noktalar[i]!, noktalar[j]!) <= r + 1e-9) ata[kok(i)] = kok(j);
  }
  const gruplar = new Map<number, number[]>();
  noktalar.forEach((_, i) => gruplar.set(kok(i), [...(gruplar.get(kok(i)) ?? []), i]));
  const sirali = [...gruplar.values()].sort((a, b) => b.length - a.length || a[0]! - b[0]!);
  return { sayi: sirali.length, sirali };
}

// En yalnız nokta: en yakın komşusu en uzakta olan. i nokta, j en yakın komşusu, d aralarındaki uzaklık; eşitlikte
// sırası küçük olan.
export function enYalniz(noktalar: readonly Nokta[]): { i: number; j: number; d: number } {
  let en = { i: 0, j: 0, d: -1 };
  noktalar.forEach((p, i) => {
    let yakin = { j: i, d: Infinity };
    noktalar.forEach((q, j) => {
      if (j !== i && uzaklik(p, q) < yakin.d) yakin = { j, d: uzaklik(p, q) };
    });
    if (yakin.d > en.d) en = { i, ...yakin };
  });
  return en;
}

// ε komşuluğu: uzaklığı ε'dan küçük ya da ona eşit olan noktalar, noktanın kendisi dahil.
export const komsular = (noktalar: readonly Nokta[], i: number, eps: number): number[] =>
  noktalar.flatMap((q, j) => (uzaklik(noktalar[i]!, q) <= eps + 1e-9 ? [j] : []));

export interface DbscanSonucu {
  // Her noktanın kümesi; −1 gürültü.
  readonly etiket: number[];
  readonly cekirdek: boolean[];
  readonly kumeSayisi: number;
}

// DBSCAN: ε komşuluğunda en az minPts nokta olan nokta çekirdektir. Noktalar sırayla gezilir; kümesi olmayan
// bir çekirdek yeni bir küme açar ve küme, çekirdekten çekirdeğe komşuluklar üzerinden büyür. Çekirdeğin
// komşusu olan ama kendisi çekirdek olmayan nokta sınır noktasıdır, ona ilk ulaşan kümeye girer. Hiçbir kümeye
// girmeyen nokta gürültüdür.
export function dbscan(noktalar: readonly Nokta[], eps: number, minPts: number): DbscanSonucu {
  const komsu = noktalar.map((_, i) => komsular(noktalar, i, eps));
  const cekirdek = komsu.map((k) => k.length >= minPts);
  const etiket = noktalar.map(() => -1);
  let c = 0;
  for (let i = 0; i < noktalar.length; i++) {
    if (!cekirdek[i] || etiket[i] !== -1) continue;
    etiket[i] = c;
    const kuyruk = [i];
    while (kuyruk.length > 0) {
      const j = kuyruk.shift()!;
      for (const q of komsu[j]!) {
        if (etiket[q] !== -1) continue;
        etiket[q] = c;
        if (cekirdek[q]) kuyruk.push(q);
      }
    }
    c++;
  }
  return { etiket, cekirdek, kumeSayisi: c };
}

// Hiyerarşik kümelemenin bağlantı türü: iki kümenin uzaklığı nasıl ölçülür. tek: en yakın iki üyenin uzaklığı;
// tam: en uzak iki üyenin; ortalama: bütün üye çiftlerinin uzaklıklarının ortalaması.
export type Baglanti = 'tek' | 'tam' | 'ortalama';

// İki kümenin uzaklığı. Çiftler a'nın üyeleri sırasıyla, her birinde b'nin üyeleri sırasıyla gezilir; defter aynı
// sırayla topladığı için ortalama da aynı sayıyı verir.
export function kumeUzakligi(noktalar: readonly Nokta[], a: readonly number[], b: readonly number[], baglanti: Baglanti): number {
  let en = baglanti === 'tam' ? -Infinity : Infinity;
  let toplam = 0;
  for (const i of a) {
    for (const j of b) {
      const d = uzaklik(noktalar[i]!, noktalar[j]!);
      if (baglanti === 'tek') en = Math.min(en, d);
      else if (baglanti === 'tam') en = Math.max(en, d);
      else toplam += d;
    }
  }
  return baglanti === 'ortalama' ? toplam / (a.length * b.length) : en;
}

// Tek ve tam bağlantıda uzaklığı belirleyen üye çifti: en yakın ya da en uzak iki üye. Eşitlikte önce gezilen çift.
export function belirleyenCift(noktalar: readonly Nokta[], a: readonly number[], b: readonly number[], baglanti: 'tek' | 'tam'): [number, number] {
  let en: [number, number] = [a[0]!, b[0]!];
  let enD = uzaklik(noktalar[en[0]]!, noktalar[en[1]]!);
  for (const i of a) {
    for (const j of b) {
      const d = uzaklik(noktalar[i]!, noktalar[j]!);
      if (baglanti === 'tek' ? d < enD : d > enD) [en, enD] = [[i, j], d];
    }
  }
  return en;
}

// Bir birleşme. a ve b birleşen iki kümenin kimliği: 0 … n − 1 tek noktalar, n + t de t. birleşmenin kurduğu küme,
// SciPy'deki gibi. h birleşmenin yüksekliği, yani iki kümenin uzaklığı. uyeler yeni kümenin noktaları: önce a'nın,
// sonra b'nin üyeleri. a, sırası en küçük noktayı içeren kümedir; böylece her kümenin ilk üyesi en küçük sıralı
// noktasıdır ve dendrogramın yaprakları mümkün olduğunca noktaların sırasıyla dizilir.
export interface Birlesme {
  readonly a: number;
  readonly b: number;
  readonly h: number;
  readonly uyeler: readonly number[];
}

// Birleştiren hiyerarşik kümeleme: her nokta kendi kümesiyle başlar; her adımda birbirine en yakın iki küme
// birleşir, tek küme kalana kadar. n nokta n − 1 birleşme verir. Kümeler bir listede durur, önce noktalar sırasıyla;
// birleşen iki küme listeden çıkar, yeni küme listenin sonuna eklenir. Eşit uzaklıkta listede önce gelen çift
// birleşir. Ortalama bağlantıda aynı uzaklık, toplama sırasına göre son basamakta farklı çıkabilir; bu yüzden 1e-9'dan
// küçük fark eşitlik sayılır. Kütüphaneler eşitliği başka bir sırayla bozabilir.
export function hiyerarsik(noktalar: readonly Nokta[], baglanti: Baglanti): Birlesme[] {
  let kumeler: { id: number; uyeler: readonly number[] }[] = noktalar.map((_, i) => ({ id: i, uyeler: [i] }));
  const birlesmeler: Birlesme[] = [];
  while (kumeler.length > 1) {
    let en = { i: 0, j: 1, h: Infinity };
    for (let i = 0; i < kumeler.length; i++) {
      for (let j = i + 1; j < kumeler.length; j++) {
        const h = kumeUzakligi(noktalar, kumeler[i]!.uyeler, kumeler[j]!.uyeler, baglanti);
        if (h < en.h - 1e-9) en = { i, j, h };
      }
    }
    const [p, q] = [kumeler[en.i]!, kumeler[en.j]!];
    const [a, b] = p.uyeler[0]! < q.uyeler[0]! ? [p, q] : [q, p];
    const uyeler = [...a.uyeler, ...b.uyeler];
    birlesmeler.push({ a: a.id, b: b.id, h: en.h, uyeler });
    kumeler = [...kumeler.filter((_, k) => k !== en.i && k !== en.j), { id: noktalar.length + birlesmeler.length - 1, uyeler }];
  }
  return birlesmeler;
}

// Dendrogramın yaprak sırası: kökün üyeleri. Her birleşmede önce a'nın, sonra b'nin üyeleri eklendiği için bu sırayla
// çizilen dallar birbirini kesmez.
export const yaprakSirasi = (n: number, birlesmeler: readonly Birlesme[]): number[] =>
  birlesmeler.length > 0 ? [...birlesmeler[birlesmeler.length - 1]!.uyeler] : Array.from({ length: n }, (_, i) => i);

// Ağacı k küme kalacak yerden kesmek: ilk n − k birleşme yapılır. Sonuç her noktanın küme numarası. Kümeler yaprak
// sırasında soldan sağa numaralanır; sahnede renkler dendrogramda soldan sağa dizilir.
export function kes(n: number, birlesmeler: readonly Birlesme[], k: number): number[] {
  const temsilci = Array.from({ length: n }, (_, i) => i);
  for (const b of birlesmeler.slice(0, Math.max(0, n - k))) for (const i of b.uyeler) temsilci[i] = b.uyeler[0]!;
  const numara = new Map<number, number>();
  for (const i of yaprakSirasi(n, birlesmeler)) if (!numara.has(temsilci[i]!)) numara.set(temsilci[i]!, numara.size);
  return temsilci.map((t) => numara.get(t)!);
}

// Dendrogramdaki en uzun boşluk: art arda iki birleşmenin yükseklik farkının en büyük olduğu yer. m boşluğun altında
// kalan birleşme sayısı; ağacı bu boşluktan kesmek n − m küme bırakır. alt ve ust boşluğun iki ucu. Eşitlikte
// alttaki boşluk seçilir. Boşluk sıfırdan uzun olmalı: bütün birleşmeler aynı yükseklikteyse, ya da ikiden az
// birleşme varsa, boşluk yoktur ve m 0 olur.
export function enUzunBosluk(birlesmeler: readonly Birlesme[]): { m: number; alt: number; ust: number } {
  let en = { m: 0, alt: 0, ust: 0 };
  let fark = 0;
  for (let t = 0; t + 1 < birlesmeler.length; t++) {
    const f = birlesmeler[t + 1]!.h - birlesmeler[t]!.h;
    if (f > fark + 1e-9) {
      fark = f;
      en = { m: t + 1, alt: birlesmeler[t]!.h, ust: birlesmeler[t + 1]!.h };
    }
  }
  return en;
}

// Dendrogramın dalları: her birleşme ters bir U. x0 ve x1 iki çocuğun yatay yeri, yaprak sırasındaki konumu cinsinden;
// bir kümenin yeri iki çocuğunun ortası. y0 ve y1 çocukların yüksekliği, tek nokta için 0; h birleşmenin yüksekliği.
export function dallar(n: number, birlesmeler: readonly Birlesme[]): { x0: number; y0: number; x1: number; y1: number; h: number }[] {
  const yer = new Map<number, readonly [number, number]>(yaprakSirasi(n, birlesmeler).map((i, k) => [i, [k, 0]] as const));
  return birlesmeler.map((b, t) => {
    const [x0, y0] = yer.get(b.a)!;
    const [x1, y1] = yer.get(b.b)!;
    yer.set(n + t, [(x0 + x1) / 2, b.h]);
    return { x0, y0, x1, y1, h: b.h };
  });
}
