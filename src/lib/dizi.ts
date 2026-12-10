import VERI from './dizi-veri.json';

// Diziler ünitesinin ortak hesapları: küçük dünyanın sözlüğü ve cümleleri, kayan pencere, bayt düzeyinde BPE,
// kelime vektörlerinde benzerlik ve benzetme, çok boyutlu PCA, dil modelinde örnekleme. Karar kaydı 008.
// Hepsi testte NumPy, tiktoken, scikit-learn ya da PyTorch ile karşılaştırılır.

export type Dil = 'tr' | 'en';
export const DILLER: readonly Dil[] = ['tr', 'en'];
export const SOZLUK: Readonly<Record<Dil, readonly string[]>> = VERI.sozluk;
export const BITIS = '.';
export interface CumleCifti {
  readonly tr: readonly string[];
  readonly en: readonly string[];
}
export const ORNEKLER: readonly CumleCifti[] = VERI.ornekler;
export const SERI: readonly number[] = VERI.seri;
export const BPE_METNI: Readonly<Record<Dil, string>> = VERI.bpe;

export function kimlikler(dil: Dil, kelimeler: readonly string[]): number[] {
  return kelimeler.map((k) => {
    const i = SOZLUK[dil].indexOf(k);
    if (i < 0) throw new Error(`sözlükte yok: ${k}`);
    return i;
  });
}

// --- Kayan pencere ---

export interface Pencere {
  readonly bas: number;
  readonly girdi: readonly number[];
  readonly hedef: readonly number[];
}

// Seride boy uzunlukta pencere, adım kadar kayarak. Pencereden hemen sonraki ufuk kadar değer hedeftir. NumPy'da
// sliding_window_view(seri, boy + ufuk)[::adim].
export function pencereler(seri: readonly number[], boy: number, adim: number, ufuk: number): Pencere[] {
  if (!(boy >= 1 && adim >= 1 && ufuk >= 1)) throw new Error(`pencere boyu, adım ve ufuk en az 1 olmalı: ${boy}, ${adim}, ${ufuk}`);
  const sonuc: Pencere[] = [];
  for (let bas = 0; bas + boy + ufuk <= seri.length; bas += adim) {
    sonuc.push({ bas, girdi: seri.slice(bas, bas + boy), hedef: seri.slice(bas + boy, bas + boy + ufuk) });
  }
  return sonuc;
}

// --- Bayt düzeyinde BPE ---

// GPT-2'nin bölme deseni: kısaltma ekleri, önünde en çok bir boşluk olan harf, rakam ve işaret öbekleri, boşluklar.
// Birleştirmeler bu parçaların içinde yapılır; bir token iki kelimeye yayılmaz.
const GPT2_DESENI = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
export const GPT2_DESEN_METNI = String.raw`'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+`;

export const parcala = (metin: string): string[] => metin.match(GPT2_DESENI) ?? [];
export const utf8 = (s: string): number[] => Array.from(new TextEncoder().encode(s));

export interface Birlesme {
  readonly a: number;
  readonly b: number;
  readonly yeni: number;
  // Birleştirildiği anda bu çiftin metinde kaç kez yan yana geçtiği.
  readonly sayi: number;
}

function birlestir(ids: readonly number[], a: number, b: number, yeni: number): number[] {
  const sonuc: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (i < ids.length - 1 && ids[i] === a && ids[i + 1] === b) {
      sonuc.push(yeni);
      i++;
    } else sonuc.push(ids[i]!);
  }
  return sonuc;
}

// Eğitim: her turda bütün parçalarda en sık yan yana duran çift yeni bir tokenla değiştirilir. Eşit sayıda çift
// varsa metinde önce görülen seçilir; Python'da sözlüğün ekleme sırası ve max ile aynı. Yeni tokenların numarası
// 256'dan başlar, ilk 256 numara baytların kendisidir.
export function bpeEgit(metin: string, adet: number): Birlesme[] {
  let parcalar = parcala(metin).map(utf8);
  const sonuc: Birlesme[] = [];
  for (let k = 0; k < adet; k++) {
    const sayim = new Map<number, number>();
    for (const p of parcalar) {
      for (let i = 0; i < p.length - 1; i++) {
        const anahtar = p[i]! * 65536 + p[i + 1]!;
        sayim.set(anahtar, (sayim.get(anahtar) ?? 0) + 1);
      }
    }
    let enIyi = -1;
    let enCok = 0;
    for (const [anahtar, n] of sayim) {
      if (n > enCok) {
        enCok = n;
        enIyi = anahtar;
      }
    }
    if (enIyi < 0) break;
    const [a, b] = [Math.floor(enIyi / 65536), enIyi % 65536];
    const yeni = 256 + k;
    parcalar = parcalar.map((p) => birlestir(p, a, b, yeni));
    sonuc.push({ a, b, yeni, sayi: enCok });
  }
  return sonuc;
}

// Kodlama: her parçada, öğrenilen birleştirmelerden en önce öğrenileni uygulanır, uygulanacak çift kalmayana dek.
// tiktoken aynı birleştirmelerle aynı tokenları verir.
export function bpeKodla(metin: string, birlesmeler: readonly Birlesme[]): number[][] {
  const sira = new Map(birlesmeler.map((m, i) => [m.a * 65536 + m.b, i]));
  return parcala(metin).map((p) => {
    let ids = utf8(p);
    for (;;) {
      let enIyi = -1;
      for (let i = 0; i < ids.length - 1; i++) {
        const r = sira.get(ids[i]! * 65536 + ids[i + 1]!);
        if (r !== undefined && (enIyi < 0 || r < enIyi)) enIyi = r;
      }
      if (enIyi < 0) return ids;
      const m = birlesmeler[enIyi]!;
      ids = birlestir(ids, m.a, m.b, m.yeni);
    }
  });
}

export function tokenBaytlari(id: number, birlesmeler: readonly Birlesme[]): number[] {
  if (id < 256) return [id];
  const m = birlesmeler[id - 256]!;
  return [...tokenBaytlari(m.a, birlesmeler), ...tokenBaytlari(m.b, birlesmeler)];
}

// Tokenın kartta yazısı. Geçerli UTF-8 ise metnin kendisi; Türkçe bir harfin yarısı gibi tek başına okunmayan
// baytlar onaltılık yazılır, örneğin ç'nin ilk baytı C3.
export function tokenYazisi(baytlar: readonly number[]): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(baytlar));
  } catch {
    return baytlar.map((b) => (b < 128 ? String.fromCharCode(b) : b.toString(16).toUpperCase())).join(' ');
  }
}

// --- Kelime vektörleri ---

export const nokta = (a: readonly number[], b: readonly number[]) => a.reduce((t, x, i) => t + x * b[i]!, 0);
export const uzunluk = (a: readonly number[]) => Math.sqrt(nokta(a, a));
// Sıfır vektörün yönü yoktur; scikit-learn gibi benzerlik 0 sayılır.
export const kosinus = (a: readonly number[], b: readonly number[]) => {
  const u = uzunluk(a) * uzunluk(b);
  return u === 0 ? 0 : nokta(a, b) / u;
};
export const birim = (a: readonly number[]) => {
  const u = uzunluk(a);
  return u === 0 ? a.map(() => 0) : a.map((x) => x / u);
};

export interface Komsu {
  readonly i: number;
  readonly benzerlik: number;
}

// Hedef vektöre kosinüs benzerliği en büyük k kelime; haric'teki kelimeler sayılmaz. Eşitlikte küçük numara önce.
export function enYakinlar(vektorler: readonly (readonly number[])[], hedef: readonly number[], k: number, haric: readonly number[] = []): Komsu[] {
  return vektorler
    .map((v, i) => ({ i, benzerlik: kosinus(v, hedef) }))
    .filter((c) => !haric.includes(c.i))
    .sort((x, y) => y.benzerlik - x.benzerlik || x.i - y.i)
    .slice(0, k);
}

// a − b + c: önce her vektör birim uzunluğa getirilir, gensim'in most_similar'ı gibi. Sonuç a'nın b'ye göre
// farkını c'ye ekler: kediler − kedi + köpek.
export function benzetme(vektorler: readonly (readonly number[])[], a: number, b: number, c: number) {
  const [va, vb, vc] = [a, b, c].map((i) => birim(vektorler[i]!));
  const hedef = va!.map((x, j) => x - vb![j]! + vc![j]!);
  return { hedef, komsular: enYakinlar(vektorler, hedef, 3, [a, b, c]) };
}

// Simetrik matrisin özdeğerleri ve özvektörleri, Jacobi döndürmeleriyle. Büyükten küçüğe sıralı; vektorler[k],
// k. özdeğerin özvektörüdür.
export function simetrikOz(A: readonly (readonly number[])[]) {
  const n = A.length;
  const a = A.map((r) => [...r]);
  const v: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let tur = 0; tur < 100; tur++) {
    let disari = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) disari += a[p]![q]! ** 2;
    if (disari < 1e-30) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p]![q]!;
        if (Math.abs(apq) < 1e-300) continue;
        const teta = (a[q]![q]! - a[p]![p]!) / (2 * apq);
        const t = Math.sign(teta || 1) / (Math.abs(teta) + Math.sqrt(teta * teta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const [akp, akq] = [a[k]![p]!, a[k]![q]!];
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const [apk, aqk] = [a[p]![k]!, a[q]![k]!];
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const [vkp, vkq] = [v[k]![p]!, v[k]![q]!];
          v[k]![p] = c * vkp - s * vkq;
          v[k]![q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const sira = Array.from({ length: n }, (_, i) => i).sort((x, y) => a[y]![y]! - a[x]![x]!);
  return { degerler: sira.map((i) => a[i]![i]!), vektorler: sira.map((i) => v.map((r) => r[i]!)) };
}

// Çok boyutlu verinin ilk iki temel bileşene izdüşümü. Veri ortalaması çıkarılarak merkezlenir, kovaryans n − 1'e
// bölünür; scikit-learn'ün PCA'sı gibi. Bir bileşenin yönü iki türlü seçilebilir; scikit-learn gibi mutlak değeri
// en büyük öğesi artı olacak biçimde seçilir. aciklanan: iki bileşenin açıkladığı varyans oranı.
export function pcaIki(X: readonly (readonly number[])[]) {
  const n = X.length;
  const d = X[0]!.length;
  const ort = Array.from({ length: d }, (_, j) => X.reduce((t, r) => t + r[j]!, 0) / n);
  const M = X.map((r) => r.map((x, j) => x - ort[j]!));
  const C = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => M.reduce((t, r) => t + r[i]! * r[j]!, 0) / (n - 1)));
  const oz = simetrikOz(C);
  const bilesenler = oz.vektorler.slice(0, 2).map((v) => {
    let enBuyuk = 0;
    v.forEach((x, j) => {
      if (Math.abs(x) > Math.abs(v[enBuyuk]!)) enBuyuk = j;
    });
    return v[enBuyuk]! < 0 ? v.map((x) => -x) : v;
  });
  const toplam = oz.degerler.reduce((t, x) => t + x, 0);
  return {
    izdusum: M.map((r) => bilesenler.map((b) => nokta(r, b)) as [number, number]),
    bilesenler,
    aciklanan: [oz.degerler[0]! / toplam, oz.degerler[1]! / toplam] as const,
  };
}

// --- Örnekleme ---

export function softmax(z: readonly number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((x) => Math.exp(x - m));
  const t = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / t);
}

// Sıcaklık: logitler sıcaklığa bölünür ve softmax'tan geçer. Küçük sıcaklık dağılımı sivriltir, büyüğü düzleştirir.
export const sicaklikla = (logit: readonly number[], sicaklik: number): number[] => softmax(logit.map((z) => z / sicaklik));

// Top-k: en olası k aday kalır, ötekilerin olasılığı sıfırlanır ve kalanlar yeniden 1'e tamamlanır. k sıfırsa
// kesme yapılmaz. Eşit olasılıkta küçük numara önce sayılır.
export function topK(p: readonly number[], k: number): number[] {
  if (k <= 0 || k >= p.length) return [...p];
  const kalan = new Set(
    p
      .map((x, i) => ({ x, i }))
      .sort((a, b) => b.x - a.x || a.i - b.i)
      .slice(0, k)
      .map((c) => c.i),
  );
  const q = p.map((x, i) => (kalan.has(i) ? x : 0));
  const t = q.reduce((a, b) => a + b, 0);
  return q.map((x) => x / t);
}

// Ters dağılım fonksiyonuyla seçim: [0, 1) aralığındaki u için birikimli olasılığı u'yu ilk geçen token.
export function sec(p: readonly number[], u: number): number {
  let t = 0;
  for (let i = 0; i < p.length; i++) {
    t += p[i]!;
    if (u < t && p[i]! > 0) return i;
  }
  let son = p.length - 1;
  while (son > 0 && p[son]! === 0) son--;
  return son;
}

export const enOlasi = (p: readonly number[]): number => p.reduce((e, x, i) => (x > p[e]! ? i : e), 0);
