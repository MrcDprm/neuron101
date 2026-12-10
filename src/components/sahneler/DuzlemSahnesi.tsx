import type { Rect, SceneState, Value } from '@root101/cekirdek';
import { icinde, okBasiYolu, okCizgisi, px, py, RENK, yayYolu, yMaxOf, type DuzlemOlcek } from '@neuron101/cizim';
import { doldur } from '@/lib/bicim.ts';
import { dildeMi, dilYazisi } from '@/lib/sahne-dili.ts';
import type { TutamacYeri } from '@/lib/donusum.ts';
import type { DuzlemTanimi } from '@/lib/konu.ts';
import { halkaOf, KALABALIK } from '@/lib/tutamac.ts';

// Sahne masadaki sahne alanının oranındadır; düzlem sahnenin neredeyse tamamını kaplar.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const BOLGE = {
  duzlem: { x: 40, y: 20, genislik: 480, yukseklik: 296 },
} as const;
// Etiketler bu pencerenin içinde kalır.
export const PENCERE = { x: 0, y: 0, genislik: SAHNE.genislik, yukseklik: SAHNE.yukseklik } as const;
// Telefonda sahne küçüldüğü için etiketler büyük yazılır ki okunur boyda kalsın.
export const ETIKET_BOYU = 15;
export const ETIKET_BOYU_DAR = 21;
// Eksen adlarının yazı boyu, sahne-etiketi sınıfıyla aynı.
export const EKSEN_ADI_BOYU = 13;
export const NOKTA_R = 5.5;

const RENKLER: Readonly<Record<string, string>> = {
  murekkep: RENK.murekkep,
  rota: RENK.rota,
  gol: RENK.gol,
  pirinc: RENK.pirinc,
  toprak: RENK.toprak[3],
};

export const olcekOf = (d: DuzlemTanimi): DuzlemOlcek => ({ ...d, alan: BOLGE.duzlem });

const sayi = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yazi = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

// Etiketin bağlı olduğu yer: bir nokta, okun ucu ya da bir doğrunun üstünde bir yer. Etiket bu yere r'den çok
// yaklaşmaz, böylece noktayı ve çevresindeki tutamaç halkasını örtmez. yon, etiketin tercih ettiği taraf; sahnede
// y aşağı doğru artar, sağ üst [1, -1].
export interface Capa {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly yon: readonly [number, number];
}

export interface Etiket {
  readonly id: string;
  readonly metin: string;
  readonly x: number;
  readonly y: number;
  readonly hiza: 'start' | 'middle' | 'end';
  readonly boy: number;
  // Tercih sırasıyla çapalar. Bir nokta ya da okun ucu tek çapadır; doğru ve parça etiketleri boylarınca kayabilir.
  readonly capalar?: readonly Capa[];
  // ayir'ın etiketi yazdığı yuva. Sürüklerken bir sonraki çizimde etiket bu yuvada kalmaya çalışır.
  readonly yuva?: Yuva;
}

// Etiketin çapasına göre yeri: bir çapanın sekiz yanından biri ve o yanda ne kadar uzakta durduğu, çapanın
// çevresindeki ızgarada bir kare ya da çapasız etiketin kayabildiği yerlerden biri. Çapa sırası, yön YONLER'deki ve
// uzaklık EK_KATLARI'ndaki sırasıdır. Sürüklerken bir sonraki çizimde yuva yeniden kurulur; çapa kaymışsa etiket de
// onunla kayar.
export type Yuva =
  | { readonly tur: 'yan'; readonly capa: number; readonly yon: number; readonly kat: number }
  | { readonly tur: 'izgara'; readonly capa: number; readonly i: number; readonly j: number }
  | { readonly tur: 'kayma'; readonly sira: number };

// Etiketin kaçındığı şey: eksen adı, çentik sayısı, nokta. Yumuşak engel bir tutamaç halkasıdır; etiket önce
// halkaların dışında yer arar, hiç yer yoksa halkaya değebilir ama noktanın kendisine binmez.
export interface Engel {
  readonly kutu: Rect;
  readonly yumusak?: boolean;
}

// Bir doğru, bir eğrinin kısa bir parçası ya da bir okun gövdesi.
export interface CizgiEngeli {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

// Hafif engeller: hatanın karesi gibi yarı saydam alanlar ve çizgiler. Etiket bunların üstüne gelmemeyi yeğler ama
// onlardan kaçmak için ait olduğu şeyden uzaklaşmaz; yakında boş yer yoksa üstlerine yazılır. Birinden kaçarken
// ötekinin üstüne de geçmez.
export interface HafifEngeller {
  readonly zeminler?: readonly Rect[];
  readonly cizgiler?: readonly CizgiEngeli[];
}

// Etiket genişliğinin tahmini: italik etiket için karakter başına 0,62 em, bilerek geniş.
export const etiketGenisligi = (metin: string, boy = ETIKET_BOYU): number => metin.length * boy * 0.62;

// Sabit bir yazının kutusu; eksen adı gibi yazılar etiketlerle aynı ölçüyle engel olur.
export function yaziKutusu(metin: string, x: number, y: number, hiza: Etiket['hiza'], boy: number): Rect {
  const genislik = etiketGenisligi(metin, boy);
  return { x: hiza === 'start' ? x : hiza === 'end' ? x - genislik : x - genislik / 2, y: y - boy, width: genislik, height: boy * 1.3 };
}

// Sabit yazının harflerine yakın kutu: genişliği engel kutusununki kadar, yüksekliği harflerinki kadar, yani
// taban çizgisinden 0,8 boy yukarı ve 0,2 boy aşağı. Bir halkanın yazıya değip değmediği bu kutuyla ölçülür.
export function harfKutusu(metin: string, x: number, y: number, hiza: Etiket['hiza'], boy: number): Rect {
  return { ...yaziKutusu(metin, x, y, hiza, boy), y: y - boy * 0.8, height: boy };
}

// Bir noktanın çevresindeki kare kutu.
export const noktaKutusu = (x: number, y: number, r: number): Rect => ({ x: x - r, y: y - r, width: 2 * r, height: 2 * r });

// Etiketin çapasından uzaklığı: tutamaç halkası, halka çizgisi ve biraz boşluk.
export const capaUzakligi = (dar: boolean) => halkaOf(dar) + 3;

// Bundan soluk bir parça henüz belirmemiş ya da kaybolmakta olan parçadır; etiketlere engel sayılmaz.
export const GORUNUR = 0.15;

// Görünen bir nokta ya da okun ucu: çizilen işareti etiketlerin kesin engeli, çevresindeki tutamaç halkası
// yumuşak engeli.
export const noktaEngelleri = (x: number, y: number, isaret: Rect, dar: boolean): Engel[] => [
  { kutu: isaret },
  { kutu: noktaKutusu(x, y, halkaOf(dar) + 1), yumusak: true },
];

// Sahnenin üstündeki tutamaçlar da yumuşak engeldir: halkanın ya da kutunun kapladığı yer. Bir doğrunun ya da
// bir bölgenin tutamacı hiçbir noktada durmayabilir; etiket onun halkasına da binmez.
export const tutamacEngelleri = (tutamaclar: readonly TutamacYeri[], dar: boolean): Engel[] =>
  tutamaclar.map((t) => ({
    kutu:
      t.genislik !== undefined && t.yukseklik !== undefined
        ? { x: t.x - t.genislik / 2, y: t.y - t.yukseklik / 2, width: t.genislik, height: t.yukseklik }
        : noktaKutusu(t.x, t.y, halkaOf(dar) + 1),
    yumusak: true,
  }));

// Bir halkanın yazıyı soluklaştırmak için harf kutusuna en az girmesi gereken derinlik. Kutu harflerden biraz
// geniştir; köşesine sürtünen halka harflere değmez, yazı okunur kalır.
const HALKA_DERINLIGI = 1.5;

// Bir tutamaç halkasının bindiği sabit yazı, örneğin eksenin başındaki 0, soluk çizilir; halka yazının üstünde
// okunur, yazı yerinde kalır. Halkanın çizgisi yarıçaptan 1 piksel dışarı taşar ve harf kutusuna en az
// HALKA_DERINLIGI kadar girer. Kutu tutamaçları ve kalabalık halkalar zaten soluk durduğu için onların altındaki
// yazı değişmez.
export function halkaAltinda(harfler: Rect, tutamaclar: readonly TutamacYeri[], dar: boolean): boolean {
  if (tutamaclar.length > KALABALIK) return false;
  const r = halkaOf(dar) + 1 - HALKA_DERINLIGI;
  return tutamaclar.some((t) => t.genislik === undefined && kutuUzakligi(harfler, t.x, t.y) < r);
}

// Yazıyı pencerenin içine alır. Ortalanmış yazı yalnızca yana kayar, böylece altındaki ya da üstündeki şeyin
// hizasında kalır; üst ya da alt kenardan taşan yazı içeri çekilir.
function pencereyeAl(e: Etiket): Etiket {
  let x = e.x;
  if (e.hiza === 'middle') {
    const yarim = etiketGenisligi(e.metin, e.boy) / 2;
    x = Math.min(PENCERE.x + PENCERE.genislik - 4 - yarim, Math.max(PENCERE.x + 4 + yarim, x));
  }
  const y = Math.min(PENCERE.y + PENCERE.yukseklik - 3 - e.boy * 0.3, Math.max(PENCERE.y + 3 + e.boy, e.y));
  return x === e.x && y === e.y ? e : { ...e, x, y };
}

// Etiket pencereden yana taşacaksa öteki tarafa döner ve biraz aşağı iner. Bir noktaya, okun ucuna ya da bir
// doğruya bağlı etiket bunu kullanmaz; çapasının çevresindeki yerlerden pencereye sığanı seçer.
export function sigdir(e: Etiket): Etiket {
  if (e.hiza === 'middle') return pencereyeAl(e);
  const g = etiketGenisligi(e.metin, e.boy);
  const sol = e.hiza === 'start' ? e.x : e.x - g;
  const pencereSag = PENCERE.x + PENCERE.genislik - 4;
  const pencereSol = PENCERE.x + 4;
  if (sol + g > pencereSag) return pencereyeAl({ ...e, hiza: 'end', x: Math.min(e.x, pencereSag), y: e.y + 20 });
  if (sol < pencereSol) return pencereyeAl({ ...e, hiza: 'start', x: Math.max(e.x, pencereSol), y: e.y + 20 });
  return pencereyeAl(e);
}

// Etiketin kapladığı kutu; çakışma testi de aynı ölçüyü kullanır.
export function etiketKutusu(e: Etiket): Rect {
  return yaziKutusu(e.metin, e.x, e.y, e.hiza, e.boy);
}

// İki kutunun ortak alanı; değmeyen kutularda 0.
const ortakAlan = (p: Rect, q: Rect) =>
  Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y));

// Kutunun bir noktaya en yakın yerinin uzaklığı; nokta kutunun içindeyse 0.
function kutuUzakligi(k: Rect, x: number, y: number): number {
  return Math.hypot(Math.max(k.x - x, 0, x - k.x - k.width), Math.max(k.y - y, 0, y - k.y - k.height));
}

// Etiketin pencerenin içinde, kenarlardan biraz içeride durduğu; sigdir de aynı payları bırakır.
const pencerede = (k: Rect) =>
  k.x >= PENCERE.x + 4 - 1e-6 &&
  k.x + k.width <= PENCERE.x + PENCERE.genislik - 4 + 1e-6 &&
  k.y >= PENCERE.y + 3 - 1e-6 &&
  k.y + k.height <= PENCERE.y + PENCERE.yukseklik - 3 + 1e-6;

// Çapanın çevresindeki sekiz yer: sağ üst, sağ, sağ alt, alt, sol alt, sol, sol üst, üst.
const YONLER: readonly (readonly [number, number])[] = [
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
];

// Çapanın bir yanındaki yer; ek, çapadan fazladan uzaklık. Yandaki yerlerde kutu çapadan yatayda r kadar
// uzaktır; üstte ve altta ortalanır, dikeyde r kadar uzaktır. Kutunun üstü taban çizgisinden bir boy yukarıda,
// altı 0,3 boy aşağıdadır. Yer pencereden taşıyorsa içeri kayar; kayınca çapaya fazla yaklaşırsa ayir onu atlar.
function capaYeri(e: Etiket, c: Capa, [dx, dy]: readonly [number, number], ek: number): Etiket {
  const d = c.r + ek;
  const b = e.boy;
  if (dx === 0) return pencereyeAl({ ...e, hiza: 'middle', x: c.x, y: dy < 0 ? c.y - d - b * 0.3 : c.y + d + b });
  const y = dy < 0 ? c.y - 4 - ek - b * 0.3 : dy > 0 ? c.y + 4 + ek + b : c.y + b * 0.35;
  return pencereyeAl({ ...e, hiza: dx > 0 ? 'start' : 'end', x: c.x + dx * d, y });
}

// Sekiz yönün YONLER'deki sıraları, verilen yöne en yakın olandan başlayarak.
function yonSirasi([ux, uy]: readonly [number, number]): number[] {
  const n = Math.hypot(ux, uy) || 1;
  const benzerlik = (k: number) => {
    const [dx, dy] = YONLER[k]!;
    return (dx * ux + dy * uy) / (n * Math.hypot(dx, dy));
  };
  return YONLER.map((_, k) => k).sort((p, q) => benzerlik(q) - benzerlik(p));
}

interface Aday {
  readonly etiket: Etiket;
  readonly capa?: Capa;
  readonly yuva: Yuva;
}

// Çapanın yanındaki yerlerin çapadan fazladan uzaklığı, boy cinsinden: önce yakın yerler, sonra biraz uzaktakiler.
const EK_KATLARI = [0, 1.2, 2.4] as const;

// Çapasız etiketin, örneğin bir bölgenin adının, kayabildiği yerler: önce olduğu yer, sonra bir ve iki satır yukarı
// ya da aşağı, sonra iki yanı, en son üç satır yukarı ya da aşağı.
function kaymalarOf(e: Etiket): (readonly [number, number])[] {
  const s = e.boy * 1.35;
  return [[0, 0], [0, -s], [0, s], [0, -2 * s], [0, 2 * s], [-3 * e.boy, 0], [3 * e.boy, 0], [0, -3 * s], [0, 3 * s]];
}

// Çapanın bir yanındaki yer: c, etiketin çapaları arasında i. sıradadır; yon YONLER'de, kat EK_KATLARI'nda bir sıra.
function yanYeri(e: Etiket, c: Capa, i: number, yon: number, kat: number): Aday {
  return { etiket: capaYeri(e, c, YONLER[yon]!, e.boy * EK_KATLARI[kat]!), capa: c, yuva: { tur: 'yan', capa: i, yon, kat } };
}

// Çapanın çevresindeki ızgarada bir kare: kutunun ortası çapadan i yarım boy sağda, j yarım boy aşağıda; taban
// çizgisi ortanın 0,35 boy altındadır.
function izgaraYeri(e: Etiket, c: Capa, ci: number, i: number, j: number): Aday {
  const adim = e.boy / 2;
  return { etiket: { ...e, hiza: 'middle', x: c.x + i * adim, y: c.y + j * adim + e.boy * 0.35 }, capa: c, yuva: { tur: 'izgara', capa: ci, i, j } };
}

function kaymaYeri(e: Etiket, sira: number): Aday | null {
  const k = kaymalarOf(e)[sira];
  return k ? { etiket: sigdir({ ...e, x: e.x + k[0], y: e.y + k[1] }), yuva: { tur: 'kayma', sira } } : null;
}

// Yuvanın bu çizimdeki yeri. Etiketin o çapası ya da o yuvası artık yoksa null.
function yuvadaki(e: Etiket, yuva: Yuva): Aday | null {
  if (yuva.tur === 'kayma') return e.capalar?.length ? null : kaymaYeri(e, yuva.sira);
  const c = e.capalar?.[yuva.capa];
  if (!c) return null;
  if (yuva.tur === 'izgara') return izgaraYeri(e, c, yuva.capa, yuva.i, yuva.j);
  return YONLER[yuva.yon] && EK_KATLARI[yuva.kat] !== undefined ? yanYeri(e, c, yuva.capa, yuva.yon, yuva.kat) : null;
}

// İki yer aynı yuvada mı. yuvadaki her çizimde yeni bir yer kurar; bu yüzden yerler kimlikle değil yuvayla
// karşılaştırılır.
function ayniYuva(a: Yuva, b: Yuva): boolean {
  if (a.tur === 'kayma') return b.tur === 'kayma' && a.sira === b.sira;
  if (a.tur === 'izgara') return b.tur === 'izgara' && a.capa === b.capa && a.i === b.i && a.j === b.j;
  return b.tur === 'yan' && a.capa === b.capa && a.yon === b.yon && a.kat === b.kat;
}

// Bir etiketin denenecek yerleri, tercih sırasıyla. Çapası olan etiket tercih ettiği yönü bütün çapalarında dener,
// sonra bir sonraki yönü; en son aynı yerleri biraz daha uzakta. Böylece bir doğrunun etiketi yön değiştirmeden
// önce doğru boyunca kayar. Çapası olmayan etiket, örneğin bir bölgenin adı, önce olduğu yerde, sonra yukarı ya da
// aşağı, en son yana kayar.
function adaylar(e: Etiket): Aday[] {
  const capalar = e.capalar ?? [];
  if (capalar.length === 0) return kaymalarOf(e).flatMap((_, sira) => kaymaYeri(e, sira) ?? []);
  const siralar = capalar.map((c) => yonSirasi(c.yon));
  return EK_KATLARI.flatMap((_, kat) =>
    YONLER.flatMap((_, k) => capalar.map((c, i) => yanYeri(e, c, i, siralar[i]![k]!, kat))),
  );
}

// Çapalı etiketin yedek yerleri: çapanın çevresinde yarım boy aralıklı bir ızgara, etiket ortalanmış. Yerler
// çapaya yakınlığına göre sıralanır; yaklaşık aynı uzaklıktakilerden tercih edilen yöne yakın olan önce gelir.
// Çapadan dört boydan uzak yer denenmez ki etiket ait olduğu şeyden kopmasın; sinir verilirse ondan uzak yer de.
// yalniz verilirse ızgara yalnızca o çapanın çevresinde kurulur.
function izgara(e: Etiket, sinir = Infinity, yalniz?: Capa): Aday[] {
  const adim = e.boy / 2;
  const yari = { x: etiketGenisligi(e.metin, e.boy) / 2, y: e.boy * 0.65 };
  const yerler: { aday: Aday; uzaklik: number; benzerlik: number }[] = [];
  (e.capalar ?? []).forEach((c, ci) => {
    if (yalniz && c !== yalniz) return;
    const enUzak = Math.min(c.r + 4 * e.boy, sinir);
    const n = Math.hypot(c.yon[0], c.yon[1]) || 1;
    const [nx, ny] = [Math.ceil((yari.x + enUzak) / adim), Math.ceil((yari.y + enUzak) / adim)];
    for (let i = -nx; i <= nx; i++) {
      for (let j = -ny; j <= ny; j++) {
        const aday = izgaraYeri(e, c, ci, i, j);
        const uzaklik = kutuUzakligi(etiketKutusu(aday.etiket), c.x, c.y);
        if (uzaklik > enUzak) continue;
        const benzerlik = (i * c.yon[0] + j * c.yon[1]) / (n * (Math.hypot(i, j) || 1));
        // Uzaklık yarım boy biriminde yuvarlanır; böylece yakın uzaklıklarda yön belirleyici olur.
        yerler.push({ aday, uzaklik: Math.round(uzaklik / adim), benzerlik });
      }
    }
  });
  return yerler.sort((p, q) => p.uzaklik - q.uzaklik || q.benzerlik - p.benzerlik).map((y) => y.aday);
}

// Bir çizginin kutunun içinde kalan boyu; kutuya girmeyen çizgide 0. Çizgi kutunun dört kenarıyla kırpılır.
export function kutudakiBoy(k: Rect, c: CizgiEngeli): number {
  const [dx, dy] = [c.x2 - c.x1, c.y2 - c.y1];
  let [t0, t1] = [0, 1];
  // Her kenar için çizginin o kenara doğru gidişi ve başlangıcın kenarın içinde kalan payı.
  const kenarlar: readonly (readonly [number, number])[] = [
    [-dx, c.x1 - k.x],
    [dx, k.x + k.width - c.x1],
    [-dy, c.y1 - k.y],
    [dy, k.y + k.height - c.y1],
  ];
  for (const [p, q] of kenarlar) {
    if (p === 0) {
      // Kenara paralel çizgi kenarın dışındaysa kutuya hiç girmez.
      if (q < 0) return 0;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}

// Bir yerin bedeli: etiketin başka etiketlere, kesin engellere ve tutamaç halkalarına binen alanı. Önce gelen
// ağır basar; bir etikete az binmek, bir noktaya çok binmekten pahalıdır.
type Bedel = [number, number, number];
const dahaAz = (p: Bedel, q: Bedel) => (p[0] !== q[0] ? p[0] < q[0] : p[1] !== q[1] ? p[1] < q[1] : p[2] < q[2]);
const bos = (b: Bedel) => b[0] + b[1] + b[2] === 0;

function bedelOf(k: Rect, yerlesen: readonly Etiket[], engeller: readonly Engel[]): Bedel {
  const bedel: Bedel = [0, 0, 0];
  for (const b of yerlesen) bedel[0] += ortakAlan(k, etiketKutusu(b));
  for (const g of engeller) bedel[g.yumusak ? 2 : 1] += ortakAlan(k, g.kutu);
  return bedel;
}

// Yer hiçbir etikete ve engele binmiyor mu; ilk binişte durur.
function bosMu(k: Rect, yerlesen: readonly Etiket[], engeller: readonly Engel[]): boolean {
  return yerlesen.every((b) => ortakAlan(k, etiketKutusu(b)) === 0) && engeller.every((g) => ortakAlan(k, g.kutu) === 0);
}

// Yer pencereye sığıyor ve çapasına fazla yaklaşmıyorsa kutusu, yoksa null.
function gecerliKutu({ etiket, capa }: Aday): Rect | null {
  const k = etiketKutusu(etiket);
  return !pencerede(k) || (capa && kutuUzakligi(k, capa.x, capa.y) < capa.r - 0.5) ? null : k;
}

// Listedeki geçerli yerlerden bedeli en az olanı. Bedeli sıfır olan ilk yer hemen seçilir.
function enIyiYer(liste: readonly Aday[], yerlesen: readonly Etiket[], engeller: readonly Engel[]) {
  let secilen: Aday | undefined;
  let enAz: Bedel = [Infinity, Infinity, Infinity];
  for (const a of liste) {
    const k = gecerliKutu(a);
    if (!k) continue;
    const bedel = bedelOf(k, yerlesen, engeller);
    if (dahaAz(bedel, enAz)) {
      enAz = bedel;
      secilen = a;
      if (bos(bedel)) break;
    }
  }
  return { secilen, enAz };
}

// Etiketin ait olduğu şeye uzaklığı: çapalı etiketin kutusunun çapasına, çapasız etiketin ilk yerine uzaklığı.
const sahibineUzaklik = (e: Etiket, { etiket, capa }: Aday) =>
  capa ? kutuUzakligi(etiketKutusu(etiket), capa.x, capa.y) : Math.hypot(etiket.x - e.x, etiket.y - e.y);

// Etiket fontundaki harf genişlikleri, em cinsinden. Harfler tarayıcıda tek tek ölçülüp dört sınıfa toplandı;
// listede olmayan harf 0,55 em sayılır. Sahnelerdeki etiketlerin çoğunda toplam, gerçek genişlikten yüzde 5'ten az
// sapar.
const HARF_GENISLIKLERI = new Map<string, number>(
  (
    [
      [0.25, " ,.:;|iıjl'′·"],
      [0.33, 'ftr()1₁₂'],
      [0.63, '=+−0DNT∇'],
      [0.8, 'mw'],
    ] as const
  ).flatMap(([genislik, harfler]) => [...harfler].map((h) => [h, genislik] as const)),
);
// Taban çizgisinden yalnızca x yüksekliğine kadar çıkan harfler ve taban çizgisinin altına sarkan harfler.
const KISA_HARFLER = new Set('acemnorsuvwxzıçş=+−·,.₁₂');
const SARKAN_HARFLER = new Set('gjpqyçşğf()/|,');

// Etiketin her harfinin kapladığı yer, yaklaşık. Kısa harf taban çizgisinden 0,55 boy, öteki harfler 0,76 boy yukarı
// çıkar; sarkan harf 0,2 boy aşağı iner. Etiket kutusu bundan bilerek geniştir. Hafif engellere harf kutularıyla
// bakılır ki harflere değmeden yanından ya da arasından geçen bir çizgi etiketi yerinden etmesin.
export function etiketHarfleri(e: Etiket): Rect[] {
  const harfler = [...e.metin];
  const genislikler = harfler.map((h) => (HARF_GENISLIKLERI.get(h) ?? 0.55) * e.boy);
  const toplam = genislikler.reduce((t, g) => t + g, 0);
  let x = e.hiza === 'start' ? e.x : e.hiza === 'end' ? e.x - toplam : e.x - toplam / 2;
  const kutular: Rect[] = [];
  harfler.forEach((h, i) => {
    const ust = KISA_HARFLER.has(h) ? 0.55 : 0.76;
    const alt = SARKAN_HARFLER.has(h) ? 0.2 : 0;
    if (h !== ' ') kutular.push({ x, y: e.y - ust * e.boy, width: genislikler[i]!, height: (ust + alt) * e.boy });
    x += genislikler[i]!;
  });
  return kutular;
}

// Kutuların hepsini içine alan en küçük kutu.
function cevresi(kutular: readonly Rect[]): Rect {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const k of kutular) {
    [x0, y0] = [Math.min(x0, k.x), Math.min(y0, k.y)];
    [x1, y1] = [Math.max(x1, k.x + k.width), Math.max(y1, k.y + k.height)];
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

// Çapadan harflerin en yakın noktasına çekilen kısa bağ. Bu bağı bir çizgi kesiyorsa etiket o çizginin öbür
// yanındadır; okuyan, örneğin bir doğrunun adını yandaki doğrunun adı sanabilir.
function bagOf(c: Capa, harfler: Rect): CizgiEngeli {
  return { x1: c.x, y1: c.y, x2: Math.min(Math.max(c.x, harfler.x), harfler.x + harfler.width), y2: Math.min(Math.max(c.y, harfler.y), harfler.y + harfler.height) };
}

// Bir çizgi bağı kesiyor mu. Bağın çapadaki ilk birimi sayılmaz, çünkü etiketin kendi doğrusu çapadan geçer.
export function arayaGirer(bag: CizgiEngeli, c: CizgiEngeli): boolean {
  const [bx, by, cx, cy] = [bag.x2 - bag.x1, bag.y2 - bag.y1, c.x2 - c.x1, c.y2 - c.y1];
  const payda = bx * cy - by * cx;
  if (Math.abs(payda) < 1e-9) return false;
  const [ex, ey] = [c.x1 - bag.x1, c.y1 - bag.y1];
  // Kesişme bağın t, çizginin u kadar ilerisinde.
  const t = (ex * cy - ey * cx) / payda;
  const u = (ex * by - ey * bx) / payda;
  return t * Math.hypot(bx, by) > 1 && t <= 1 && u >= 0 && u <= 1;
}

// Bir yerin hafif bedeli: harflerin zeminlere binen alanı ve harflerin üstünden geçen çizgilerin boyu. Etiketle
// çapası arasına giren her çizgi, harflerin üstünden bir boy geçen çizgi kadar sayılır.
function hafifBedelOf({ etiket, capa }: Aday, { zeminler = [], cizgiler = [] }: HafifEngeller): [number, number] {
  const harfler = etiketHarfleri(etiket);
  if (harfler.length === 0) return [0, 0];
  // Harflerin çevresine girmeyen bir zemine ya da çizgiye harf harf bakmaya gerek yoktur.
  const cevre = cevresi(harfler);
  const bag = capa ? bagOf(capa, cevre) : null;
  let [zemin, cizgi] = [0, 0];
  for (const z of zeminler) if (ortakAlan(cevre, z) > 0) for (const k of harfler) zemin += ortakAlan(k, z);
  for (const c of cizgiler) {
    if (kutudakiBoy(cevre, c) > 0) for (const k of harfler) cizgi += kutudakiBoy(k, c);
    if (bag && arayaGirer(bag, c)) cizgi += etiket.boy;
  }
  return [zemin, cizgi];
}

// Seçilen yerin hafif bedeli varsa, hiçbir etikete ve engele binmeyen ve ait olduğu şeye sinir'den yakın yerlere
// bakılır; sinir, bu çizimin en iyi yerinin uzaklığından yarım boy fazlasıdır. Etiket, iki bedelin ikisi de
// artmayan ve en az biri azalan bir yere geçer: bir kareden kurtulmak için bir çizginin üstüne, bir çizgiden
// kurtulmak için bir karenin üstüne geçmez. Etiket yönünü değiştirir ya da doğrusu boyunca kayar, ama bir kareden ya
// da çizgiden kaçmak için ait olduğu şeyden uzaklaşmaz. Önce etiketin sekiz yeri denenir, sonra ızgara. Izgara ilk
// turda kurulmadıysa yalnızca seçilen yerin çapası çevresinde ve bu sınırın içinde kurulur; bütün çapalar için
// kurmak, bir hafif engelden kaçmak için pahalıdır.
function hafiftenKacin(
  e: Etiket,
  secilen: Aday,
  sinir: number,
  liste: readonly Aday[],
  izgaraYerleri: readonly Aday[],
  digerleri: readonly Etiket[],
  engeller: readonly Engel[],
  hafif: HafifEngeller,
): Aday {
  // Çapasız etiketin, örneğin bir bölgenin adının, ızgarası yoktur; kendi yerine yazıldıysa öteki yerleri bu
  // sınırın dışında kalır. Gidecek yeri olmayan etiket yerinde kalır, bedeline bakılmaz.
  if (!secilen.capa && liste.every((a) => ayniYuva(a.yuva, secilen.yuva) || sahibineUzaklik(e, a) > sinir)) return secilen;
  let enAz = hafifBedelOf(secilen, hafif);
  if (enAz[0] + enAz[1] === 0) return secilen;
  let en = secilen;
  const yakinIzgara = () => (secilen.capa ? izgara(e, sinir, secilen.capa) : []);
  for (const yerler of [() => liste, () => (izgaraYerleri.length > 0 ? izgaraYerleri : yakinIzgara())]) {
    for (const a of yerler()) {
      if (sahibineUzaklik(e, a) > sinir) continue;
      const k = gecerliKutu(a);
      if (!k || !bosMu(k, digerleri, engeller)) continue;
      const b = hafifBedelOf(a, hafif);
      // Bedellerden biri artıyorsa ya da ikisi de aynı kalıyorsa bu yere geçilmez.
      if (b[0] > enAz[0] || b[1] > enAz[1] || (b[0] === enAz[0] && b[1] === enAz[1])) continue;
      enAz = b;
      en = a;
      if (enAz[0] + enAz[1] === 0) return en;
    }
  }
  return en;
}

// Sürüklerken yuvadaki etiketin harflerine değebilecek kare alanı ve çizgi boyu, boy cinsinden. Harf kutuları
// harflerden geniş olduğu için bu kadar değme gözle seçilmez. Etiketle çapası arasına giren bir çizgi bir boy
// sayıldığı için her zaman bu payı aşar.
const ZEMIN_PAYI = 1 / 16;
const CIZGI_PAYI = 1 / 4;

// Yerin harflerine değen kareler ve çizgiler payın içinde mi.
function payIcinde(e: Etiket, a: Aday, hafif: HafifEngeller): boolean {
  const [zemin, cizgi] = hafifBedelOf(a, hafif);
  return zemin <= ZEMIN_PAYI * e.boy ** 2 && cizgi <= CIZGI_PAYI * e.boy;
}

// Sürüklerken etiket bir önceki çizimdeki yuvasında kalır; bu çizimin en iyi yeri ancak belirgin biçimde daha iyiyse
// oraya geçer. Yuvada kalmanın üç şartı var. Yuva boş olmalı: hiçbir etikete, engele ve tutamaç halkasına
// binmemeli. Ait olduğu şeye en iyi yerden en çok yarım boy uzak olmalı. En iyi yerin harflerine değen kareler ve
// çizgiler payın içindeyse yuvanınkiler de payın içinde olmalı. Şartlardan biri bozulursa yuvadaki yer null döner.
function eskiYuva(e: Etiket, yuva: Yuva, enIyi: Aday, yerlesen: readonly Etiket[], engeller: readonly Engel[], hafif: HafifEngeller): Aday | null {
  const a = yuvadaki(e, yuva);
  const k = a && gecerliKutu(a);
  if (!a || !k || !bosMu(k, yerlesen, engeller)) return null;
  if (sahibineUzaklik(e, a) > sahibineUzaklik(e, enIyi) + e.boy / 2) return null;
  return payIcinde(e, a, hafif) || !payIcinde(e, enIyi, hafif) ? a : null;
}

const yerlestir = (a: Aday): Etiket => ({ ...a.etiket, yuva: a.yuva });

// Kullanıcı parçaları istediği yere sürükleyebildiği için iki etiket aynı yere düşebilir, örneğin aynı yöne
// bakan iki okun ucunda. Her etiket sırayla, pencereye sığan, çapasına fazla yaklaşmayan ve öncekilere ve engellere
// binmeyen ilk yerine yazılır. Çapalı bir etiketin sekiz yerinin hepsi doluysa ızgaradaki en yakın boş yere
// yazılır. Hiç boş yer yoksa bedeli en az olan yer seçilir. Çakışma testleri hiçbir girdide binen kalmadığını
// denetler. Bütün etiketler yerleşince bir kareye ya da çizgiye binen ya da sahibiyle arasına bir çizgi giren her
// etiket, hafiftenKacin ile yakında daha boş bir yere geçer. Öteki etiketler bu sırada yerinden oynamaz: kaçan
// etiket başka bir etiketin yerini almaz, onu uzağa itmez. onceki, sürüklerken bir önceki çizimin etiketleridir;
// her etiket eskiYuva'nın şartlarıyla önceki yuvasında kalır. Sayfa açılınca ve değerin en son değiştirildiği adımdan
// başka adımlarda onceki boştur.
export function ayir(etiketler: readonly Etiket[], engeller: readonly Engel[] = [], hafif: HafifEngeller = {}, onceki: readonly Etiket[] = []): Etiket[] {
  const yuvalar = new Map(onceki.flatMap((e) => (e.yuva ? [[e.id, e.yuva] as const] : [])));
  const yerlesen: Etiket[] = [];
  const secimler: { e: Etiket; secilen: Aday; sinir: number; liste: readonly Aday[]; izgaraYerleri: readonly Aday[] }[] = [];
  for (const e of etiketler) {
    const liste = adaylar(e);
    const ilk = enIyiYer(liste, yerlesen, engeller);
    // Izgara pahalıdır; yalnızca sekiz yerin hepsi doluysa kurulur.
    const izgaraYerleri = !bos(ilk.enAz) && e.capalar?.length ? izgara(e) : [];
    const yedek = izgaraYerleri.length > 0 ? enIyiYer(izgaraYerleri, yerlesen, engeller) : null;
    const { secilen: enIyi, enAz } = yedek && dahaAz(yedek.enAz, ilk.enAz) ? yedek : ilk;
    const yuva = yuvalar.get(e.id);
    const eski = yuva && enIyi ? eskiYuva(e, yuva, enIyi, yerlesen, engeller, hafif) : null;
    const secilen = eski ?? enIyi;
    // Yalnızca hiçbir şeye binmeden yerleşen etiket hafif engelden kaçar; ötekinin yeri zaten bir uzlaşmadır. Yuvasında
    // kalan etiket, harflerine değenler payı aşarsa kaçar; payın içindeyse kaçmaz, yoksa gözle seçilmeyen bir değme
    // yüzünden sıçrardı. Kaçan etiket, ait olduğu şeye en iyi yerden en çok yarım boy uzaklaşır.
    if (enIyi && secilen && (eski ? !payIcinde(e, eski, hafif) : bos(enAz))) {
      secimler[yerlesen.length] = { e, secilen, sinir: sahibineUzaklik(e, enIyi) + e.boy / 2, liste, izgaraYerleri };
    }
    yerlesen.push(secilen ? yerlestir(secilen) : sigdir(liste[0]?.etiket ?? e));
  }
  if (!hafif.zeminler?.length && !hafif.cizgiler?.length) return yerlesen;
  secimler.forEach(({ e, secilen, sinir, liste, izgaraYerleri }, i) => {
    yerlesen[i] = yerlestir(hafiftenKacin(e, secilen, sinir, liste, izgaraYerleri, yerlesen.filter((_, j) => j !== i), engeller, hafif));
  });
  return yerlesen;
}

// Bir doğru parçasının etiketinin çapaları: sağ uçtan başlayıp parça boyunca geriye birkaç yer. Etiket uçta sol
// üste, öteki yerlerde doğrunun üstüne yazılmayı yeğler. Parçanın sol ucu x1'dedir.
export function dogruCapalari(x1: number, y1: number, x2: number, y2: number): Capa[] {
  const u = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [dx, dy] = [(x2 - x1) / u, (y2 - y1) / u];
  // Doğruya dik, yukarı bakan yön.
  const ust: readonly [number, number] = [dy, -dx];
  return [1, 0.82, 0.64, 0.46].map((t, i) => ({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, r: 6, yon: i === 0 ? [ust[0] - dx, ust[1] - dy] : ust }));
}

// Kısa bir parçanın, örneğin bir hata çizgisinin etiketinin çapaları: ortası, sonra iki yanı. Etiket parçaya dik
// yönde, sağda; parça yataysa üstünde durmayı yeğler.
export function parcaCapalari(x1: number, y1: number, x2: number, y2: number): Capa[] {
  const u = Math.hypot(x2 - x1, y2 - y1);
  const [dx, dy] = u > 1e-6 ? [(x2 - x1) / u, (y2 - y1) / u] : [0, 1];
  const yon: readonly [number, number] = Math.abs(dy) < 1e-9 ? [0, -1] : dy > 0 ? [dy, -dx] : [-dy, dx];
  return [0.5, 0.3, 0.7].map((t) => ({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, r: 8, yon }));
}

// Bir karedeki çizilecek her şeyin sahnedeki yeri. Sahne de çakışma testi de bunu kullanır. onceki, sürüklerken bir
// önceki çizimin etiketleridir; etiketler önceki yuvalarında kalmaya çalışır.
export function duzlemYerlesimi(
  d: DuzlemTanimi,
  frame: SceneState,
  etiketler: Readonly<Record<string, string>>,
  degerler: Readonly<Record<string, Value | undefined>>,
  dil: 'tr' | 'en',
  dar = false,
  tutamaclar: readonly TutamacYeri[] = [],
  onceki: readonly Etiket[] = [],
) {
  const o = olcekOf(d);
  const boy = dar ? ETIKET_BOYU_DAR : ETIKET_BOYU;
  // Etiket, noktası ya da okun ucu ile arasında tutamaç halkasının sığacağı kadar boşluk bırakır.
  const uzak = capaUzakligi(dar);
  const varliklar = Object.entries(frame).filter(([, e]) => dildeMi(e, dil));
  const tur = (on: string) => varliklar.filter(([id]) => id.startsWith(on));
  const etiketMetni = (anahtar: string) => (anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : '');
  // Varlığın etiketi: metindeki etiketler anahtarı ya da, anahtar yoksa, varlığın kendi iki dilli metni.
  const varlikMetni = (e: Readonly<Record<string, Value>>) => {
    const anahtar = yazi(e['etiket']);
    return anahtar ? etiketMetni(anahtar) : dilYazisi(e, dil);
  };
  const etiketlerOut: Etiket[] = [];
  const engeller: Engel[] = tutamacEngelleri(tutamaclar, dar);

  // Eksen adları: yatay eksenin sağ ucunun altında, dikey eksenin üst ucunun sağında. Etiketler bunlara binmez.
  const eksenX = px(o, 0);
  const eksenY = py(o, 0);
  const eksenAdi = (metin: string | undefined, x: number, y: number, hiza: 'start' | 'end') =>
    d.eksenler !== false && metin ? { metin, x, y, hiza, soluk: halkaAltinda(harfKutusu(metin, x, y, hiza, EKSEN_ADI_BOYU), tutamaclar, dar) } : null;
  const eksenAdlari = {
    x: eksenAdi(etiketler['x'], o.alan.x + o.alan.genislik, eksenY + 22, 'end'),
    y: eksenAdi(etiketler['y'], eksenX + 10, o.alan.y + 12, 'start'),
  };
  for (const a of [eksenAdlari.x, eksenAdlari.y]) if (a) engeller.push({ kutu: yaziKutusu(a.metin, a.x, a.y, a.hiza, EKSEN_ADI_BOYU) });

  const oklar = tur('ok-').map(([id, e]) => {
    const [x0, y0, x1, y1] = [px(o, sayi(e['x0'])), py(o, sayi(e['y0'])), px(o, sayi(e['x'])), py(o, sayi(e['y']))];
    const metin = varlikMetni(e);
    // Okun etiketi ucunun ötesinde, okun baktığı yönde; orası doluysa ucun çevresinde başka bir yerde.
    const u = Math.hypot(x1 - x0, y1 - y0);
    const [ux, uy] = u > 1e-6 ? [(x1 - x0) / u, (y1 - y0) / u] : [0, 0];
    if (metin) etiketlerOut.push({ id, metin, boy, x: x1, y: y1, hiza: 'start', capalar: [{ x: x1, y: y1, r: uzak, yon: u > 1e-6 ? [ux, uy] : [1, -1] }] });
    // Ok başı uçtan geriye 13 piksel uzanan bir üçgendir; ortasındaki kare onu örter.
    const opak = sayi(e['opacity'], 1);
    if (opak >= GORUNUR) engeller.push(...noktaEngelleri(x1, y1, noktaKutusu(x1 - ux * 5, y1 - uy * 5, 8), dar));
    return { id, x0, y0, x1, y1, renk: RENKLER[yazi(e['renk'])] ?? RENK.murekkep, opak };
  });
  const kesikler = tur('kesik-').map(([id, e]) => ({
    id,
    x1: px(o, sayi(e['x0'])),
    y1: py(o, sayi(e['y0'])),
    x2: px(o, sayi(e['x'])),
    y2: py(o, sayi(e['y'])),
    renk: RENKLER[yazi(e['renk'])] ?? RENK.soluk,
    opak: sayi(e['opacity'], 1),
  }));
  const noktalar = tur('nokta-').map(([id, e]) => {
    const x = px(o, sayi(e['x']));
    const y = py(o, sayi(e['y']));
    const metin = varlikMetni(e);
    // Etiket noktanın sağ üstünde; yer: 'alt' ise sağ altında. Orası doluysa noktanın çevresinde başka bir yerde.
    const alt = yazi(e['yer']) === 'alt';
    if (metin) etiketlerOut.push({ id, metin, boy, x, y, hiza: 'start', capalar: [{ x, y, r: uzak, yon: alt ? [1, 1] : [1, -1] }] });
    const opak = sayi(e['opacity'], 1);
    if (opak >= GORUNUR) engeller.push(...noktaEngelleri(x, y, noktaKutusu(x, y, NOKTA_R + 1.5), dar));
    return { id, x, y, renk: RENKLER[yazi(e['renk'])] ?? RENK.rota, opak };
  });
  const cokgenler = tur('cokgen-').map(([id, e]) => {
    const n = sayi(e['n']);
    const noktalar = Array.from({ length: n }, (_, i) => `${px(o, sayi(e[`x${i}`])).toFixed(1)},${py(o, sayi(e[`y${i}`])).toFixed(1)}`);
    return { id, noktalar: noktalar.join(' '), renk: RENKLER[yazi(e['renk'])] ?? RENK.toprak[2], opak: sayi(e['opacity'], 1) };
  });
  const yaylar = tur('yay-').map(([id, e]) => {
    const cx = px(o, sayi(e['x']));
    const cy = py(o, sayi(e['y']));
    const r = sayi(e['r'], 30);
    const a0 = sayi(e['a0']);
    const a1 = sayi(e['a1']);
    const metin = varlikMetni(e);
    // ters: 1 ise etiket yayın karşı tarafına, başlangıç noktasının öbür yanına yazılır.
    const orta = (a0 + a1) / 2 + (sayi(e['ters']) === 1 ? Math.PI : 0);
    if (metin) {
      etiketlerOut.push({ id, metin, boy, x: cx + (r + 14) * Math.cos(orta), y: cy - (r + 14) * Math.sin(orta) + 5, hiza: Math.cos(orta) >= 0 ? 'start' : 'end' });
    }
    return { id, yol: yayYolu(cx, cy, r, a0, a1), opak: sayi(e['opacity'], 1) };
  });

  // Eş yükselti elipsleri: kayıp yüzeyinin haritası. Dıştan içe doğru toprak tonu koyulaşır, dip en koyudur.
  const elipsler = tur('elips-').map(([id, e]) => ({
    id,
    cx: px(o, sayi(e['x'])),
    cy: py(o, sayi(e['y'])),
    rx: sayi(e['rx']) * (o.alan.genislik / (o.xMax - o.xMin)),
    ry: sayi(e['ry']) * (o.alan.genislik / (o.xMax - o.xMin)),
    ton: sayi(e['ton']),
    opak: sayi(e['opacity'], 1),
  }));
  // Serbest yazılar: bir alanın ya da bölgenin adı, verilen noktaya ortalanır.
  for (const [id, e] of tur('yazi-')) {
    const metin = varlikMetni(e);
    if (metin) etiketlerOut.push({ id, metin, boy, x: px(o, sayi(e['x'])), y: py(o, sayi(e['y'])) + boy * 0.35, hiza: 'middle' });
  }

  // Okların gövdeleri ve kesik yardımcı çizgiler hafif engeldir: etiket yakında boş yer varsa onların üstüne gelmez.
  const cizgiEngelleri: CizgiEngeli[] = [...oklar.map((a) => ({ x1: a.x0, y1: a.y0, x2: a.x1, y2: a.y1, opak: a.opak })), ...kesikler].filter((c) => c.opak >= GORUNUR);

  return {
    o,
    oklar,
    kesikler,
    noktalar,
    cokgenler,
    yaylar,
    elipsler,
    eksenAdlari,
    engeller,
    cizgiEngelleri,
    etiketler: ayir(etiketlerOut, engeller, { cizgiler: cizgiEngelleri }, onceki),
  };
}

interface Props {
  readonly duzlem: DuzlemTanimi;
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
  readonly dar?: boolean;
  readonly tutamaclar?: readonly TutamacYeri[];
  readonly onceki?: readonly Etiket[] | undefined;
}

// Vektör düzlemi: eksenler, oklar, kesik yardımcı çizgiler, çokgenler, açı yayları ve etiketler.
// Arkada ızgara yoktur; yalnızca eksenler ve birim çentikleri çizilir.
export default function DuzlemSahnesi({ duzlem, frame, baslik, etiketler, degerler, dil, dar = false, tutamaclar = [], onceki }: Props) {
  const y = duzlemYerlesimi(duzlem, frame, etiketler, degerler, dil, dar, tutamaclar, onceki);
  const { o } = y;
  const yUst = yMaxOf(o);
  const x0 = px(o, 0);
  const y0 = py(o, 0);
  const centikler: number[] = [];
  for (let k = Math.ceil(o.xMin); k <= Math.floor(o.xMax); k++) if (k !== 0) centikler.push(k);
  const dikCentikler: number[] = [];
  for (let k = Math.ceil(o.yMin); k <= Math.floor(yUst); k++) if (k !== 0) dikCentikler.push(k);
  const gorunum = `0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`;

  return (
    <svg viewBox={gorunum} role="img" aria-label={baslik} className="duzlem-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />
      {y.elipsler.map((e) => (
        <ellipse
          key={e.id}
          cx={e.cx}
          cy={e.cy}
          rx={e.rx}
          ry={e.ry}
          fill={RENK.toprak[Math.min(RENK.toprak.length - 1, Math.max(0, Math.round(e.ton)))]}
          stroke={RENK.murekkep}
          strokeWidth={1}
          strokeOpacity={0.6}
          opacity={e.opak}
        />
      ))}
      {duzlem.eksenler !== false && (
        <g>
      {icinde(o, 0, o.yMin) && (
        <line x1={x0} y1={o.alan.y} x2={x0} y2={o.alan.y + o.alan.yukseklik} stroke={RENK.murekkep} strokeWidth={1.4} />
      )}
      {icinde(o, o.xMin, 0) && (
        <line x1={o.alan.x} y1={y0} x2={o.alan.x + o.alan.genislik} y2={y0} stroke={RENK.murekkep} strokeWidth={1.4} />
      )}
      {centikler.map((k) => (
        <line key={`x${k}`} x1={px(o, k)} y1={y0 - 4} x2={px(o, k)} y2={y0 + 4} stroke={RENK.murekkep} strokeWidth={1.2} />
      ))}
      {dikCentikler.map((k) => (
        <line key={`y${k}`} x1={x0 - 4} y1={py(o, k)} x2={x0 + 4} y2={py(o, k)} stroke={RENK.murekkep} strokeWidth={1.2} />
      ))}
      {[y.eksenAdlari.x, y.eksenAdlari.y].map(
        (a) =>
          a && (
            <text key={a.hiza} x={a.x} y={a.y} textAnchor={a.hiza} className={a.soluk ? 'sahne-etiketi halka-altinda' : 'sahne-etiketi'}>
              {a.metin}
            </text>
          ),
      )}
        </g>
      )}
      {y.cokgenler.map((c) => (
        <polygon key={c.id} points={c.noktalar} fill={c.renk} fillOpacity={0.55} stroke={RENK.murekkep} strokeWidth={1.6} opacity={c.opak} />
      ))}
      {y.kesikler.map((k) => (
        <line key={k.id} x1={k.x1} y1={k.y1} x2={k.x2} y2={k.y2} stroke={k.renk} strokeWidth={1.6} strokeDasharray="6 5" opacity={k.opak} />
      ))}
      {y.yaylar.map((a) => (
        <path key={a.id} d={a.yol} fill="none" stroke={RENK.rota} strokeWidth={2} opacity={a.opak} />
      ))}
      {y.oklar.map((a) => {
        const c = okCizgisi(a.x0, a.y0, a.x1, a.y1, 13);
        return (
          <g key={a.id} opacity={a.opak}>
            <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke={a.renk} strokeWidth={3} strokeLinecap="round" />
            {c.uzunluk > 2 && <path d={okBasiYolu(a.x0, a.y0, a.x1, a.y1)} fill={a.renk} />}
          </g>
        );
      })}
      {y.noktalar.map((n) => (
        <circle key={n.id} cx={n.x} cy={n.y} r={NOKTA_R} fill={n.renk} stroke={RENK.murekkep} strokeWidth={1.5} opacity={n.opak} />
      ))}
      {y.etiketler.map((e) => (
        <text key={e.id} x={e.x} y={e.y} textAnchor={e.hiza} className={dar ? 'duzlem-etiketi buyuk' : 'duzlem-etiketi'}>
          {e.metin}
        </text>
      ))}
    </svg>
  );
}
