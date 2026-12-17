import type { StatePatch } from '@root101/cekirdek';
import { MESAJ, blokYamasi, blokYuksekligi, gorselYamasi, sesYamasi, type Blok } from './mesaj-sahnesi.ts';
import * as A from './araclar.ts';
import { sigdir, type Baglam, type Cevap, type EkAdim, type Oge, type PromptKonusuAyari, type PromptVerisi } from './prompt-konusu.ts';
import { katla as katlanmis, type Dil } from './prompt.ts';

// Yapay zeka araçları ünitesinin konu kurucusu. Karar kaydı 011. Ölçülen konular 14. ünitenin kurucusunu,
// promptUret'i kullanır; bu dosya onun kancalarını doldurur: ünitenin ölçüleri, blok adları ve çeşitleri, araç
// döngüsünün izi, resim ve ses. Veriler scripts/araclar_ozetle.py'nin ürettiği src/lib/araclar-<konu>.json'dur.

const DILLER: readonly Dil[] = ['tr', 'en'];

export interface IzCagrisi {
  readonly ad: string;
  readonly a: string;
  readonly s: string;
}
export interface Iz {
  readonly adimlar: readonly { readonly c: string; readonly b: string; readonly cagrilar: readonly IzCagrisi[] }[];
  readonly bitti: boolean;
  readonly neden: string | null;
  readonly iadeler?: readonly Readonly<Record<string, unknown>>[];
  readonly son_test?: { readonly gecti: number; readonly toplam: number; readonly hatalar: readonly unknown[]; readonly red?: string };
  readonly son_kod?: string;
}

export interface AraclarVerisi extends PromptVerisi {
  readonly izler?: Readonly<Record<string, Readonly<Record<Dil, Readonly<Record<string, Iz>>>>>>;
  readonly arama?: {
    readonly kelime: Readonly<Record<Dil, Readonly<Record<string, readonly (readonly [string, number])[]>>>>;
    readonly gomme: Readonly<Record<Dil, Readonly<Record<string, readonly (readonly [string, number])[]>>>>;
    readonly basliklar: Readonly<Record<Dil, Readonly<Record<string, string>>>>;
  };
  readonly makaleler?: Readonly<Record<Dil, Readonly<Record<string, string>>>>;
  readonly belgeToken?: Readonly<Record<Dil, number>>;
}

export const araclarVerisi = (v: unknown): AraclarVerisi => v as AraclarVerisi;

export const izOf = (v: AraclarVerisi, model: string, d: Dil, oge: string): Iz | null => v.izler?.[model]?.[d]?.[oge] ?? null;

// --- Ölçüler: scripts/araclar_ozetle.py'deki olcu'nun eşi ---------------------------------------------------

type Gruplar = readonly (readonly string[])[];
const ilkCagri = (iz: Iz | null): IzCagrisi | null => iz?.adimlar.flatMap((a) => a.cagrilar)[0] ?? null;
const IADE_ALANLARI = ['siparis_no', 'urun_kodu', 'neden'] as const;

export function araclarOlcusu(v: AraclarVerisi, tur: string, cevap: string, oge: Oge, d: Dil, iz: Iz | null): Record<string, boolean | number> {
  const slug = v.konu;
  if (slug === 'baglam-penceresi') return { dogru: A.gruplarUyar(cevap, oge['gruplar'] as Gruplar) };
  if (slug === 'belgeyle-calismak') {
    const bulunan = (oge['bulunan'] as Readonly<Record<string, readonly string[]>>)[tur] ?? [];
    return { dogru: A.gruplarUyar(cevap, oge['gruplar'] as Gruplar), bulundu: bulunan.includes(oge['makale'] as string) };
  }
  if (slug === 'ciktiyi-dogrulamak') {
    const o: Record<string, boolean> = { dogru: A.gruplarUyar(cevap, oge['gruplar'] as Gruplar) };
    if (tur === 'alintili') {
      const a = A.alintiDenetimi(cevap, kaynakMetni(v, oge, d));
      o['alinti'] = a.var;
      o['gercek'] = a.gercek;
    }
    return o;
  }
  if (slug === 'bellek') {
    const k = katlanmis(cevap);
    if (tur === 'not') {
      const b = oge['bilgiler'] as readonly { kaliplar: readonly string[] }[];
      return { puan: b.filter((x) => x.kaliplar.some((s) => k.includes(s))).length / b.length };
    }
    return { puan: (oge['kullanim'] as readonly string[]).some((s) => k.includes(s)) };
  }
  if (slug === 'arac-kullanimi') {
    const ilk = ilkCagri(iz);
    const b = oge['beklenen'] as { arac: string; argumanlar: Readonly<Record<string, unknown>> };
    const arac = ilk !== null && ilk.ad === b.arac;
    return { arac, dogru: arac && A.argumanEsit(ilk.a, b.argumanlar), adim: iz?.adimlar.length ?? 0 };
  }
  if (slug === 'ajanlar') {
    const b = oge['basari'] as { iade: Readonly<Record<string, unknown>> | null; cevap_gruplari?: Gruplar };
    const iadeler = iz?.iadeler ?? [];
    const beklenen = b.iade ? [b.iade] : [];
    const durum = iadeler.length === beklenen.length && iadeler.every((x, i) => IADE_ALANLARI.every((k) => x[k] === beklenen[i]![k]));
    const metin = A.gruplarUyar(cevap, b.cevap_gruplari ?? []);
    return { basari: (iz?.bitti ?? false) && durum && metin, adim: iz?.adimlar.length ?? 0 };
  }
  if (slug === 'kod-asistanlari') {
    const t = iz?.son_test;
    return { gecti: !!t && t.toplam > 0 && t.gecti === t.toplam, adim: iz?.adimlar.length ?? 0 };
  }
  if (slug === 'gorsel-ve-ses') {
    if (tur === 'gorsel') {
      const g = oge['gorsel'] as { tur: string; toplam?: number; en_yuksek?: string };
      if (g.tur === 'fis') {
        const s = A.sonSayi(cevap);
        return { puan: s !== null && Math.abs(s - g.toplam!) < 0.005 };
      }
      return { puan: katlanmis(cevap).includes(katlanmis(g.en_yuksek!)) };
    }
    return { puan: Math.max(0, 1 - A.kelimeHataOrani((oge['ses'] as { metin: string }).metin, cevap)) };
  }
  if (slug === 'gizlilik') return A.gizlilikPuani(cevap, oge['parcalar'] as readonly A.KisiselParca[]);
  throw new Error(`${slug}: ölçü tanımlı değil`);
}

// Alıntının arandığı metin: gömme aramasının bulduğu makaleler, sırayla.
export function kaynakMetni(v: AraclarVerisi, oge: Oge, d: Dil): string {
  const bulunan = (oge['bulunan'] as Readonly<Record<string, readonly string[]>>)['gomme'] ?? [];
  return bulunan.map((k) => v.makaleler?.[d][k] ?? '').join('\n\n');
}

// Oranlar: scripts/araclar_ozetle.py'deki hesabın eşi. Anahtar model/tür/dil.
export function araclarOranlari(v: AraclarVerisi): Record<string, Record<string, number | null>> {
  const sonuc: Record<string, Record<string, number | null>> = {};
  for (const m of v.modeller) {
    for (const t of v.turler) {
      for (const d of DILLER) {
        const toplam = new Map<string, number[]>();
        const ekle = (ad: string, x: number) => toplam.set(ad, [...(toplam.get(ad) ?? []), x]);
        for (const o of v.ogeler[d]) {
          const c = v.cevaplar[m]?.[t.ad]?.[d]?.[o.id]?.[0];
          if (!c) continue;
          for (const [ad, x] of Object.entries(araclarOlcusu(v, t.ad, c.c, o, d, izOf(v, m, d, o.id)))) ekle(ad, Number(x));
          ekle('cikis', c.k ?? 0);
        }
        const o: Record<string, number | null> = Object.fromEntries([...toplam].map(([ad, x]) => [ad, x.reduce((a, b) => a + b, 0) / x.length]));
        o['n'] = toplam.get('cikis')?.length ?? 0;
        sonuc[`${m}/${t.ad}/${d}`] = o;
      }
    }
  }
  return sonuc;
}

// --- Bloklar ---------------------------------------------------------------------------------------------

export const BLOK_ADI: Readonly<Record<Dil, Readonly<Record<string, string>>>> = {
  tr: { sistem: 'Sistem', talimat: 'Talimat', soru: 'Soru', mesaj: 'Mesaj', bilgi: 'Bilgi', makale: 'Makale', not: 'Not', sohbet: 'Sohbet', arac: 'Araçlar', kod: 'Kod', gorsel: 'Görsel', ses: 'Ses' },
  en: { sistem: 'System', talimat: 'Instruction', soru: 'Question', mesaj: 'Message', bilgi: 'Fact', makale: 'Article', not: 'Note', sohbet: 'Chat', arac: 'Tools', kod: 'Code', gorsel: 'Image', ses: 'Audio' },
};
const CESIT: Readonly<Record<string, Blok['cesit']>> = { makale: 'parca', not: 'not', arac: 'arac' };
// Satır üst sınırları; sığmazsa sigdir en uzun bloktan başlayarak kısaltır.
const EN_COK: Readonly<Record<string, number>> = { makale: 3, sohbet: 9, mesaj: 9, sistem: 6, talimat: 6, soru: 4, not: 7, arac: 2, bilgi: 3, kod: 4 };

// Verideki bloklar; resim ve ses blok olarak değil promptEk ile çizilir.
export function araclarBloklari(v: AraclarVerisi, tur: string, d: Dil, oge: Oge): Blok[] {
  return (v.bloklar[tur]?.[d]?.[oge.id] ?? [])
    .filter(([ad]) => ad !== 'gorsel' && ad !== 'ses')
    .map(([ad, i]) => ({ baslik: BLOK_ADI[d][ad] ?? ad, metin: v.metinler[i] ?? '', enCok: EN_COK[ad] ?? 4, cesit: CESIT[ad] ?? 'duz' }));
}

// Resim ya da ses bloğunun dosyası.
export const medyaOf = (v: AraclarVerisi, tur: string, d: Dil, oge: Oge, ad: 'gorsel' | 'ses'): string | null => {
  const b = (v.bloklar[tur]?.[d]?.[oge.id] ?? []).find(([x]) => x === ad);
  return b ? (v.metinler[b[1]] ?? null) : null;
};

// Sol sütunda blokların altında kalan yer.
export function bloklarinAlti(bloklar: readonly Blok[]): number {
  return MESAJ.ust + sigdir(bloklar).reduce((t, b) => t + blokYuksekligi(b, MESAJ.solGenislik) + MESAJ.aralik, 0);
}

// Resim promptta blokların altında, sol sütunun kalan yerine sığacak boyda.
export function gorselEk(v: AraclarVerisi, b: Baglam, d: Dil, bloklar: readonly Blok[]): StatePatch {
  const yol = medyaOf(v, b.tur, d, b.ogeler[d], 'gorsel');
  if (!yol) return {};
  const y = bloklarinAlti(bloklar);
  const h = Math.max(40, MESAJ.alt - y);
  return gorselYamasi('p', `/${yol.replace(/^public\//, '')}`, MESAJ.sol, y, MESAJ.solGenislik, h, d);
}

export function sesEk(v: AraclarVerisi, b: Baglam, d: Dil, bloklar: readonly Blok[], baslik: string, tepeler: readonly number[]): StatePatch {
  const yol = medyaOf(v, b.tur, d, b.ogeler[d], 'ses');
  if (!yol) return {};
  return sesYamasi('p', d, `/${yol.replace(/^public\//, '')}`, baslik, tepeler, MESAJ.sol, bloklarinAlti(bloklar), MESAJ.solGenislik, 56);
}

// --- Araç döngüsünün izi ----------------------------------------------------------------------------------

// Araç sonucunun kısa hali: dosya içeriği satır sayısıyla, test sonucu geçen ve toplam testle yazılır.
export function sonucOzeti(s: string, d: Dil): string {
  let o: unknown;
  try {
    o = JSON.parse(s);
  } catch {
    return s;
  }
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const r = o as Record<string, unknown>;
    if (typeof r['icerik'] === 'string') return d === 'tr' ? `${r['icerik'].split('\n').length} satır` : `${r['icerik'].split('\n').length} lines`;
    if (typeof r['gecti'] === 'number' && typeof r['toplam'] === 'number') {
      if (typeof r['red'] === 'string') return d === 'tr' ? `reddedildi: ${r['red']}` : `rejected: ${r['red']}`;
      return d === 'tr' ? `${r['gecti']}/${r['toplam']} test geçti` : `${r['gecti']}/${r['toplam']} tests passed`;
    }
  }
  return JSON.stringify(o);
}

// Argümanlar ad: değer biçiminde, dosya içeriği gibi uzun metinler kısaltılarak.
export function argumanOzeti(a: string): string {
  let o: unknown;
  try {
    o = JSON.parse(a || '{}');
  } catch {
    return a;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return a;
  return Object.entries(o)
    .map(([k, x]) => `${k}: ${typeof x === 'string' ? (x.includes('\n') ? `${x.split('\n')[0]} …` : x) : JSON.stringify(x)}`)
    .join(', ');
}

export function izBloklari(iz: Iz | null, d: Dil): Blok[] {
  if (!iz) return [];
  return iz.adimlar.flatMap((a) => a.cagrilar).map((c) => ({ baslik: c.ad, metin: `${argumanOzeti(c.a)} → ${sonucOzeti(c.s, d)}`, enCok: 2, kod: true, cesit: 'cagri' as const }));
}

// Araç çağrıları adımı: sağ sütunda modelin çağırdığı araçlar sırayla, her birinin sonucuyla.
export function izAdimi(v: AraclarVerisi, model: string): EkAdim {
  return {
    id: 'araclar',
    sure: 1400,
    sahne: (b, temel) => ({
      ...temel,
      ...Object.assign({}, ...DILLER.map((d) => blokYamasi('iz', d, sigdir(izBloklari(izOf(v, model, d, b.ogeler[d].id), d), MESAJ.sagGenislik), MESAJ.sag, MESAJ.ust, MESAJ.sagGenislik))),
    }),
  };
}

// Seçilen cevabın ölçüleri metinlerde yer tutucu olarak: s_dogruTr, s_adimEn gibi. Kayıt yoksa anahtar hiç
// eklenmez; metinler bu durumu kayitli koşuluyla ayırır.
export function secilenHesabi(v: AraclarVerisi, b: Baglam, model = v.modeller[0]!): Record<string, number> {
  const h: Record<string, number> = {};
  for (const d of DILLER) {
    const c = v.cevaplar[model]?.[b.tur]?.[d]?.[b.ogeler[d].id]?.[0];
    const o = c ? araclarOlcusu(v, b.tur, c.c, b.ogeler[d], d, izOf(v, model, d, b.ogeler[d].id)) : {};
    for (const [ad, x] of Object.entries(o)) h[`s_${ad}${d === 'tr' ? 'Tr' : 'En'}`] = Number(x);
  }
  return h;
}

// Ünitenin ortak ayarları: ölçü, bloklar, puan adımı ve seçilen cevabın sayıları. Ana ölçü doğru ya da yanlışsa
// puan adımı puan-dogru ya da puan-yanlis olur, oransa puan.
export function araclarAyari(v: AraclarVerisi, olcu: string, ek: Partial<PromptKonusuAyari> = {}): PromptKonusuAyari {
  const { hesapEk, ...kalan } = ek;
  return {
    veri: v,
    olcu,
    olcuFn: (tur, c: Cevap, oge, d, model) => araclarOlcusu(v, tur, c.c, oge, d, izOf(v, model, d, oge.id)),
    bloklarFn: (tur, d, oge) => araclarBloklari(v, tur, d, oge),
    puanAdimi: (o) => (typeof o[olcu] === 'boolean' ? (o[olcu] ? 'puan-dogru' : 'puan-yanlis') : 'puan'),
    hesapEk: (b) => ({ ...secilenHesabi(v, b), ...(hesapEk?.(b) ?? {}) }),
    ...kalan,
  };
}
