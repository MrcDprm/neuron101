import type { SceneState, StatePatch, Timeline, Value } from '@root101/cekirdek';
import type { VadiAdi } from './vadi.ts';
import type { YuzeyAdi } from './yuzey.ts';

// Kendin dene bölümündeki bir sayı girdisi. Sınırlar kaydırıcıyı da, doğrulamayı da belirler.
export interface Girdi {
  readonly id: string;
  readonly min: number;
  readonly max: number;
  readonly adim: number;
  readonly varsayilan: number;
  // Gizli girdi panelde tek başına görünmez; sahnede kalemle değişir, örneğin labirentin bir hücresi.
  readonly gizli?: boolean;
}

// Kod panelinin bir sekmesi. Satırlardaki {ad} yerleri girdilerle doldurulur, örneğin lr = {lr}.
// isaret: hangi adım anahtarında hangi satırların yanacağı; satır numaraları 1'den başlar.
export interface KodSekmesi {
  readonly kutuphane: string;
  readonly satirlar: readonly string[];
  readonly isaret: Readonly<Record<string, readonly number[]>>;
}


// Arazi sahnesinin fonksiyonu ve çizilecek aralığı. Sayfa bunu örnekleyip sahneye gönderir.
export interface AraziTanimi {
  readonly wMin: number;
  readonly wMax: number;
  readonly yMax: number;
  readonly f: (w: number) => number;
  // Dipteki bayrak; türev gibi en düşük noktanın konu olmadığı yerlerde kapatılır.
  readonly bayrak?: boolean;
  // Bayrağın dikildiği yer: kayıpta en alçak nokta, uygunlukta en yüksek nokta. Varsayılanı dip.
  readonly hedef?: 'dip' | 'tepe';
}

// Vektör düzleminin görünen aralığı. Birimler iki eksende eşit çizilir; yMax sahnenin oranından türetilir.
export interface DuzlemTanimi {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  // Alan diyagramı gibi eksenlerin anlam taşımadığı sahnelerde eksenler çizilmez.
  readonly eksenler?: boolean;
}

// Veri tahtasının eksenleri. İki eksenin ölçeği ayrıdır: sıcaklık ile satış gibi farklı birimler aynı grafikte
// durur. Çentikler verilen adımın katlarına konur. tablo: solda örneklerin tablosu da çizilir. dendrogram: solda,
// tablonun yerinde, hiyerarşik kümelemenin ağacı çizilir. İkisi de grafiği sağda daraltır. xLog ve yLog: eksen
// logaritmiktir, sınırlar pozitif olur, çentikler onun kuvvetlerine konur ve adım kullanılmaz; erken durdurmada
// epok ile kayıp böyle çizilir. Logaritmik eksende yalnızca nokta ve parca doğru yerde durur: cizgi, egri,
// elips, hata karesi ve zemin doğrusal eksen varsayar, böyle bir konu onları kullanmaz.
export interface VeriTanimi {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly xAdim: number;
  readonly yAdim: number;
  readonly tablo?: boolean;
  readonly dendrogram?: boolean;
  readonly xLog?: boolean;
  readonly yLog?: boolean;
}

// Labirent hücrelerinde yazan sayı: BFS'te başlangıçtan adım, uniform cost'ta g, sezgiselde h, A*'da f; DFS'te sayı yok.
export type LabirentSayisi = 'adim' | 'g' | 'h' | 'f' | null;

export type SahneTanimi =
  | { readonly tur: 'arazi'; readonly arazi: AraziTanimi }
  | { readonly tur: 'duzlem'; readonly duzlem: DuzlemTanimi }
  | { readonly tur: 'veri'; readonly veri: VeriTanimi }
  | { readonly tur: 'tezgah' }
  | { readonly tur: 'ag' }
  | { readonly tur: 'piksel' }
  | { readonly tur: 'grafik' }
  | { readonly tur: 'bant' }
  // Prompt blokları ve modelin cevabı; karar kaydı 010.
  | { readonly tur: 'mesaj' }
  | { readonly tur: 'carklar' }
  | { readonly tur: 'labirent'; readonly sayi: LabirentSayisi }
  | { readonly tur: 'agac' }
  | { readonly tur: 'harita' }
  // İki boyutlu harita; konuda kullanılabilecek hazır yüzeyler: sürü algoritmalarının tepeli yüzeyleri ya da
  // 8. ünitenin kayıp vadisi.
  | { readonly tur: 'yuzey'; readonly yuzeyler: readonly (YuzeyAdi | VadiAdi)[] };

// Hesaplanan bir konunun ürettiği her şey. Adım kimlikleri "anahtar" ya da "anahtar@n" biçimindedir;
// metin dosyasındaki adımlar anahtara göre aranır.
export interface Uretim {
  readonly timeline: Timeline;
  // Uç durum uyarısının anahtarı, örneğin öğrenme oranı çok büyükse.
  readonly uyari?: string;
}

// Bir adımın parça yamalarını birleştirir. Nesne yayılımında aynı varlık iki parçada yazılırsa ilki bütünüyle
// silinirdi; burada alanlar varlık varlık birleşir ve sonraki parça yalnızca aynı alanın üstüne yazar.
// Bir parçanın sildiği varlığı sonraki parça yazamaz: tek yama bir varlığı hem silip hem yeniden kuramaz, silme
// kaybolur ve eski alanlar sahnede kalırdı. Böyle bir adım hata verir; konu testleri her konuyu uç girdilerde üretir.
export function yamaBirlestir(...parcalar: readonly StatePatch[]): StatePatch {
  const sonuc: Record<string, Record<string, Value> | null> = {};
  for (const parca of parcalar) {
    for (const [id, degisim] of Object.entries(parca)) {
      if (degisim !== null && sonuc[id] === null) throw new Error(`${id} aynı adımda hem siliniyor hem yazılıyor`);
      sonuc[id] = degisim === null ? null : { ...(sonuc[id] ?? {}), ...degisim };
    }
  }
  return sonuc;
}

// Sahnede tutulup sürüklenen ya da tıklanıp sağ panelde değiştirilen bir parça, örneğin bir vektörün ucu.
// yer, tutamacın o karedeki yerini sahne biriminde verir; null ise parça o karede çizili değildir ve tutamaç görünmez.
// tasi, tutamacın bırakıldığı noktadan yeni girdi değerlerini hesaplar; sınırlara ve adıma uydurma sonradan yapılır.
export interface AletYeri {
  readonly x: number;
  // Arazide y verilmez: tutamaç yüzeyin üstündedir; top ise topun merkezindedir.
  readonly y?: number;
  readonly top?: boolean;
  // Verilirse tutamaç halka değil, bu boyda bir kutudur, örneğin matrisin bir hücresi.
  readonly genislik?: number;
  readonly yukseklik?: number;
}

export interface Alet {
  readonly id: string;
  // Bu parçanın değiştirdiği girdiler; seçilince sağ panelde bunlar vurgulanır.
  readonly girdiler: readonly string[];
  // Sürükleme yönü: imleç ve ok tuşları buna göre çalışır. yok: parça sürüklenmez, tıklanınca sağ paneldeki
  // değeri açılır ve yazılarak ya da ok tuşlarıyla değişir, örneğin matrisin bir hücresi.
  readonly yon: 'x' | 'y' | 'xy' | 'yok';
  readonly yer: (girdi: Readonly<Record<string, number>>, frame: SceneState) => AletYeri | null;
  readonly tasi: (nokta: { readonly x: number; readonly y: number }, girdi: Readonly<Record<string, number>>, frame: SceneState) => Record<string, number>;
}

export interface Konu {
  readonly unite: string;
  readonly slug: string;
  // Ünite içindeki sırası, 1'den başlar.
  readonly sira: number;
  readonly sahne: SahneTanimi;
  // Önce bunları bil ve ilgili konular: "unite/konu" biçiminde adresler.
  readonly onKosul: readonly string[];
  readonly ilgili: readonly string[];
  readonly girdiler: readonly Girdi[];
  // Sahnede elle değiştirilebilen parçalar. Her girdi sağ panelde de değiştirilebilir.
  readonly aletler?: readonly Alet[];
  // Kalemler: sahnede bir parçaya dokunup sürükleyerek çizmek için, örneğin labirente duvar. Seçilen kalemle
  // dokunulan parça boya ile yeni girdilere çevrilir.
  readonly kalemler?: readonly string[];
  readonly boya?: (hedef: string, kalem: string, girdi: Readonly<Record<string, number>>) => Record<string, number>;
  // Girdiler değişince konunun kendi kuralları uygulanır, örneğin hazır harita seçilince hücreler dolar.
  readonly uyarla?: (eski: Readonly<Record<string, number>>, yeni: Readonly<Record<string, number>>) => Record<string, number>;
  readonly uret: (girdi: Readonly<Record<string, number>>) => Uretim;
  readonly kod: { readonly sifirdan: KodSekmesi; readonly kutuphane: KodSekmesi };
  // Defterin beklenen hücresi her örnek girdi için bir sonuç yazdırır; test aynı girdiyle bunu çağırıp karşılaştırır.
  readonly defter: { readonly hesapla: (girdi: Readonly<Record<string, number>>) => unknown };
}

export const konuTanimla = <T extends Konu>(konu: T): T => konu;

// "egim@3" → "egim"
export const adimAnahtari = (id: string): string => id.split('@')[0] ?? id;

export const varsayilanGirdi = (konu: Konu): Record<string, number> =>
  Object.fromEntries(konu.girdiler.map((g) => [g.id, g.varsayilan]));

// Girdi sınırların dışındaysa ya da sayı değilse hangi girdinin hatalı olduğunu döndürür.
export function girdiHatasi(konu: Konu, girdi: Readonly<Record<string, number>>): string | null {
  for (const g of konu.girdiler) {
    const v = girdi[g.id];
    if (v === undefined || !Number.isFinite(v) || v < g.min || v > g.max) return g.id;
  }
  return null;
}

// Değeri girdinin sınırları içine alır ve adımına yuvarlar: sürüklenen parça hiçbir zaman sınırın dışına çıkmaz.
export function uydur(g: Girdi, v: number): number {
  if (!Number.isFinite(v)) return g.varsayilan;
  const ondalik = (String(g.adim).split('.')[1] ?? '').length;
  const yuvarlak = g.min + Math.round((v - g.min) / g.adim) * g.adim;
  return Number(Math.min(g.max, Math.max(g.min, yuvarlak)).toFixed(ondalik));
}

// Değişen girdileri sınırlara uydurarak eskilerin üstüne yazar. Bilinmeyen girdi adları yok sayılır.
export function girdiUygula(girdiler: readonly Girdi[], mevcut: Readonly<Record<string, number>>, degisen: Readonly<Record<string, number>>): Record<string, number> {
  const yeni = { ...mevcut };
  for (const [id, v] of Object.entries(degisen)) {
    const g = girdiler.find((x) => x.id === id);
    if (g) yeni[id] = uydur(g, v);
  }
  return yeni;
}

// İki sayı hesap hatası payı içinde eşit mi: tutamaç, parça girdinin gösterdiği yere vardığında görünür.
export const esitMi = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

// Bir okun ya da noktanın ucunu iki girdiye bağlayan alet. Uç, okun kuyruğuna göre girdinin gösterdiği yerdeyse
// tutamaç görünür; ok henüz oraya varmadıysa, örneğin dönüşümden önceki birim vektör, görünmez.
// Birkaç nesne verilirse o karede çizili olan ilki kullanılır, örneğin önce nokta, sonra ok.
export function okAleti(id: string, nesneler: readonly string[], gx: string, gy: string): Alet {
  const bul = (frame: SceneState) => nesneler.map((n) => frame[n]).find((e) => e !== undefined);
  const sayi = (v: unknown) => (typeof v === 'number' ? v : 0);
  return {
    id,
    girdiler: [gx, gy],
    yon: 'xy',
    yer: (g, frame) => {
      const e = bul(frame);
      if (!e || typeof e['x'] !== 'number' || typeof e['y'] !== 'number') return null;
      const [x0, y0] = [sayi(e['x0']), sayi(e['y0'])];
      if (!esitMi(e['x'] - x0, g[gx] ?? 0) || !esitMi(e['y'] - y0, g[gy] ?? 0)) return null;
      return { x: e['x'], y: e['y'] };
    },
    tasi: (p, _g, frame) => {
      const e = bul(frame);
      return { [gx]: p.x - sayi(e?.['x0']), [gy]: p.y - sayi(e?.['y0']) };
    },
  };
}
