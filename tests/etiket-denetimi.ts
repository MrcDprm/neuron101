import { polygonsIntersect, rectPolygon, type Rect, type SceneState, type Vec2 } from '@root101/cekirdek';
import { etiketGenisligi, PENCERE, type Etiket } from '@/components/sahneler/DuzlemSahnesi.tsx';
import { donusumOf, tutamacYeri, type TutamacYeri } from '@/lib/donusum';
import { YAZILMIS } from '@/lib/katalog';
import { uydur, varsayilanGirdi, type Konu } from '@/lib/konu';
import { sahneVerisi } from '@/lib/sahne';
import { KALABALIK } from '@/lib/tutamac';

// Düzlem ve veri sahnelerinin etiket denetimi. Sahne kendi yerleşimini engellerle kurar; bu denetim ondan
// bağımsız olarak çizilen şeylerin gerçek biçimine bakar: noktalar daire, ok başları üçgen, yazılar kutu.

// Yazı kutusu tahmini, karakter başına 0,62 em, bilerek geniş. Kutunun üstü taban çizgisinden bir boy yukarıda,
// altı 0,3 boy aşağıdadır.
export function yaziDikdortgeni(metin: string, x: number, y: number, hiza: Etiket['hiza'], boy: number): Rect {
  const genislik = etiketGenisligi(metin, boy);
  return { x: hiza === 'start' ? x : hiza === 'end' ? x - genislik : x - genislik / 2, y: y - boy, width: genislik, height: boy * 1.3 };
}

export const daire = (x: number, y: number, r: number): Vec2[] =>
  Array.from({ length: 16 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 8), y + r * Math.sin((i * Math.PI) / 8)] as Vec2);

// Ok başı, okBasiYolu ile aynı ölçüde: uç ve tabanın iki köşesi.
export function okBasi(x0: number, y0: number, x1: number, y1: number, boy = 13, en = 6.5): Vec2[] {
  const u = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [dx, dy] = [(x1 - x0) / u, (y1 - y0) / u];
  const [bx, by] = [x1 - dx * boy, y1 - dy * boy];
  return [
    [x1, y1],
    [bx - dy * en, by + dx * en],
    [bx + dy * en, by - dx * en],
  ];
}

// Sahnede çizilen bir şey: sabit yazı, nokta, ok başı, gösterge, tablo.
export interface Cizim {
  readonly id: string;
  readonly parca: readonly Vec2[];
}

// Sahneye sabit yazılan bir yazı: eksen adı, çentik sayısı, gösterge değeri.
export interface Yazi {
  readonly id: string;
  readonly metin: string;
  readonly x: number;
  readonly y: number;
  readonly hiza: Etiket['hiza'];
  readonly boy: number;
}

export const yaziCizimi = (a: Yazi): Cizim => ({ id: a.id, parca: rectPolygon(yaziDikdortgeni(a.metin, a.x, a.y, a.hiza, a.boy)) });

// Sabit yazının harflerinin gerçekte kapladığı yüksekliğe yakın, daha dar kutusu: taban çizgisinden 0,8 boy yukarı,
// 0,2 boy aşağı. Sabit yazıların yerini tasarım belirler, örneğin çentik sayıları ile eksen adı ayrı satırlardadır;
// birbirlerine binip binmedikleri bu kutuyla ölçülür. Etiketler ise sabit yazılardan geniş kutuyla uzak durur.
export function sabitYaziCizimi(a: Yazi): Cizim {
  const k = yaziDikdortgeni(a.metin, a.x, a.y, a.hiza, a.boy);
  return { id: a.id, parca: rectPolygon({ ...k, y: a.y - a.boy * 0.8, height: a.boy }) };
}

const pencerede = (parca: readonly Vec2[]) =>
  parca.every(([x, y]) => x >= PENCERE.x && y >= PENCERE.y && x <= PENCERE.x + PENCERE.genislik && y <= PENCERE.y + PENCERE.yukseklik);

const uzaklik = (k: Rect, x: number, y: number) =>
  Math.hypot(Math.max(k.x - x, 0, x - k.x - k.width), Math.max(k.y - y, 0, y - k.y - k.height));

// Bir çizim ve onu çevreleyen dikdörtgen.
interface Parca {
  readonly id: string;
  readonly parca: readonly Vec2[];
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
const parcaOf = (c: Cizim): Parca => {
  const xs = c.parca.map((p) => p[0]);
  const ys = c.parca.map((p) => p[1]);
  return { ...c, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
// İki parçanın kesişmesi. Önce çevrelerindeki dikdörtgenlere bakılır: çoğu çift orada ayrılır, ayırıcı eksen
// testine yalnızca yakın çiftler kalır.
const kesisir = (a: Parca, b: Parca) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && polygonsIntersect(a.parca, b.parca);

// Yolu verilen veri konusu ve sahnesinin tanımı; bildirilen bir durumu sahnenin kendisiyle denemek için.
export function veriKonusu(yol: string) {
  const y = YAZILMIS.find((x) => x.yol === yol);
  if (!y || y.konu.sahne.tur !== 'veri') throw new Error(`${yol} bir veri sahnesi değil`);
  return { konu: y.konu, klasor: y.klasor, tanim: y.konu.sahne.veri };
}

// Bir konunun çakışma testlerinde denenen girdileri, sürükleme yolları olarak: önce varsayılan girdi, sonra her
// girdi bir uçtan ötekine, en son iki değeri birlikte taşıyan her parça bütün köşelere ve araya, satır satır yön
// değiştirerek. Yolda her girdi bir öncekinin yanındadır; sürüklerken etiketlerin önceki yerlerinde kalması bu
// sırayla denenir.
export function suruklemeYollari(konu: Konu): Record<string, number>[][] {
  const v = varsayilanGirdi(konu);
  const yollar = [[v]];
  for (const g of konu.girdiler) yollar.push(Array.from({ length: 9 }, (_, k) => ({ ...v, [g.id]: g.min + ((g.max - g.min) * k) / 8 })));
  for (const a of konu.aletler ?? []) {
    const [g0, g1] = a.girdiler.map((id) => konu.girdiler.find((g) => g.id === id));
    if (!g0 || !g1) continue;
    const yol: Record<string, number>[] = [];
    for (let i = 0; i <= 4; i++) {
      for (let s = 0; s <= 4; s++) {
        const j = i % 2 === 0 ? s : 4 - s;
        yol.push({ ...v, [g0.id]: uydur(g0, g0.min + ((g0.max - g0.min) * i) / 4), [g1.id]: uydur(g1, g1.min + ((g1.max - g1.min) * j) / 4) });
      }
    }
    yollar.push(yol);
  }
  return yollar;
}

// Bir çakışma taramasının süre sınırı, milisaniye. Tarama her çizimi iki kez yerleştirir: bir kez baştan, bir kez
// önceki etiketlerle. En ağır konularda bir test tek başına dört saniyeye yaklaşır, bütün testler birlikte koşarken
// daha uzun sürer; Vitest'in beş saniyelik varsayılanı bu yüzden yetmez.
export const TARAMA_SURESI = 30_000;

// İki yerleşimde etiketler aynı yerde mi; aynıysa ikincisini yeniden denetlemeye gerek yoktur.
export const ayniYerde = (a: readonly Etiket[], b: readonly Etiket[]) =>
  a.length === b.length && a.every((e, k) => e.id === b[k]?.id && e.x === b[k]?.x && e.y === b[k]?.y && e.hiza === b[k]?.hiza);

// Konunun tutamaçlarının bir karedeki yerleri, oynatıcının çizdiği gibi.
export function tutamaclarOf(konu: Konu, girdi: Readonly<Record<string, number>>, frame: SceneState): TutamacYeri[] {
  const donusum = donusumOf(sahneVerisi(konu.sahne));
  if (!donusum) return [];
  return (konu.aletler ?? []).flatMap((a) => {
    const t = tutamacYeri(a, donusum, girdi, frame);
    return t ? [t] : [];
  });
}

// Bir karenin etiket sorunları; boş liste etiketlerin temiz olduğu anlamına gelir. Her etiket pencerede kalır,
// başka bir etikete ya da çizilen bir şeye binmez. Noktanın ya da okun etiketi, kimliği aynı olan çapadan halka
// yarıçapı kadar uzak durur, böylece tutamaç halkasını kesmez. Hiçbir etiket sahnenin tutamaçlarına da binmez:
// halkanın içine girmez, kutuyu kesmez.
export function etiketSorunlari(
  etiketler: readonly Etiket[],
  cizimler: readonly Cizim[],
  capalar: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
  halka: number,
  tutamaclar: readonly TutamacYeri[] = [],
): string[] {
  const sorunlar: string[] = [];
  const yazilar: Parca[] = [];
  for (const e of etiketler) {
    const k = yaziDikdortgeni(e.metin, e.x, e.y, e.hiza, e.boy);
    const parca = rectPolygon(k);
    if (!pencerede(parca)) sorunlar.push(`${e.id} ${e.metin}: pencereden taşıyor`);
    const c = capalar.get(e.id);
    if (c && uzaklik(k, c.x, c.y) < halka) sorunlar.push(`${e.id} ${e.metin}: kendi tutamaç halkasını kesiyor`);
    for (const t of tutamaclar) {
      const kutu = t.genislik !== undefined && t.yukseklik !== undefined;
      const binen = kutu
        ? Math.min(k.x + k.width, t.x + t.genislik / 2) > Math.max(k.x, t.x - t.genislik / 2) &&
          Math.min(k.y + k.height, t.y + t.yukseklik / 2) > Math.max(k.y, t.y - t.yukseklik / 2)
        : uzaklik(k, t.x, t.y) < halka;
      if (binen) sorunlar.push(`${e.id} ${e.metin}: (${t.x.toFixed(0)}, ${t.y.toFixed(0)}) tutamacına biniyor`);
    }
    yazilar.push(parcaOf({ id: `etiket ${e.id} ${e.metin}`, parca }));
  }
  // Yalnızca en az biri etiket olan çiftler sayılır: çizilenlerin birbirine değmesi sahnenin kendisidir.
  const digerleri = cizimler.map(parcaOf);
  yazilar.forEach((a, i) => {
    for (const b of [...yazilar.slice(i + 1), ...digerleri]) if (kesisir(a, b)) sorunlar.push(`${a.id} ile ${b.id} üst üste`);
  });
  return sorunlar;
}

// Sabit yazı ve soluk çizilip çizilmediği; çentik sayısı hangi eksende olduğunu da taşır.
export interface SolukYazi extends Yazi {
  readonly soluk: boolean;
  readonly eksen?: 'x' | 'y';
}

// Tutamaç halkasının altında kalan sabit yazının sorunları; boş liste doğru demektir. Yalnızca açık durumlara
// bakılır: bir halkanın ortası yazının dar kutusuna yarıçapın yarısından yakınsa yazı soluk çizilir; hiçbir halka
// dar kutuya 1 pikselden derin girmiyorsa soluk çizilmez. Bir eksenin sayılarının en çok yarısı soluk çizilir;
// sayılarının yarısından çoğuna halka giren eksen hiç soluk sayı olmadan okunur kalabilir. Kutu tutamaçları ve
// kalabalık halkalar zaten soluk durduğu için altlarındaki yazı soluklaşmaz.
export function solukSorunlari(yazilar: readonly SolukYazi[], tutamaclar: readonly TutamacYeri[], halka: number): string[] {
  const halkalar = tutamaclar.length > KALABALIK ? [] : tutamaclar.filter((t) => t.genislik === undefined);
  // Yazının dar kutusuna en yakın halka ortasının uzaklığı. Halkanın çizgisi yarıçaptan 1 piksel dışarı taşar; bu
  // uzaklık yarıçaptan azsa halka kutuya 1 pikselden derin girer.
  const enYakin = (a: SolukYazi) => {
    const dar = { ...yaziDikdortgeni(a.metin, a.x, a.y, a.hiza, a.boy), y: a.y - a.boy * 0.8, height: a.boy };
    return Math.min(...halkalar.map((t) => uzaklik(dar, t.x, t.y)));
  };
  const sorunlar: string[] = [];
  const okunurEksenler = new Set<'x' | 'y'>();
  for (const eksen of ['x', 'y'] as const) {
    const sayilar = yazilar.filter((a) => a.eksen === eksen);
    const soluk = sayilar.filter((a) => a.soluk).length;
    if (soluk * 2 > sayilar.length) sorunlar.push(`${eksen} ekseninde ${sayilar.length} sayıdan ${soluk} tanesi soluk`);
    if (soluk === 0 && sayilar.filter((a) => enYakin(a) < halka).length * 2 > sayilar.length) okunurEksenler.add(eksen);
  }
  for (const a of yazilar) {
    const u = enYakin(a);
    const okunur = a.eksen !== undefined && okunurEksenler.has(a.eksen);
    if (!a.soluk && !okunur && u < halka / 2) sorunlar.push(`${a.id}: halkanın altında ama soluk değil`);
    if (a.soluk && u >= halka) sorunlar.push(`${a.id}: halka harflerine girmiyor ama soluk`);
  }
  return sorunlar;
}

// Sabit yazıların sorunları: pencerede kalırlar ve birbirine binmezler.
export function sabitSorunlari(sabitler: readonly Cizim[]): string[] {
  const sorunlar = sabitler.filter((c) => !pencerede(c.parca)).map((c) => `${c.id}: pencereden taşıyor`);
  const parcalar = sabitler.map(parcaOf);
  parcalar.forEach((a, i) => {
    for (const b of parcalar.slice(i + 1)) if (kesisir(a, b)) sorunlar.push(`${a.id} ile ${b.id} üst üste`);
  });
  return sorunlar;
}
