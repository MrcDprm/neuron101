import type { Rect, SceneState, Value } from '@root101/cekirdek';
import { RENK } from '@neuron101/cizim';
import { doldur, sayi } from '@/lib/bicim.ts';
import type { TutamacYeri } from '@/lib/donusum.ts';
import type { VeriTanimi } from '@/lib/konu.ts';
import { KUME_RENK } from '@/lib/kumeleme.ts';
import { AKTIVASYON } from '@/lib/sinir.ts';
import { UI } from '@/i18n/ui.ts';
import { dugmeTusu } from './izgaraKlavyesi.ts';
import {
  ayir,
  capaUzakligi,
  dogruCapalari,
  ETIKET_BOYU,
  ETIKET_BOYU_DAR,
  GORUNUR,
  halkaAltinda,
  harfKutusu,
  noktaEngelleri,
  noktaKutusu,
  parcaCapalari,
  tutamacEngelleri,
  yaziKutusu,
  type CizgiEngeli,
  type Engel,
  type Etiket,
} from './DuzlemSahnesi.tsx';

// Veri tahtası: iki ekseni ayrı ölçekli bir saçılım grafiği. Noktalar örneklerdir; üstüne doğrular, kesik hata
// çizgileri ve hatanın karesi kadar kareler çizilir. İstenirse solda örneklerin tablosu ya da hiyerarşik
// kümelemenin dendrogramı, üstte bir kayıp göstergesi durur. Arkada ızgara yoktur; eksenlerde sayılı çentikler vardır.
export const SAHNE = { genislik: 560, yukseklik: 336 } as const;
export const TABLO = { x: 18, y: 58, sutun: [88, 88], satir: 28 } as const;
// Dendrogram paneli, tablonun yerinde. x dikey eksenin yeri; yapraklar ilk ile sag arasına eşit aralıkla dizilir,
// grafiğin tabanı hizasında. Dikey eksen birleşme yüksekliğidir; grafiğin alanıyla aynı yükseklikte. kutu, panelin
// yazılarıyla birlikte kapladığı yer: etiketler oraya girmez.
export const DENDROGRAM = { x: 50, ilk: 64, sag: 214, kutu: { x: 18, y: 14, width: 204, height: 302 } } as const;
export const METRE = { x: 330, y: 10, genislik: 150, yukseklik: 12 } as const;
// Telefonda yazılar büyüdüğü için gösterge sağa kayar ve kısalır; yazısı dikey eksenin adına binmez.
export const METRE_DAR = { x: 424, y: 10, genislik: 128, yukseklik: 12 } as const;
// Sabit yazılar: boyları site.css ile aynı, çentik sayıları veri-centik, eksen adları ve gösterge yazısı
// sahne-etiketi. centikAlti ve eksenAlti, yatay eksenin altındaki iki satırın taban çizgileri. Telefonda yazılar
// büyüdüğü için bu satırlar biraz aşağı iner; köşedeki iki çentik sayısı birbirine değmez.
export const SABIT_YAZI = {
  genis: { centik: 11, eksen: 13, centikAlti: 19, eksenAlti: 38 },
  dar: { centik: 16, eksen: 18, centikAlti: 21, eksenAlti: 40 },
} as const;

// Grafiğin alanı: tablo ya da dendrogram varsa sağda daralır. Üstte kayıp göstergesine, altta çentik sayılarına yer
// kalır.
export function alanOf(v: VeriTanimi) {
  return v.tablo || v.dendrogram ? { x: 252, y: 40, genislik: 284, yukseklik: 250 } : { x: 60, y: 40, genislik: 476, yukseklik: 250 };
}

export interface VeriOlcek {
  readonly v: VeriTanimi;
  readonly alan: ReturnType<typeof alanOf>;
}

export const olcekOf = (v: VeriTanimi): VeriOlcek => ({ v, alan: alanOf(v) });
// Değerin eksendeki payı: 0 alt sınır, 1 üst sınır. Logaritmik eksende sıfırın ve eksi değerin yeri yoktur; alt
// sınırda sayılır.
const pay = (d: number, min: number, max: number, log: boolean | undefined) =>
  log ? (Math.log10(d > 0 ? d : min) - Math.log10(min)) / (Math.log10(max) - Math.log10(min)) : (d - min) / (max - min);
const geriPay = (p: number, min: number, max: number, log: boolean | undefined) =>
  log ? 10 ** (Math.log10(min) + p * (Math.log10(max) - Math.log10(min))) : min + p * (max - min);
export const vx = (o: VeriOlcek, x: number) => o.alan.x + pay(x, o.v.xMin, o.v.xMax, o.v.xLog) * o.alan.genislik;
export const vy = (o: VeriOlcek, y: number) => o.alan.y + o.alan.yukseklik - pay(y, o.v.yMin, o.v.yMax, o.v.yLog) * o.alan.yukseklik;
// Grafiğin dışına düşen değer, örneğin çok büyük bir tahmin, alanın kenarında çizilir; sahneden taşmaz.
const kx = (o: VeriOlcek, x: number) => Math.min(o.alan.x + o.alan.genislik, Math.max(o.alan.x, vx(o, x)));
const ky = (o: VeriOlcek, y: number) => Math.min(o.alan.y + o.alan.yukseklik, Math.max(o.alan.y, vy(o, y)));
export const geriX = (o: VeriOlcek, px: number) => geriPay((px - o.alan.x) / o.alan.genislik, o.v.xMin, o.v.xMax, o.v.xLog);
export const geriY = (o: VeriOlcek, py: number) => geriPay((o.alan.y + o.alan.yukseklik - py) / o.alan.yukseklik, o.v.yMin, o.v.yMax, o.v.yLog);

const sayiOf = (v: Value | undefined, varsayilan = 0): number => (typeof v === 'number' ? v : varsayilan);
const yaziOf = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

const RENKLER: Readonly<Record<string, string>> = {
  murekkep: RENK.murekkep,
  rota: RENK.rota,
  gol: RENK.gol,
  pirinc: RENK.pirinc,
  toprak: RENK.toprak[3],
  soluk: RENK.soluk,
};
const renkOf = (v: Value | undefined, varsayilan: string) => RENKLER[yaziOf(v)] ?? varsayilan;

// y = w · x + b doğrusunun grafik alanına düşen parçası; alanı hiç kesmiyorsa null.
export function dogruParcasi(o: VeriOlcek, w: number, b: number) {
  const { xMin, xMax, yMin, yMax } = o.v;
  const noktalar: [number, number][] = [];
  const ekle = (x: number, y: number) => {
    if (x >= xMin - 1e-9 && x <= xMax + 1e-9 && y >= yMin - 1e-9 && y <= yMax + 1e-9) noktalar.push([x, y]);
  };
  ekle(xMin, w * xMin + b);
  ekle(xMax, w * xMax + b);
  if (Math.abs(w) > 1e-12) {
    ekle((yMin - b) / w, yMin);
    ekle((yMax - b) / w, yMax);
  }
  if (noktalar.length < 2) return null;
  noktalar.sort((p, q) => p[0] - q[0]);
  const [a, z] = [noktalar[0]!, noktalar[noktalar.length - 1]!];
  return { x1: vx(o, a[0]), y1: vy(o, a[1]), x2: vx(o, z[0]), y2: vy(o, z[1]) };
}

// Eğri 160 noktada örneklenir; grafik alanının dışına çıkan parçalar çizilmez, böylece çok kıvrılan bir eğri
// kenarlara yapışmaz. Sonuç, eğrinin kesintisiz parçalarının sahnedeki noktaları.
export function egriNoktalari(o: VeriOlcek, f: (x: number) => number): [number, number][][] {
  const { xMin, xMax, yMin, yMax } = o.v;
  const parcalar: [number, number][][] = [];
  let acik: [number, number][] | null = null;
  for (let k = 0; k <= 160; k++) {
    const x = xMin + ((xMax - xMin) * k) / 160;
    const y = f(x);
    if (!Number.isFinite(y) || y < yMin || y > yMax) {
      acik = null;
      continue;
    }
    if (!acik) parcalar.push((acik = []));
    acik.push([vx(o, x), vy(o, y)]);
  }
  return parcalar;
}

export const egriYolu = (parcalar: readonly (readonly [number, number])[][]): string =>
  parcalar.flatMap((p) => p.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)).join(' ');

// Bir karedeki her şeyin sahnedeki yeri. Sahne de çakışma testi de bunu kullanır. onceki, sürüklerken bir önceki
// çizimin etiketleridir; etiketler önceki yuvalarında kalmaya çalışır.
export function veriYerlesimi(
  v: VeriTanimi,
  frame: SceneState,
  etiketler: Readonly<Record<string, string>>,
  degerler: Readonly<Record<string, Value | undefined>>,
  dil: 'tr' | 'en',
  dar = false,
  tutamaclar: readonly TutamacYeri[] = [],
  onceki: readonly Etiket[] = [],
) {
  const o = olcekOf(v);
  const boy = dar ? ETIKET_BOYU_DAR : ETIKET_BOYU;
  const boyut = dar ? 'dar' : 'genis';
  const varliklar = Object.entries(frame);
  const tur = (on: string) => varliklar.filter(([id]) => id.startsWith(on));
  const metinOf = (anahtar: string) => (anahtar && etiketler[anahtar] ? doldur(etiketler[anahtar] ?? '', degerler, dil) : '');
  const etiketlerOut: Etiket[] = [];
  // Etiketlerin binmediği şeyler: tutamaçlar, sabit yazılar, gösterge, tablo ve noktalar. Hata kareleri, doğrular,
  // eğriler ve parçalar hafif engeldir; etiket yakında boş yer varsa onların üstüne gelmez.
  const engeller: Engel[] = tutamacEngelleri(tutamaclar, dar);
  const kareEngelleri: Rect[] = [];
  const cizgiEngelleri: CizgiEngeli[] = [];
  // Sabit yazı bir tutamaç halkasının altında kalırsa soluk çizilir.
  const sabitYazi = (metin: string, x: number, y: number, hiza: Etiket['hiza'], b: number) => {
    engeller.push({ kutu: yaziKutusu(metin, x, y, hiza, b) });
    return { metin, x, y, hiza, soluk: halkaAltinda(harfKutusu(metin, x, y, hiza, b), tutamaclar, dar) };
  };

  // Eksenler solda ve altta, sayılı çentiklerle. Eksen adları da sahnenin değerleriyle doldurulur, örneğin
  // z = (sıcaklık − m)² içindeki m.
  const tabanY = o.alan.y + o.alan.yukseklik;
  const sy = SABIT_YAZI[boyut];
  // Bir eksendeki sayıların yarısından çoğu halkaların altında kalıyorsa noktalar eksenin üstünde dizilidir, örneğin
  // kernel konusunda. O eksenin sayıları soluklaşmaz; sayılarının çoğu soluk bir eksen okunmaz.
  const okunurEksen = <T extends { soluk: boolean }>(sayilar: T[]): T[] =>
    sayilar.filter((s) => s.soluk).length * 2 > sayilar.length ? sayilar.map((s) => ({ ...s, soluk: false })) : sayilar;
  const xCentikleri = okunurEksen(eksenCentikleri(v.xMin, v.xMax, v.xAdim, v.xLog).map((k) => ({ k, ...sabitYazi((v.xLog ? logCentikYazisi : sayi)(k, dil), vx(o, k), tabanY + sy.centikAlti, 'middle', sy.centik) })));
  const yCentikleri = okunurEksen(eksenCentikleri(v.yMin, v.yMax, v.yAdim, v.yLog).map((k) => ({ k, ...sabitYazi((v.yLog ? logCentikYazisi : sayi)(k, dil), o.alan.x - 9, vy(o, k) + 4, 'end', sy.centik) })));
  const eksenAdlari = {
    x: etiketler['x'] ? sabitYazi(doldur(etiketler['x'], degerler, dil), o.alan.x + o.alan.genislik, tabanY + sy.eksenAlti, 'end', sy.eksen) : null,
    y: etiketler['y'] ? sabitYazi(doldur(etiketler['y'], degerler, dil), o.alan.x + 8, o.alan.y - 8, 'start', sy.eksen) : null,
  };

  const cizgiler = tur('cizgi-').flatMap(([id, e]) => {
    const p = dogruParcasi(o, sayiOf(e['w']), sayiOf(e['b']));
    if (!p) return [];
    const metin = metinOf(yaziOf(e['etiket']));
    // Etiket doğrunun sağ ucunun sol üstünde; orası doluysa doğru boyunca geriye, doğrunun üstünde ya da altında.
    if (metin) etiketlerOut.push({ id, metin, boy, x: p.x2, y: p.y2, hiza: 'end', capalar: dogruCapalari(p.x1, p.y1, p.x2, p.y2) });
    const opak = sayiOf(e['opacity'], 1);
    if (opak >= GORUNUR) cizgiEngelleri.push(p);
    return [{ id, ...p, renk: renkOf(e['renk'], RENK.rota), kesik: sayiOf(e['kesik']) === 1, opak }];
  });
  // Eğri ya polinomdur, katsayılar c0, c1, … ölçeklenmiş t = (x − merkez) / olcek değişkenine göre; ya da
  // sigmoid: 1 ise lojistik eğri, σ(w · x + b).
  const egriler = tur('egri-').map(([id, e]) => {
    let f: (x: number) => number;
    const fonk = yaziOf(e['fonk']);
    if (sayiOf(e['sigmoid']) === 1) {
      const [w, b] = [sayiOf(e['w']), sayiOf(e['b'])];
      f = (x) => 1 / (1 + Math.exp(-(w * x + b)));
    } else if (fonk && AKTIVASYON[fonk]) {
      f = AKTIVASYON[fonk];
    } else {
      const n = Math.round(sayiOf(e['n']));
      const katsayi = Array.from({ length: n }, (_, i) => sayiOf(e[`c${i}`]));
      const [merkez, olcek] = [sayiOf(e['merkez']), sayiOf(e['olcek'], 1)];
      f = (x) => katsayi.reduceRight((s, c) => s * ((x - merkez) / olcek) + c, 0);
    }
    const noktalar = egriNoktalari(o, f);
    const opak = sayiOf(e['opacity'], 1);
    // Eğri, örneklendiği noktalar arasındaki kısa doğru parçalarıyla engel olur.
    if (opak >= GORUNUR) {
      for (const p of noktalar) for (let k = 1; k < p.length; k++) cizgiEngelleri.push({ x1: p[k - 1]![0], y1: p[k - 1]![1], x2: p[k]![0], y2: p[k]![1] });
    }
    return { id, yol: egriYolu(noktalar), renk: renkOf(e['renk'], RENK.rota), opak };
  });
  // Sınıf elipsi: bir sınıfın ortalaması çevresinde, iki eksende ayrı yarıçaplı, veri biriminde.
  const elipsler = tur('elips-').map(([id, e]) => ({
    id,
    cx: kx(o, sayiOf(e['x'])),
    cy: ky(o, sayiOf(e['y'])),
    rx: (sayiOf(e['rx']) / (o.v.xMax - o.v.xMin)) * o.alan.genislik,
    ry: (sayiOf(e['ry']) / (o.v.yMax - o.v.yMin)) * o.alan.yukseklik,
    renk: renkOf(e['renk'], RENK.gol),
    opak: sayiOf(e['opacity'], 1),
  }));
  // Karar bölgeleri: grafik alanı nx × ny hücreye bölünür; s yazısının her harfi bir hücrenin sınıfıdır, soldan
  // sağa ve yukarıdan aşağıya. 0 göl mavisi, 1 rota kırmızısı, 2 pirinç, 3 toprak; küme renkleriyle aynı sıra.
  // Başka harf boş kalır.
  const zeminE = frame['zemin'];
  const zemin = zeminE
    ? (() => {
        const [nx, ny] = [Math.max(1, Math.round(sayiOf(zeminE['nx'], 1))), Math.max(1, Math.round(sayiOf(zeminE['ny'], 1)))];
        const s = yaziOf(zeminE['s']);
        const [w, h] = [o.alan.genislik / nx, o.alan.yukseklik / ny];
        const hucreler = [...s].flatMap((ch, k) => {
          const renk = KUME_RENK[Number(ch)];
          return renk ? [{ k, x: o.alan.x + (k % nx) * w, y: o.alan.y + Math.floor(k / nx) * h, w, h, renk: RENKLER[renk] ?? RENK.gol }] : [];
        });
        return { hucreler, opak: sayiOf(zeminE['opacity'], 1) };
      })()
    : null;
  const parcalar = tur('parca-').map(([id, e]) => {
    const [x1, y1, x2, y2] = [kx(o, sayiOf(e['x0'])), ky(o, sayiOf(e['y0'])), kx(o, sayiOf(e['x'])), ky(o, sayiOf(e['y']))];
    const metin = metinOf(yaziOf(e['etiket']));
    // Etiket parçanın ortasının yanında; orası doluysa parça boyunca kayar.
    if (metin) etiketlerOut.push({ id, metin, boy, x: (x1 + x2) / 2, y: (y1 + y2) / 2, hiza: 'start', capalar: parcaCapalari(x1, y1, x2, y2) });
    const opak = sayiOf(e['opacity'], 1);
    if (opak >= GORUNUR) cizgiEngelleri.push({ x1, y1, x2, y2 });
    return { id, x1, y1, x2, y2, renk: renkOf(e['renk'], RENK.murekkep), kesik: sayiOf(e['kesik'], 1) === 1, kalin: sayiOf(e['kalin']) === 1, opak };
  });
  // Hatanın karesi: kenarı hata çizgisinin boyu kadar bir kare, çizginin sağına, sağ kenara yakınsa soluna.
  const kareler = tur('kare-').map(([id, e]) => {
    const x = kx(o, sayiOf(e['x']));
    const [ya, yb] = [ky(o, sayiOf(e['y0'])), ky(o, sayiOf(e['y']))];
    const kenar = Math.abs(yb - ya);
    const sola = x + kenar > o.alan.x + o.alan.genislik;
    const kare = { id, x: sola ? x - kenar : x, y: Math.min(ya, yb), kenar, renk: renkOf(e['renk'], RENK.rota), opak: sayiOf(e['opacity'], 1) };
    if (kare.opak >= GORUNUR) kareEngelleri.push({ x: kare.x, y: kare.y, width: kenar, height: kenar });
    return kare;
  });
  const uzak = capaUzakligi(dar);
  const noktalar = tur('nokta-').map(([id, e]) => {
    const x = kx(o, sayiOf(e['x']));
    const y = ky(o, sayiOf(e['y']));
    // harf: noktanın dile bağlı olmayan adı, örneğin müşteri A; metin dosyasına bakılmadan yazılır.
    const metin = yaziOf(e['harf']) || metinOf(yaziOf(e['etiket']));
    // Etiket noktanın sağ üstünde; yer: 'alt' ise sağ altında. Orası doluysa noktanın çevresinde başka bir yerde.
    const alt = yaziOf(e['yer']) === 'alt';
    if (metin) etiketlerOut.push({ id, metin, boy, x, y, hiza: 'start', capalar: [{ x, y, r: uzak, yon: alt ? [1, 1] : [1, -1] }] });
    // merkez: küme merkezi, noktalardan ayrılsın diye büyük ve kalın kenarlı bir kare.
    const merkez = sayiOf(e['merkez']) === 1;
    const kare = merkez || yaziOf(e['sekil']) === 'kare';
    const opak = sayiOf(e['opacity'], 1);
    if (opak >= GORUNUR) engeller.push(...noktaEngelleri(x, y, noktaKutusu(x, y, (merkez ? 8.5 : kare ? 5.5 : 6) + 1.5), dar));
    return { id, x, y, renk: renkOf(e['renk'], RENK.murekkep), bos: sayiOf(e['bos']) === 1, kare, merkez, opak };
  });
  for (const [id, e] of tur('yazi-')) {
    const metin = metinOf(yaziOf(e['etiket']));
    const hiza = yaziOf(e['hiza']);
    if (metin) etiketlerOut.push({ id, metin, boy, x: kx(o, sayiOf(e['x'])), y: ky(o, sayiOf(e['y'])) + boy * 0.35, hiza: hiza === 'start' || hiza === 'end' ? hiza : 'middle' });
  }

  // Tablo: başlık satırı ve örnekler. Sütun vurgusu özellik ile etiketi ayırır; satır vurgusu tek bir örneği.
  const tabloE = frame['tablo'];
  const tablo = tabloE
    ? {
        sutun: yaziOf(tabloE['sutun']),
        opak: sayiOf(tabloE['opacity'], 1),
        satirlar: tur('satir-')
          .map(([id, e]) => ({ id, i: sayiOf(e['i']), x: sayiOf(e['x']), y: sayiOf(e['y']), bos: sayiOf(e['bos']) === 1, vurgu: sayiOf(e['vurgu']) >= 0.5, opak: sayiOf(e['opacity'], 1) }))
          .sort((a, b) => a.i - b.i),
      }
    : null;
  if (tablo && tablo.opak >= GORUNUR) {
    engeller.push({ kutu: { x: TABLO.x, y: TABLO.y - TABLO.satir, width: TABLO.sutun[0] + TABLO.sutun[1], height: TABLO.satir * (tablo.satirlar.length + 1) + 4 } });
  }

  // Dendrogram: dendrogram varlığı ekseni kurar. ust eksenin tepesindeki uzaklık, adim çentik aralığı; kesim ağacın
  // kesildiği yükseklik, eksiyse kesim çizgisi çizilmez. yaprak-* bir yaprağın harfi ve soldan sırası. dal-* bir
  // birleşme: x0 ve x1 iki çocuğun yaprak sırası cinsinden yeri, y0 ve y1 yükseklikleri, h birleşmenin yüksekliği.
  const dendrogramE = frame['dendrogram'];
  const dendrogram = dendrogramE
    ? (() => {
        const ust = Math.max(1e-9, sayiOf(dendrogramE['ust'], 1));
        const hy = (h: number) => tabanY - (Math.min(ust, Math.max(0, h)) / ust) * o.alan.yukseklik;
        const yaprakE = tur('yaprak-');
        const aralik = (DENDROGRAM.sag - DENDROGRAM.ilk) / Math.max(1, yaprakE.length - 1);
        const px = (k: number) => DENDROGRAM.ilk + k * aralik;
        const kesim = sayiOf(dendrogramE['kesim'], -1);
        return {
          opak: sayiOf(dendrogramE['opacity'], 1),
          centikler: centikler(0, ust, Math.max(ust / 20, sayiOf(dendrogramE['adim'], ust))).map((k) => ({
            k,
            cy: hy(k),
            ...sabitYazi(sayi(k, dil), DENDROGRAM.x - 9, hy(k) + 4, 'end', sy.centik),
          })),
          ad: etiketler['dendrogram'] ? sabitYazi(doldur(etiketler['dendrogram'], degerler, dil), DENDROGRAM.x + 8, o.alan.y - 8, 'start', sy.eksen) : null,
          yapraklar: yaprakE.map(([id, e]) => ({
            id,
            ...sabitYazi(yaziOf(e['harf']), px(sayiOf(e['sira'])), tabanY + sy.centikAlti, 'middle', sy.eksen),
            opak: sayiOf(e['opacity'], 1),
          })),
          dallar: tur('dal-').map(([id, e]) => {
            const [x0, x1] = [px(sayiOf(e['x0'])), px(sayiOf(e['x1']))];
            const [y0, y1, h] = [hy(sayiOf(e['y0'])), hy(sayiOf(e['y1'])), hy(sayiOf(e['h']))];
            const yol = `M${x0.toFixed(1)} ${y0.toFixed(1)}V${h.toFixed(1)}H${x1.toFixed(1)}V${y1.toFixed(1)}`;
            return { id, x0, y0, x1, y1, h, yol, renk: renkOf(e['renk'], RENK.murekkep), opak: sayiOf(e['opacity'], 1) };
          }),
          kesimY: kesim >= 0 ? hy(kesim) : null,
        };
      })()
    : null;
  if (dendrogram && dendrogram.opak >= GORUNUR) engeller.push({ kutu: DENDROGRAM.kutu });

  // Kayıp göstergesi: sağ üstte bir çubuk, solunda değeri.
  const metreE = frame['metre'];
  const m = dar ? METRE_DAR : METRE;
  const metre = metreE
    ? {
        ...m,
        oran: Math.min(1, Math.max(0, sayiOf(metreE['deger']) / Math.max(1e-9, sayiOf(metreE['ust'], 1)))),
        metin: metinOf(yaziOf(metreE['etiket'])),
        opak: sayiOf(metreE['opacity'], 1),
        soluk: false,
      }
    : null;
  if (metre && metre.opak >= GORUNUR) {
    engeller.push({ kutu: { x: m.x, y: m.y, width: m.genislik, height: m.yukseklik } });
    if (metre.metin) metre.soluk = sabitYazi(metre.metin, m.x - 8, m.y + 11, 'end', sy.eksen).soluk;
  }

  return {
    o,
    cizgiler,
    egriler,
    elipsler,
    zemin,
    parcalar,
    kareler,
    noktalar,
    tablo,
    dendrogram,
    metre,
    xCentikleri,
    yCentikleri,
    eksenAdlari,
    engeller,
    kareEngelleri,
    cizgiEngelleri,
    etiketler: ayir(etiketlerOut, engeller, { zeminler: kareEngelleri, cizgiler: cizgiEngelleri }, onceki),
  };
}

// Eksenlerin çentik değerleri: verilen adımın katları.
export function centikler(min: number, max: number, adim: number): number[] {
  const out: number[] = [];
  for (let k = Math.ceil(min / adim) * adim; k <= max + 1e-9; k += adim) out.push(Number(k.toFixed(6)));
  return out;
}

// Logaritmik eksende çentikler onun kuvvetlerine konur: 1, 10, 100 ya da 0,01, 0,1, 1. Sınırı sıfır ya da eksi olan
// logaritmik eksenin çentiği bitmez; sessizce sonsuz döngüye girmek yerine hata verilir.
export function eksenCentikleri(min: number, max: number, adim: number, log: boolean | undefined): number[] {
  if (!log) return centikler(min, max, adim);
  if (!(min > 0 && max > min)) throw new Error(`logaritmik eksenin sınırları pozitif ve artan olmalı: ${min}, ${max}`);
  const out: number[] = [];
  for (let k = Math.ceil(Math.log10(min) - 1e-9); k <= Math.log10(max) + 1e-9; k++) out.push(Number((10 ** k).toPrecision(12)));
  return out;
}

// Logaritmik eksenin çentik yazısı: onun kuvvetleri, sondaki sıfırlar olmadan; 0,10 değil 0,1.
export function logCentikYazisi(k: number, dil: 'tr' | 'en'): string {
  if (Number.isInteger(k)) return sayi(k, dil);
  return k.toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { maximumSignificantDigits: 1 });
}

interface Props {
  readonly veri: VeriTanimi;
  readonly frame: SceneState;
  readonly baslik: string;
  readonly etiketler: Readonly<Record<string, string>>;
  readonly degerler: Readonly<Record<string, Value | undefined>>;
  readonly dil: 'tr' | 'en';
  readonly dar?: boolean;
  readonly tutamaclar?: readonly TutamacYeri[];
  readonly onceki?: readonly Etiket[] | undefined;
  // Kalem varsa noktalara dokunulur: dokunulan noktanın kimliği, örneğin nokta-p2, onBoya ile gider.
  readonly kalem?: string | null;
  readonly onBoya?: ((id: string) => void) | undefined;
}

export default function VeriSahnesi({ veri, frame, baslik, etiketler, degerler, dil, dar = false, tutamaclar = [], onceki, kalem = null, onBoya }: Props) {
  const dokunur = Boolean(kalem && onBoya);
  const y = veriYerlesimi(veri, frame, etiketler, degerler, dil, dar, tutamaclar, onceki);
  const { o } = y;
  const tabanY = o.alan.y + o.alan.yukseklik;
  const ek = dar ? ' buyuk' : '';
  // Sabit yazının sınıfı; tutamaç halkasının altında kalan yazı soluk çizilir.
  const sinif = (ad: string, soluk: boolean) => `${ad}${ek}${soluk ? ' halka-altinda' : ''}`;
  return (
    <svg viewBox={`0 0 ${SAHNE.genislik} ${SAHNE.yukseklik}`} role={dokunur ? 'group' : 'img'} aria-label={baslik} className="veri-sahnesi">
      <rect width={SAHNE.genislik} height={SAHNE.yukseklik} fill={RENK.levha} />

      {y.tablo && (
        <g opacity={y.tablo.opak}>
          {(['x', 'y'] as const).map((s, j) => (
            <g key={s}>
              {y.tablo?.sutun === s && (
                <rect
                  x={TABLO.x + j * TABLO.sutun[0] + 2}
                  y={TABLO.y - TABLO.satir}
                  width={TABLO.sutun[j]! - 4}
                  height={TABLO.satir * (y.tablo.satirlar.length + 1) + 4}
                  rx={5}
                  fill="none"
                  stroke={s === 'x' ? RENK.gol : RENK.rota}
                  strokeWidth={2.5}
                />
              )}
              <text x={TABLO.x + j * TABLO.sutun[0] + TABLO.sutun[j]! / 2} y={TABLO.y - 9} textAnchor="middle" className={`veri-baslik${ek}`}>
                {etiketler[s === 'x' ? 'sutunX' : 'sutunY'] ?? ''}
              </text>
            </g>
          ))}
          <line x1={TABLO.x} y1={TABLO.y - 2} x2={TABLO.x + TABLO.sutun[0] + TABLO.sutun[1]} y2={TABLO.y - 2} stroke={RENK.murekkep} strokeWidth={1.4} />
          {y.tablo.satirlar.map((s, k) => (
            <g key={s.id} opacity={s.opak}>
              {s.vurgu && <rect x={TABLO.x} y={TABLO.y + k * TABLO.satir} width={TABLO.sutun[0] + TABLO.sutun[1]} height={TABLO.satir} fill={RENK.toprak[1]} rx={3} />}
              <text x={TABLO.x + TABLO.sutun[0] / 2} y={TABLO.y + k * TABLO.satir + 19} textAnchor="middle" className={`veri-hucre${ek}`}>
                {sayi(s.x, dil)}
              </text>
              <text x={TABLO.x + TABLO.sutun[0] + TABLO.sutun[1] / 2} y={TABLO.y + k * TABLO.satir + 19} textAnchor="middle" className={`veri-hucre${ek}`}>
                {s.bos ? '?' : sayi(s.y, dil)}
              </text>
            </g>
          ))}
        </g>
      )}

      {y.dendrogram && (
        <g opacity={y.dendrogram.opak}>
          <line x1={DENDROGRAM.x} y1={o.alan.y} x2={DENDROGRAM.x} y2={tabanY} stroke={RENK.murekkep} strokeWidth={1.4} />
          {y.dendrogram.centikler.map((c) => (
            <g key={`d${c.k}`}>
              <line x1={DENDROGRAM.x - 5} y1={c.cy} x2={DENDROGRAM.x} y2={c.cy} stroke={RENK.murekkep} strokeWidth={1.2} />
              <text x={c.x} y={c.y} textAnchor={c.hiza} className={sinif('veri-centik', c.soluk)}>
                {c.metin}
              </text>
            </g>
          ))}
          {y.dendrogram.ad && (
            <text x={y.dendrogram.ad.x} y={y.dendrogram.ad.y} textAnchor={y.dendrogram.ad.hiza} className={sinif('sahne-etiketi', y.dendrogram.ad.soluk)}>
              {y.dendrogram.ad.metin}
            </text>
          )}
          {y.dendrogram.dallar.map((d) => (
            <path key={d.id} d={d.yol} fill="none" stroke={d.renk} strokeWidth={2.2} strokeLinejoin="round" opacity={d.opak} />
          ))}
          {y.dendrogram.kesimY !== null && (
            <line x1={DENDROGRAM.x} y1={y.dendrogram.kesimY} x2={DENDROGRAM.sag + 8} y2={y.dendrogram.kesimY} stroke={RENK.murekkep} strokeWidth={1.4} strokeDasharray="6 4" />
          )}
          {y.dendrogram.yapraklar.map((a) => (
            <text key={a.id} x={a.x} y={a.y} textAnchor="middle" className={`${sinif('sahne-etiketi', a.soluk)} yaprak`} opacity={a.opak}>
              {a.metin}
            </text>
          ))}
        </g>
      )}

      {/* Eksenler: solda ve altta, sayılı çentiklerle */}
      <line x1={o.alan.x} y1={tabanY} x2={o.alan.x + o.alan.genislik} y2={tabanY} stroke={RENK.murekkep} strokeWidth={1.4} />
      <line x1={o.alan.x} y1={o.alan.y} x2={o.alan.x} y2={tabanY} stroke={RENK.murekkep} strokeWidth={1.4} />
      {y.xCentikleri.map((c) => (
        <g key={`x${c.k}`}>
          <line x1={c.x} y1={tabanY} x2={c.x} y2={tabanY + 5} stroke={RENK.murekkep} strokeWidth={1.2} />
          <text x={c.x} y={c.y} textAnchor={c.hiza} className={sinif('veri-centik', c.soluk)}>
            {c.metin}
          </text>
        </g>
      ))}
      {y.yCentikleri.map((c) => (
        <g key={`y${c.k}`}>
          <line x1={o.alan.x - 5} y1={vy(o, c.k)} x2={o.alan.x} y2={vy(o, c.k)} stroke={RENK.murekkep} strokeWidth={1.2} />
          <text x={c.x} y={c.y} textAnchor={c.hiza} className={sinif('veri-centik', c.soluk)}>
            {c.metin}
          </text>
        </g>
      ))}
      {[y.eksenAdlari.x, y.eksenAdlari.y].map(
        (a) =>
          a && (
            <text key={a.hiza} x={a.x} y={a.y} textAnchor={a.hiza} className={sinif('sahne-etiketi', a.soluk)}>
              {a.metin}
            </text>
          ),
      )}

      {y.metre && (
        <g opacity={y.metre.opak}>
          <rect x={y.metre.x} y={y.metre.y} width={y.metre.genislik} height={y.metre.yukseklik} rx={3} fill="none" stroke={RENK.murekkep} strokeWidth={1.2} />
          <rect x={y.metre.x} y={y.metre.y} width={y.metre.genislik * y.metre.oran} height={y.metre.yukseklik} rx={3} fill={RENK.rota} />
          <text x={y.metre.x - 8} y={y.metre.y + 11} textAnchor="end" className={sinif('sahne-etiketi', y.metre.soluk)}>
            {y.metre.metin}
          </text>
        </g>
      )}

      {y.zemin && (
        <g opacity={y.zemin.opak}>
          {y.zemin.hucreler.map((h) => (
            <rect key={h.k} x={h.x} y={h.y} width={h.w + 0.5} height={h.h + 0.5} fill={h.renk} fillOpacity={0.13} />
          ))}
        </g>
      )}
      {y.elipsler.map((e) => (
        <ellipse key={e.id} cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} fill="none" stroke={e.renk} strokeWidth={1.6} strokeDasharray="6 4" opacity={e.opak} />
      ))}
      {y.kareler.map((k) => (
        <rect key={k.id} x={k.x} y={k.y} width={k.kenar} height={k.kenar} fill={k.renk} fillOpacity={0.16} stroke={k.renk} strokeWidth={1.2} opacity={k.opak} />
      ))}
      {y.parcalar.map((p) => (
        <line
          key={p.id}
          x1={p.x1}
          y1={p.y1}
          x2={p.x2}
          y2={p.y2}
          stroke={p.renk}
          strokeWidth={p.kalin ? 3 : 1.8}
          strokeDasharray={p.kesik ? '5 4' : undefined}
          opacity={p.opak}
        />
      ))}
      {y.cizgiler.map((c) => (
        <line key={c.id} x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke={c.renk} strokeWidth={3} strokeLinecap="round" strokeDasharray={c.kesik ? '8 6' : undefined} opacity={c.opak} />
      ))}
      {y.egriler.map((c) => (
        <path key={c.id} d={c.yol} fill="none" stroke={c.renk} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" opacity={c.opak} />
      ))}
      {y.noktalar.map((n, i) => (
        <g
          key={n.id}
          className={dokunur ? 'veri-noktasi dokunur' : undefined}
          onClick={dokunur ? () => onBoya?.(n.id) : undefined}
          {...(dokunur ? { role: 'button', tabIndex: 0, 'aria-label': doldur(UI[dil].nokta, { n: i + 1 }, dil), onKeyDown: dugmeTusu(() => onBoya?.(n.id)) } : {})}
        >
          {/* Dokunma alanı noktadan geniş: parmakla da tutturulur. */}
          {dokunur && <circle cx={n.x} cy={n.y} r={dar ? 26 : 16} fill="transparent" />}
          {n.kare ? (
            <rect
              x={n.x - (n.merkez ? 8.5 : 5.5)}
              y={n.y - (n.merkez ? 8.5 : 5.5)}
              width={n.merkez ? 17 : 11}
              height={n.merkez ? 17 : 11}
              fill={n.bos ? RENK.levha : n.renk}
              stroke={RENK.murekkep}
              strokeWidth={n.merkez ? 2.6 : 1.5}
              opacity={n.opak}
            />
          ) : (
            <circle cx={n.x} cy={n.y} r={6} fill={n.bos ? RENK.levha : n.renk} stroke={RENK.murekkep} strokeWidth={1.5} opacity={n.opak} />
          )}
        </g>
      ))}
      {y.etiketler.map((e) => (
        <text key={e.id} x={e.x} y={e.y} textAnchor={e.hiza} className={dar ? 'duzlem-etiketi buyuk' : 'duzlem-etiketi'}>
          {e.metin}
        </text>
      ))}
    </svg>
  );
}
