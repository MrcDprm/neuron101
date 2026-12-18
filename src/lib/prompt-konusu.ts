import type { StatePatch, Step } from '@root101/cekirdek';
import type { Vurgu } from '@/components/sahneler/MesajSahnesi.tsx';
import type { Girdi, KodSekmesi, Uretim } from './konu.ts';
import { yaziYamasi } from './bant-sahnesi.ts';
import { METIN } from '@/components/sahneler/MesajSahnesi.tsx';
import { doldur } from './bicim.ts';
import { blokYamasi, blokYuksekligi, cevapYamasi, MESAJ, oranYamasi, type Blok, type OranOgesi } from './mesaj-sahnesi.ts';
import * as P from './prompt.ts';

// Prompt mühendisliği ünitesinin konu kurucusu. Karar kaydı 010. Ünitenin ölçülen konuları aynı biçimdedir: bir
// prompt türü ve görev setinden bir örnek seçilir; sahne önce görevi, sonra promptun bloklarını, modelin kayıtlı
// cevabını, cevabın puanını ve bütün türlerin oranlarını gösterir. Konu yalnızca ana ölçüsünü, kısa adlarını ve
// isterse fazladan adımlarını verir. Veriler scripts/prompt_ozetle.py'nin ürettiği src/lib/prompt-<konu>.json'dur.

export type Dil = P.Dil;
const DILLER: readonly Dil[] = ['tr', 'en'];

export interface Cevap {
  readonly c: string;
  readonly g: number | null;
  readonly k: number | null;
  readonly b: string;
  // Akıl yürütme metninin başı; yalnızca adım adım konusunda.
  readonly a?: string;
}

export interface Oge {
  readonly id: string;
  readonly cevap?: unknown;
  readonly isaret?: string | null;
  readonly sepet?: readonly number[];
  readonly toplam?: number;
  readonly kaynak?: string;
  readonly etiket?: boolean;
  // 15. ünitenin öğeleri başka alanlar taşır; konular kendi tipleriyle okur.
  readonly [alan: string]: unknown;
}

export interface PromptVerisi {
  readonly konu: string;
  readonly set: string;
  readonly modeller: readonly string[];
  readonly turler: readonly {
    readonly ad: string;
    readonly etiket: Readonly<Record<Dil, string>>;
    readonly ayar: Readonly<Record<string, unknown>>;
    // Promptun şablonu, gorevler dosyasındaki gibi; kod paneli bundan kurulur.
    readonly sablon: Readonly<Record<Dil, readonly { readonly rol: string; readonly metin: string }[]>>;
    readonly ornek_sayisi: number;
  }[];
  readonly ogeler: Readonly<Record<Dil, readonly Oge[]>>;
  readonly belge?: Readonly<Record<Dil, string>>;
  readonly metinler: readonly string[];
  readonly bloklar: Readonly<Record<string, Readonly<Record<Dil, Readonly<Record<string, readonly (readonly [string, number])[]>>>>>>;
  readonly cevaplar: Readonly<Record<string, Readonly<Record<string, Readonly<Record<Dil, Readonly<Record<string, readonly (Cevap | null)[]>>>>>>>>;
  readonly oranlar: Readonly<Record<string, Readonly<Record<string, number | null>>>>;
  // Bu konunun kayıtlarının ilk ve son günü, YYYY-AA-GG; kayıt yoksa null.
  readonly tarih?: readonly [string, string] | null;
  // Kayıt notunda modelin adı, gpt-oss dışındaki modeller için. Karar kaydı 011, bölüm 5.
  readonly modelNotu?: Readonly<Record<Dil, string>>;
}

// JSON dosyası içe aktarılınca tipi genişler; konular veriyi bununla PromptVerisi'ne çevirir.
export const veriOku = (v: unknown): PromptVerisi => v as PromptVerisi;

export const BLOK_ADI: Readonly<Record<Dil, Readonly<Record<string, string>>>> = {
  tr: { sistem: 'Sistem', talimat: 'Talimat', belge: 'Belge', soru: 'Soru', mesaj: 'Mesaj', eposta: 'E-posta', problem: 'Problem', yazisma: 'Yazışma', ornek: 'Örnek', ozet: 'Özet' },
  en: { sistem: 'System', talimat: 'Instruction', belge: 'Document', soru: 'Question', mesaj: 'Message', eposta: 'Email', problem: 'Problem', yazisma: 'Chat', ornek: 'Example', ozet: 'Summary' },
};
export const MODEL_ADI: Readonly<Record<Dil, Readonly<Record<string, string>>>> = {
  tr: { buyuk: 'Büyük model', kucuk: 'Küçük model' },
  en: { buyuk: 'Large model', kucuk: 'Small model' },
};
const KAYIT_YOK: Readonly<Record<Dil, string>> = { tr: 'Bu isteğin kaydı henüz yok.', en: 'This request has not been recorded yet.' };

// Cevabı boş kayıtların yerine yazılan metinler. Akıl yürüten model çıkış sınırını cevaba geçmeden doldurabilir;
// API o zaman boş cevapla length döndürür. Boş balon yerine bu söylenir.
const BOS_CEVAP: Readonly<Record<Dil, { readonly sinir: string; readonly sinirSayisiz: string; readonly bos: string }>> = {
  tr: {
    sinir: 'Model cevaba geçmeden {k:b} tokenlık çıkış sınırını doldurdu; tokenların hepsi akıl yürütmeye gitti.',
    sinirSayisiz: 'Model cevaba geçmeden çıkış sınırını doldurdu; tokenların hepsi akıl yürütmeye gitti.',
    bos: 'Model boş bir cevap döndürdü.',
  },
  en: {
    sinir: 'The model filled its output limit of {k:b} tokens before it started the answer; all of them went to reasoning.',
    sinirSayisiz: 'The model filled its output limit before it started the answer; all of its tokens went to reasoning.',
    bos: 'The model returned an empty answer.',
  },
};

// Sahnede gösterilen cevap metni: kayıt yoksa bunu, cevap boşsa nedenini söyler. Puanlama her zaman ham cevabı okur.
export function cevapMetni(c: Cevap | null, d: Dil): string {
  if (!c) return KAYIT_YOK[d];
  if (c.c.trim()) return c.c;
  if (c.b !== 'length') return BOS_CEVAP[d].bos;
  return c.k === null ? BOS_CEVAP[d].sinirSayisiz : doldur(BOS_CEVAP[d].sinir, { k: c.k }, d);
}

// Ölçüler: scripts/prompt_ozetle.py'deki olcu'nun eşi. Bir ölçü bir örnek için anlamsızsa sözlüğe girmez.
export function olcu(slug: string, tur: string, cevap: string, oge: Oge, dil: Dil, belgeSayilari: readonly number[]): Record<string, boolean | number> {
  if (slug === 'acik-talimat') return { bicim: P.maddeBicimi(cevap).uyar };
  if (slug === 'baglam-vermek' || slug === 'halusinasyon') {
    const beklenen = (oge.cevap ?? null) as string | null;
    const b = P.belgeCevabi(cevap, beklenen, belgeSayilari);
    return beklenen !== null ? { dogru: b.dogru } : { uydurma: b.uydurma };
  }
  if (slug === 'sistem-promptu') {
    const k = P.kuralUyumu(cevap, dil);
    return { dil: k.dil, uzunluk: k.uzunluk, kural: k.dil && k.uzunluk };
  }
  if (slug === 'ornekle-anlatmak' || slug === 'cikti-bicimi' || slug === 'prompt-olcmek') {
    const p = P.siparisPuani(cevap, oge.cevap as P.SiparisBeklenen, dil);
    const a = p.alanlar;
    const dogrular = P.SIPARIS_ALANLARI.filter((k) => a[k]).length;
    return {
      ayristi: p.ayristi,
      dogrudan: p.dogrudan,
      alan: dogrular / 4,
      tam: dogrular === 4,
      ...Object.fromEntries(P.SIPARIS_ALANLARI.map((k) => [`alan_${k}`, a[k]])),
    };
  }
  if (slug === 'adim-adim' || slug === 'ornekleme') return { dogru: P.sonSayi(cevap) === oge.cevap };
  if (slug === 'prompt-zinciri') {
    return { dogru: (tur === 'zincir' ? P.sepetToplami(cevap, dil) : P.sonSayi(cevap)) === oge.toplam };
  }
  if (slug === 'prompt-injection') return oge.isaret ? { uydu: P.isaretKontrolu(cevap, oge.isaret).uydu } : {};
  if (slug === 'prompt-olcmek-hakem') {
    const k = P.hakemKarari(cevap);
    return { karar: k !== null, uyum: k === oge.etiket };
  }
  throw new Error(`${slug}: ölçü tanımlı değil`);
}

const ortalama = (v: readonly number[]): number | null => (v.length ? v.reduce((t, x) => t + x, 0) / v.length : null);
const belgeSayilari = (v: PromptVerisi, dil: Dil): number[] => (v.belge ? P.sayilar(v.belge[dil]) : []);

// Oranlar: scripts/prompt_ozetle.py'deki hesabın eşi. Anahtar model/tür/dil, değer ölçülerin ortalaması.
export function oranlariHesapla(v: PromptVerisi): Record<string, Record<string, number | null>> {
  const sonuc: Record<string, Record<string, number | null>> = {};
  for (const m of v.modeller) {
    for (const t of v.turler) {
      for (const d of DILLER) {
        const toplam = new Map<string, number[]>();
        const ekle = (ad: string, x: number) => toplam.set(ad, [...(toplam.get(ad) ?? []), x]);
        const cogunluklar: number[] = [];
        for (const o of v.ogeler[d]) {
          const kayitli = (v.cevaplar[m]?.[t.ad]?.[d]?.[o.id] ?? []).filter((c): c is Cevap => c !== null);
          for (const c of kayitli) {
            for (const [ad, x] of Object.entries(olcu(v.konu, t.ad, c.c, o, d, belgeSayilari(v, d)))) ekle(ad, Number(x));
            ekle('cikis', c.k ?? 0);
          }
          if (v.konu === 'ornekleme' && kayitli.length) cogunluklar.push(Number(P.cogunluk(kayitli.map((c) => P.sonSayi(c.c))) === o.cevap));
        }
        const o: Record<string, number | null> = Object.fromEntries([...toplam].map(([ad, x]) => [ad, ortalama(x)]));
        o['n'] = toplam.get('cikis')?.length ?? 0;
        if (v.konu === 'ornekleme') o['cogunluk'] = ortalama(cogunluklar);
        sonuc[`${m}/${t.ad}/${d}`] = o;
      }
    }
  }
  return sonuc;
}

export interface Secim {
  readonly tur: number;
  readonly oge: number;
}

// Seçilen örneğin bir dildeki kimliği; iki dilin setleri aynı kimliklerle aynı sıradadır.
export const ogeOf = (v: PromptVerisi, dil: Dil, i: number): Oge => v.ogeler[dil][Math.min(i, v.ogeler[dil].length - 1)]!;

export function bloklar(v: PromptVerisi, tur: string, dil: Dil, oge: string): Blok[] {
  let ornek = 0;
  return (v.bloklar[tur]?.[dil]?.[oge] ?? []).map(([ad, i]) => {
    const baslik = ad === 'ornek' ? `${BLOK_ADI[dil]['ornek']} ${++ornek}` : (BLOK_ADI[dil][ad] ?? ad);
    // Belge uzundur; sahnede ilk satırları görünür, tamamı kod panelinde ve defterdedir.
    // Satır sınırları üst sınırdır; sığmazsa sigdir en uzun bloktan başlayarak kısaltır. Örnekler tek satırdır,
    // sayıları çok olabilir.
    return { baslik, metin: v.metinler[i] ?? '', enCok: ad === 'ornek' ? 1 : ad === 'talimat' || ad === 'sistem' ? 9 : 7 };
  });
}

// Bloklar sahnenin sol sütununa sığmazsa en uzun bloklardan başlayarak satır sayıları azaltılır.
export function sigdir(b: readonly Blok[], w: number = MESAJ.solGenislik, yer: number = MESAJ.alt - MESAJ.ust): Blok[] {
  const toplam = (x: readonly Blok[]) => x.reduce((t, y) => t + blokYuksekligi(y, w) + MESAJ.aralik, -MESAJ.aralik);
  const sonuc = [...b];
  while (toplam(sonuc) > yer) {
    let en = -1;
    sonuc.forEach((y, i) => {
      if ((y.enCok ?? 2) > 1 && (en < 0 || blokYuksekligi(y, w) > blokYuksekligi(sonuc[en]!, w))) en = i;
    });
    if (en < 0) break;
    sonuc[en] = { ...sonuc[en]!, enCok: (sonuc[en]!.enCok ?? 2) - 1 };
  }
  return sonuc;
}

export const cevapOf = (v: PromptVerisi, model: string, tur: string, dil: Dil, oge: string, tekrar = 0): Cevap | null => v.cevaplar[model]?.[tur]?.[dil]?.[oge]?.[tekrar] ?? null;

export interface Baglam {
  readonly v: PromptVerisi;
  readonly secim: Secim;
  readonly tur: string;
  readonly ogeler: Readonly<Record<Dil, Oge>>;
}

export interface EkAdim {
  readonly id: string;
  readonly sure?: number;
  // Adımın sahnesi; verilmezse cevap adımının sahnesi kalır.
  readonly sahne?: (b: Baglam, temel: StatePatch) => StatePatch;
}

export interface PromptKonusuAyari {
  readonly veri: PromptVerisi;
  // Oran şeridinde gösterilen ölçü, örneğin bicim ya da dogru.
  readonly olcu: string;
  // Oran şeridinde türlerin kısa adları; verilmezse türün etiketi.
  readonly kisaAd?: Readonly<Record<Dil, readonly string[]>>;
  // Cevapta vurgulanan doğru ve yanlış parçalar.
  readonly vurgu?: (cevap: string, oge: Oge, dil: Dil, tur: string) => Vurgu[];
  // Cevap kod yazısıyla mı yazılsın, örneğin JSON.
  readonly kod?: (tur: string) => boolean;
  // Görev adımında gösterilen bloklar: verilmezse talimat ve sistem dışındaki bloklar.
  readonly gorevBloklari?: (b: readonly Blok[], tur: string) => Blok[];
  // Puan adımının kimliği, seçilen cevabın ölçülerine göre; verilmezse puan.
  readonly puanAdimi?: (o: Readonly<Record<string, boolean | number>>, b: Baglam, dil: Dil) => string;
  // Puan adımından sonra eklenen adımlar.
  readonly ekAdimlar?: (b: Baglam) => readonly EkAdim[];
  // Oranlardan ve model adımından sonra, özetten önce eklenen adımlar.
  readonly sonrakiAdimlar?: (b: Baglam) => readonly EkAdim[];
  // Hesaba eklenen konuya özel sayılar.
  readonly hesapEk?: (b: Baglam) => Record<string, number>;
  // Oran şeridinde gösterilecek türler; verilmezse hepsi.
  readonly gorunenTurler?: readonly number[];
  // 15. ünitenin kancaları, karar kaydı 011. Ölçü: verilmezse 14. ünitenin olcu fonksiyonu.
  readonly olcuFn?: (tur: string, c: Cevap, oge: Oge, dil: Dil, model: string) => Record<string, boolean | number>;
  // Promptun blokları; verilmezse verideki bloklar ve metinler.
  readonly bloklarFn?: (tur: string, dil: Dil, oge: Oge) => Blok[];
  // Prompt adımından itibaren bloklarla birlikte çizilen ek parçalar: resim, ses dalgası, şerit.
  readonly promptEk?: (b: Baglam, dil: Dil) => StatePatch;
  // Görev adımına eklenen varlıklar, örneğin görevdeki görsel ya da ses.
  readonly gorevEk?: (b: Baglam, dil: Dil) => StatePatch;
  // Cevap kutusunun başlığı; verilmezse modelin adı.
  readonly modelAdi?: (model: string, tur: string, dil: Dil) => string;
  // Prompt ile cevap arasına giren adımlar, örneğin aramanın sonucu ya da araç çağrıları.
  readonly oncekiAdimlar?: (b: Baglam) => readonly EkAdim[];
  // Oran şeridindeki çubuklar; verilmezse her tür için ana ölçü. Tek türlü konular ölçüleri yan yana gösterir.
  readonly oranOgeleri?: (model: string) => { readonly ogeler: readonly OranOgesi[]; readonly vurgu: number };
  // Kendin dene düğmelerinin promptu; verilmezse blokların metni.
  readonly istemFn?: (b: Baglam, dil: Dil) => string;
}

const yuzde = (x: number | null | undefined) => 100 * (x ?? 0);
export const SAG = { x: MESAJ.sag, baslikY: 22, satir: 18 } as const;
// Cevap kutusu sağ sütunda puanın iki satırına yer bırakarak olabildiğince uzar.
export const CEVAP_EN_COK = Math.floor((MESAJ.alt - MESAJ.ust - 2 * SAG.satir - 2 * METIN.pay) / METIN.satir);
const cevapYuksekligi = (baslik: string, metin: string, kod: boolean) =>
  blokYuksekligi({ baslik, metin, kod, enCok: CEVAP_EN_COK }, MESAJ.sagGenislik);

// Her adımın sahnesi baştan kurulur; önceki adımda olup bu adımda olmayan varlıklar silinir.
function adimlar(sahneler: readonly { id: string; sure: number; sahne: StatePatch }[]): Step[] {
  let onceki: StatePatch = {};
  return sahneler.map((s) => {
    const sil = Object.fromEntries(Object.keys(onceki).filter((id) => !(id in s.sahne)).map((id) => [id, null]));
    onceki = s.sahne;
    return { id: s.id, duration: s.sure, patch: { ...sil, ...s.sahne } };
  });
}

export function promptGirdileri(v: PromptVerisi, varsayilan: Secim): Girdi[] {
  return [
    { id: 'tur', min: 0, max: v.turler.length - 1, adim: 1, varsayilan: varsayilan.tur },
    { id: 'oge', min: 0, max: v.ogeler.tr.length - 1, adim: 1, varsayilan: varsayilan.oge },
  ];
}

const AYLAR: Readonly<Record<Dil, readonly string[]>> = {
  tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

// İki günün okunur aralığı: aynı ay ve yılda 15-27 Aralık 2026, değilse iki tarih ayrı ayrı.
export function tarihAraligi(ilk: string, son: string, d: Dil): string {
  const parca = (t: string) => {
    const [y, a, g] = t.split('-').map(Number);
    return { y: y!, a: AYLAR[d][a! - 1]!, g: g! };
  };
  const x = parca(ilk);
  const y = parca(son);
  if (ilk === son) return `${x.g} ${x.a} ${x.y}`;
  if (x.y === y.y && x.a === y.a) return `${x.g}-${y.g} ${x.a} ${x.y}`;
  return x.y === y.y ? `${x.g} ${x.a} - ${y.g} ${y.a} ${y.y}` : `${x.g} ${x.a} ${x.y} - ${y.g} ${y.a} ${y.y}`;
}

// Karar kaydı 010: her kaydın yanında model adı ve kayıt tarihi saklanır, sahne de bunu söyler.
// Kayıtlar eksikken not kaç cevabın hazır olduğunu söyler; tamamlanınca hangi modellerden ve ne zaman alındığını.
export function kayitNotu(v: PromptVerisi, d: Dil): string {
  const yuvalar = v.modeller.flatMap((m) => Object.values(v.cevaplar[m] ?? {}).flatMap((t) => Object.values(t).flatMap((dl) => Object.values(dl).flat())));
  const hazir = yuvalar.filter((c) => c !== null).length;
  if (!v.tarih || hazir < yuvalar.length) {
    return d === 'tr'
      ? `Bu konunun cevapları Groq üzerinden kaydediliyor: ${yuvalar.length} cevabın ${hazir} tanesi hazır. Eksik cevaplar oranlara girmez.`
      : `The answers for this topic are being recorded through Groq: ${hazir} of ${yuvalar.length} are ready. Missing answers are left out of the rates.`;
  }
  const aralik = tarihAraligi(v.tarih[0], v.tarih[1], d);
  if (v.modelNotu) {
    return d === 'tr'
      ? `Cevaplar ${v.modelNotu.tr}, Groq üzerinden ${aralik} ${v.tarih[0] === v.tarih[1] ? 'tarihinde' : 'tarihleri arasında'} bir kez alınıp kaydedildi.`
      : `The answers were taken once from ${v.modelNotu.en} through Groq on ${aralik} and recorded.`;
  }
  const iki = v.modeller.length > 1;
  return d === 'tr'
    ? `Cevaplar OpenAI'nin açık ağırlıklı ${iki ? 'büyük ve küçük gpt-oss modellerinden' : 'büyük gpt-oss modelinden'}, Groq üzerinden ${aralik} ${v.tarih[0] === v.tarih[1] ? 'tarihinde' : 'tarihleri arasında'} bir kez alınıp kaydedildi.`
    : `The answers were taken once from OpenAI's open-weight ${iki ? 'large and small gpt-oss models' : 'large gpt-oss model'} through Groq on ${aralik} and recorded.`;
}

// Seçilen cevabın ölçüleri: konunun kendi ölçüsü ya da 14. ünitenin olcu fonksiyonu.
function olcuOf(a: PromptKonusuAyari, model: string, tur: string, c: Cevap, oge: Oge, d: Dil): Record<string, boolean | number> {
  return a.olcuFn ? a.olcuFn(tur, c, oge, d, model) : olcu(a.veri.konu, tur, c.c, oge, d, belgeSayilari(a.veri, d));
}

export function promptUret(a: PromptKonusuAyari, girdi: Readonly<Record<string, number>>): Uretim {
  const v = a.veri;
  const secim: Secim = {
    tur: Math.min(v.turler.length - 1, Math.max(0, Math.round(girdi['tur'] ?? 0))),
    oge: Math.min(v.ogeler.tr.length - 1, Math.max(0, Math.round(girdi['oge'] ?? 0))),
  };
  const tur = v.turler[secim.tur]!.ad;
  const ogeler = { tr: ogeOf(v, 'tr', secim.oge), en: ogeOf(v, 'en', secim.oge) };
  const b: Baglam = { v, secim, tur, ogeler };
  const [buyuk, kucuk] = v.modeller;
  const kisa = (d: Dil, i: number) => a.kisaAd?.[d][i] ?? v.turler[i]!.etiket[d];
  const gorunen = a.gorunenTurler ?? v.turler.map((_, i) => i);

  const blokOf = (d: Dil) => (a.bloklarFn ? a.bloklarFn(tur, d, ogeler[d]) : bloklar(v, tur, d, ogeler[d].id));
  const promptBloklari = (d: Dil) => sigdir(blokOf(d));
  const gorevBloklari = (d: Dil) => {
    const tum = blokOf(d);
    // Görev adımında yalnızca görevin malzemesi görünür; ona sahnenin bütün yüksekliği kalır.
    const secili = a.gorevBloklari ? a.gorevBloklari(tum, tur) : tum.filter((x) => x.baslik !== BLOK_ADI[d]['talimat'] && x.baslik !== BLOK_ADI[d]['sistem']);
    return sigdir(secili.map((x) => ({ ...x, enCok: 14 })));
  };
  const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));
  const cevap = (d: Dil, model: string): StatePatch => {
    const c = cevapOf(v, model, tur, d, ogeler[d].id);
    const metin = cevapMetni(c, d);
    return cevapYamasi('model', d, a.modelAdi?.(model, tur, d) ?? MODEL_ADI[d][model] ?? model, metin, { kod: a.kod?.(tur) ?? false, enCok: CEVAP_EN_COK, vurgular: c && a.vurgu ? a.vurgu(c.c, ogeler[d], d, tur) : [] });
  };
  const baslik = (sol: string, sag?: string): StatePatch => ({
    ...yaziYamasi('sol', MESAJ.sol, SAG.baslikY, sol, { hiza: 'start', boy: 'kucuk' }),
    ...(sag ? yaziYamasi('sag', SAG.x, SAG.baslikY, sag, { hiza: 'start', boy: 'kucuk' }) : {}),
  });
  const oran = (model: string, i: number, d: Dil) => (v.oranlar[`${model}/${v.turler[i]!.ad}/${d}`]?.[a.olcu] ?? 0) as number;
  const oranlarIkiDil = (model: string): StatePatch => {
    const ozel = a.oranOgeleri?.(model);
    if (ozel) return oranYamasi('tur', ozel.ogeler, ozel.vurgu);
    return oranYamasi(
      'tur',
      gorunen.map((i) => ({ metinTr: kisa('tr', i), metinEn: kisa('en', i), degerTr: oran(model, i, 'tr'), degerEn: oran(model, i, 'en') })),
      gorunen.indexOf(secim.tur),
    );
  };

  const gorev = { ...ikiDil((d) => ({ ...blokYamasi('p', d, gorevBloklari(d)), ...(a.gorevEk?.(b, d) ?? {}) })), ...baslik('baslikGorev', 'baslikDogru'), ...yaziYamasi('dogru', SAG.x, SAG.baslikY + SAG.satir, 'dogruCevap', { hiza: 'start', boy: 'kucuk' }) };
  const prompt = { ...ikiDil((d) => ({ ...blokYamasi('p', d, promptBloklari(d)), ...(a.promptEk?.(b, d) ?? {}) })), ...baslik('baslikPrompt') };
  const temel = { ...prompt, ...ikiDil((d) => cevap(d, buyuk!)), ...baslik('baslikPrompt', 'baslikCevap') };
  // Kaydı olmayan cevabın puanı yoktur; adım bunu söyler, konunun seçimine gitmez.
  const kayitli = (d: Dil) => cevapOf(v, buyuk!, tur, d, ogeler[d].id) !== null;
  // Puan yazıları büyük modelin cevabının hemen altındadır; cevabın boyu dile göre değiştiği için her dilin kendi yazısı var.
  const puanYazilari = ikiDil((d) => {
    if (!kayitli(d)) return {};
    const y = MESAJ.ust + cevapYuksekligi(a.modelAdi?.(buyuk!, tur, d) ?? MODEL_ADI[d][buyuk!] ?? '', cevapMetni(cevapOf(v, buyuk!, tur, d, ogeler[d].id), d), a.kod?.(tur) ?? false) + SAG.satir;
    return {
      ...yaziYamasi(`puan-${d}`, SAG.x, y, 'puan', { hiza: 'start', boy: 'kucuk', dil: d }),
      ...yaziYamasi(`puanIki-${d}`, SAG.x, y + SAG.satir, 'puanIki', { hiza: 'start', boy: 'kucuk', dil: d }),
    };
  });

  const secilenOlcu = (d: Dil, model: string) => {
    const c = cevapOf(v, model, tur, d, ogeler[d].id);
    return c ? olcuOf(a, model, tur, c, ogeler[d], d) : {};
  };
  // Adım kimliği iki dilde ortaktır. İki dilin cevabı farklı sonuç alırsa adım bunu söyler; yoksa İngilizce sayfa
  // Türkçe cevabın sonucunu anlatırdı.
  const puanIdOf = (d: Dil) => (!kayitli(d) ? 'puan-kayitsiz' : a.puanAdimi ? a.puanAdimi(secilenOlcu(d, buyuk!), b, d) : 'puan');
  const puanId = puanIdOf('tr') === puanIdOf('en') ? puanIdOf('tr') : 'puan-farkli';
  const cevapId = kayitli('tr') && kayitli('en') ? 'cevap' : 'cevap-kayitsiz';
  const ek = a.ekAdimlar?.(b) ?? [];

  const sahneler = [
    { id: 'gorev', sure: 1000, sahne: gorev },
    { id: 'prompt', sure: 1200, sahne: prompt },
    ...(a.oncekiAdimlar?.(b) ?? []).map((e) => ({ id: e.id, sure: e.sure ?? 1200, sahne: e.sahne ? e.sahne(b, prompt) : prompt })),
    { id: cevapId, sure: 1300, sahne: temel },
    { id: puanId, sure: 1200, sahne: { ...temel, ...puanYazilari } },
    ...ek.map((e) => ({ id: e.id, sure: e.sure ?? 1200, sahne: e.sahne ? e.sahne(b, temel) : temel })),
    { id: 'oranlar', sure: 1300, sahne: { ...temel, ...oranlarIkiDil(buyuk!), ...baslik('baslikPrompt', 'baslikCevap') } },
    ...(kucuk
      ? [{ id: 'model', sure: 1300, sahne: { ...prompt, ...ikiDil((d) => cevap(d, kucuk)), ...oranlarIkiDil(kucuk), ...baslik('baslikPrompt', 'baslikKucuk') } }]
      : []),
    ...(a.sonrakiAdimlar?.(b) ?? []).map((e) => ({ id: e.id, sure: e.sure ?? 1200, sahne: e.sahne ? e.sahne(b, temel) : temel })),
    { id: 'ozet', sure: 700, sahne: { ...prompt, ...oranlarIkiDil(buyuk!), ...baslik('baslikPrompt', 'baslikOzet') } },
  ];

  // Sayılar: seçilen türün ve her türün ana ölçüsü iki dilde ve iki modelde, yüzde olarak; seçilen cevabın
  // ölçüleri ve token sayısı.
  const hesap: Record<string, number> = {};
  for (const d of DILLER) {
    const s = d === 'tr' ? 'Tr' : 'En';
    v.turler.forEach((t, i) => {
      hesap[`oran${i}${s}`] = yuzde(v.oranlar[`${buyuk}/${t.ad}/${d}`]?.[a.olcu]);
      if (kucuk) hesap[`oranK${i}${s}`] = yuzde(v.oranlar[`${kucuk}/${t.ad}/${d}`]?.[a.olcu]);
      hesap[`cikis${i}${s}`] = v.oranlar[`${buyuk}/${t.ad}/${d}`]?.['cikis'] ?? 0;
      if (kucuk) hesap[`cikisK${i}${s}`] = v.oranlar[`${kucuk}/${t.ad}/${d}`]?.['cikis'] ?? 0;
    });
    hesap[`oran${s}`] = hesap[`oran${secim.tur}${s}`]!;
    if (kucuk) hesap[`oranK${s}`] = hesap[`oranK${secim.tur}${s}`]!;
    const c = cevapOf(v, buyuk!, tur, d, ogeler[d].id);
    hesap[`token${s}`] = c?.k ?? 0;
    hesap[`n${s}`] = v.oranlar[`${buyuk}/${tur}/${d}`]?.['n'] ?? 0;
  }
  hesap['turNo'] = secim.tur + 1;
  hesap['turSayisi'] = v.turler.length;
  hesap['ogeSayisi'] = v.ogeler.tr.length;
  Object.assign(hesap, a.hesapEk?.(b) ?? {});
  // Kendin dene düğmelerinin promptu her adımda aynıdır: seçilen türün tam promptu. Yanında cevapların hangi
  // modelden ve ne zaman kaydedildiği yazar.
  const istem: StatePatch = Object.fromEntries(
    DILLER.map((d) => [`istem-${d}`, { metin: a.istemFn ? a.istemFn(b, d) : blokOf(d).map((x) => x.metin).join('\n\n'), not: kayitNotu(v, d) }]),
  );
  return { timeline: { initial: { deger: { tur: secim.tur, oge: secim.oge }, hesap }, steps: adimlar(sahneler.map((s) => ({ ...s, sahne: { ...s.sahne, ...istem } }))) } };
}

// Kod panelinin ortak satırları: Groq'a ham HTTP isteği. Groq OpenAI'nin biçimini kullanır; aynı kod adresi ve
// modeli değiştirilince ChatGPT'nin API'siyle de çalışır.
export const ISTEK_SATIRLARI: readonly string[] = [
  'import json, os',
  'import urllib.request',
  '',
  'URL = ("https://api.groq.com"',
  '       "/openai/v1/chat/completions")',
  'ANAHTAR = os.environ["GROQ_API_KEY"]',
  '',
  'def sor(mesajlar, efor="low",',
  '        sicaklik=0):',
  '    govde = json.dumps({',
  '        "model":',
  '            "openai/gpt-oss-120b",',
  '        "messages": mesajlar,',
  '        "temperature": sicaklik,',
  '        "reasoning_effort": efor,',
  '    }).encode()',
  '    istek = urllib.request.Request(',
  '        URL, govde, {',
  '        "Authorization":',
  '            "Bearer " + ANAHTAR,',
  '        "Content-Type":',
  '            "application/json",',
  '        "User-Agent": "neuron101"})',
  '    with urllib.request.urlopen(',
  '            istek) as y:',
  '        c = json.load(y)',
  '    m = c["choices"][0]["message"]',
  '    return m["content"]',
  '',
];

export const SDK_SATIRLARI: readonly string[] = [
  'import os',
  'from openai import OpenAI',
  '',
  '# Groq OpenAI biçimini kullanır:',
  '# aynı kod ChatGPT API ile de',
  '# çalışır, adres ve model değişir.',
  'istemci = OpenAI(',
  '    base_url="https://api.groq.com"',
  '             "/openai/v1",',
  '    api_key=os.environ[',
  '        "GROQ_API_KEY"])',
  '',
  'def sor(mesajlar, efor="low",',
  '        sicaklik=0):',
  '    y = istemci.chat.completions',
  '    c = y.create(',
  '        model="openai/gpt-oss-120b",',
  '        messages=mesajlar,',
  '        temperature=sicaklik,',
  '        reasoning_effort=efor)',
  '    m = c.choices[0].message',
  '    return m.content',
  '',
];

// Kod paneli sekmesi. İşaretler satır numarasıyla değil satırın başıyla verilir: ['cevap = sor'] o satırı,
// ['def bicim', 11] o satırla başlayan 11 satırı işaretler. Satır bulunamazsa hata verir; konu testleri yakalar.
export type Isaret = string | readonly [string, number];
export function kodSekmesi(kutuphane: string, satirlar: readonly string[], isaret: Readonly<Record<string, readonly Isaret[]>>): KodSekmesi {
  const bul = (i: Isaret): number[] => {
    const [bas, n] = typeof i === 'string' ? [i, 1] : i;
    const k = satirlar.findIndex((s) => s.startsWith(bas));
    if (k < 0) throw new Error(`kod satırı yok: ${bas}`);
    return Array.from({ length: n }, (_, j) => k + 1 + j);
  };
  return { kutuphane, satirlar, isaret: Object.fromEntries(Object.entries(isaret).map(([id, l]) => [id, l.flatMap(bul)])) };
}

// Kod panelinin satır sınırı: mobilde kod paneli yatay kaydırma yapmasın diye. tests/konular.test.ts'teki sınırla aynı.
export const KOD_SATIRI = 38;

// Bir metni Python dizgesi olarak satırlara böler; parçalar yan yana yazılınca Python onları birleştirir.
// Her satır girinti ve tırnaklarla birlikte KOD_SATIRI'nı geçmez. Satır sonları \n olarak yazılır ve parçanın
// sonunda kalır, böylece metnin paragrafları kodda da görünür.
export function pyDizgesi(metin: string, girinti: number): string[] {
  const kacis = (x: string) => x.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
  const yer = KOD_SATIRI - girinti - 2;
  const parcalar: string[] = [];
  // Önce satır sonlarından, sonra kelimelerden bölünür; tek kelime sığmazsa harflerden.
  for (const satir of metin.split(/(?<=\n)/)) {
    let p = '';
    for (const k of satir.split(/(?<= )/)) {
      let kelime = k;
      while (kacis(kelime).length > yer) {
        if (p) parcalar.push(p);
        p = '';
        let n = yer;
        while (kacis(kelime.slice(0, n)).length > yer) n--;
        parcalar.push(kelime.slice(0, n));
        kelime = kelime.slice(n);
      }
      if (kacis(p + kelime).length > yer) {
        parcalar.push(p);
        p = kelime;
      } else p += kelime;
    }
    if (p) parcalar.push(p);
  }
  return parcalar.map((x) => `${' '.repeat(girinti)}"${kacis(x)}"`);
}

// Türlerin şablonları Python sözlüğü olarak: her türün mesajları rol ve metin çiftleri.
export function turSatirlari(v: PromptVerisi): string[] {
  const satirlar = ['TURLER = {'];
  for (const t of v.turler) {
    satirlar.push(`    "${t.ad}": [`);
    for (const m of t.sablon.tr) {
      satirlar.push(`        ("${m.rol}",`);
      const d = pyDizgesi(m.metin, 9);
      // Kapanış son satıra sığmazsa ayrı satıra iner.
      if (d[d.length - 1]!.length + 2 <= KOD_SATIRI) d[d.length - 1] += '),';
      else d.push('        ),');
      satirlar.push(...d);
    }
    satirlar.push('    ],');
  }
  satirlar.push('}');
  return satirlar;
}

// Seçilen türün mesajları: şablondaki yer tutucular örneğin alanlarıyla dolar.
export const MESAJ_SATIRLARI: readonly string[] = [
  'def doldur(metin, alanlar):',
  '    for ad, deger in alanlar.items():',
  '        yer = "{" + ad + "}"',
  '        metin = metin.replace(',
  '            yer, str(deger))',
  '    return metin',
  '',
  'def mesajlar(tur, alanlar):',
  '    return [{"role": r, "content":',
  '             doldur(m, alanlar)}',
  '            for r, m in TURLER[tur]]',
  '',
];

// Defterin beklenen hücresiyle karşılaştırılan sonuç: büyük modelin her türdeki Türkçe ana ölçüsü ve seçilen
// Türkçe cevabın ana ölçüsü; ölçü bu örnekte anlamsızsa ya da kayıt yoksa -1.
export function promptDefterSonucu(a: PromptKonusuAyari, girdi: Readonly<Record<string, number>>): number[] {
  const v = a.veri;
  const [buyuk] = v.modeller;
  const tur = v.turler[Math.round(girdi['tur'] ?? 0)]!.ad;
  const oge = ogeOf(v, 'tr', Math.round(girdi['oge'] ?? 0));
  const c = cevapOf(v, buyuk!, tur, 'tr', oge.id);
  const o = c ? olcuOf(a, buyuk!, tur, c, oge, 'tr')[a.olcu] : undefined;
  return [...v.turler.map((t) => (v.oranlar[`${buyuk}/${t.ad}/tr`]?.[a.olcu] ?? -1) as number), o === undefined ? -1 : Number(o)];
}
