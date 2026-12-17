import type { StatePatch, Step } from '@root101/cekirdek';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYamasi, blokYuksekligi, CERCEVE_ICI, cerceveYamasi, cubukYamasi, MESAJ, type Blok } from '@/lib/mesaj-sahnesi.ts';
import { ISTEK_SATIRLARI, kodSekmesi, sigdir } from '@/lib/prompt-konusu.ts';
import type { Dil } from '@/lib/prompt.ts';
import V from '@/lib/araclar-sohbet-asistani.json';

// Sohbet asistanı neyden oluşur: model, sistem promptu, konuşma geçmişi, araçlar ve arayüz. Model durumsuzdur;
// her turda geçmişin tamamı yeniden gönderilir. Bu konu model çağırmaz: örnek sohbetlerin her turunda modele
// giden metnin token sayısı gpt-oss'un sohbet şablonu ve tokenlayıcısıyla hesaplanmıştır. Karar kaydı 011, 1. konu.
interface Sohbet {
  readonly id: string;
  readonly mesajlar: readonly (readonly [string, string])[];
  readonly tokenlar: readonly number[];
}
const VERI = V as unknown as { sistem: Record<Dil, string>; sohbetler: Record<Dil, readonly Sohbet[]> };
const DILLER: readonly Dil[] = ['tr', 'en'];
const SOL = { x: MESAJ.sol, y: 30, w: 300, h: 296 } as const;
const SAG = { x: 332, w: 212 } as const;
const PENCERE = { tr: 'Sohbet', en: 'Chat' } as const;
const IPUCU = { tr: 'Mesajını yaz', en: 'Type your message' } as const;
const ROL = { tr: { user: 'Sen', assistant: 'Asistan', system: 'Sistem' }, en: { user: 'You', assistant: 'Assistant', system: 'System' } } as const;

// Pencerenin içindeki balonlar: kullanıcı sağda, asistan solda. Sığmazsa satırlar kısalır.
function balonlar(d: Dil, s: Sohbet, n: number): StatePatch {
  const ic = CERCEVE_ICI(SOL);
  const w = ic.w - 44;
  const bloklar: Blok[] = sigdir(
    s.mesajlar.slice(0, n).map(([rol, metin]) => ({ baslik: ROL[d][rol as 'user'], metin, enCok: 3, cesit: rol === 'user' ? 'kullanici' : 'asistan' })),
    w,
    ic.h,
  );
  let y = ic.y;
  return Object.assign(
    {},
    ...bloklar.map((b, i) => {
      const x = b.cesit === 'kullanici' ? ic.x + ic.w - w : ic.x;
      const p = blokYamasi(`balon${i}`, d, [b], x, y, w);
      y += blokYuksekligi(b, w) + MESAJ.aralik;
      return p;
    }),
  );
}

// Sağ sütunda modele giden istek: sistem promptu ve o ana kadarki bütün mesajlar, birer satır.
function istek(d: Dil, s: Sohbet, n: number): StatePatch {
  const bloklar: Blok[] = [
    { baslik: ROL[d].system, metin: VERI.sistem[d], enCok: 1, cesit: 'arac' },
    ...s.mesajlar.slice(0, n).map(([rol, metin]) => ({ baslik: ROL[d][rol as 'user'], metin, enCok: 1, kod: false })),
  ];
  return blokYamasi('istek', d, sigdir(bloklar, SAG.w, MESAJ.alt - MESAJ.ust), SAG.x, MESAJ.ust, SAG.w);
}

function tokenCubuklari(d: Dil, s: Sohbet, vurgu: number): StatePatch {
  const en = Math.max(1, ...s.tokenlar);
  return cubukYamasi(
    `token-${d}`,
    s.tokenlar.map((t, i) => ({
      metinTr: `${i + 1}. tur`,
      metinEn: `Turn ${i + 1}`,
      deger: t / en,
      yaziTr: sabitSayi(t, 0, 'tr'),
      yaziEn: sabitSayi(t, 0, 'en'),
    })),
    vurgu,
    SAG.x,
    MESAJ.ust + 4,
    SAG.w,
    10,
  );
}

const dilde = (d: Dil, p: StatePatch): StatePatch => Object.fromEntries(Object.entries(p).map(([k, x]) => [k, x && { ...(x as object), dil: d }]));

// Her adımın sahnesi baştan kurulur; önceki adımda olup bu adımda olmayan varlıklar silinir.
function adimlar(sahneler: readonly { id: string; sure: number; sahne: StatePatch }[]): Step[] {
  let onceki: StatePatch = {};
  return sahneler.map((s) => {
    const sil = Object.fromEntries(Object.keys(onceki).filter((id) => !(id in s.sahne)).map((id) => [id, null]));
    onceki = s.sahne;
    return { id: s.id, duration: s.sure, patch: { ...sil, ...s.sahne } };
  });
}

function uret(girdi: Readonly<Record<string, number>>) {
  const i = Math.min(VERI.sohbetler.tr.length - 1, Math.max(0, Math.round(girdi['oge'] ?? 0)));
  const s = (d: Dil) => VERI.sohbetler[d][i]!;
  const pencere = cerceveYamasi('sohbet', SOL.x, SOL.y, SOL.w, SOL.h, PENCERE, IPUCU);
  const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));
  const sag = (etiket: string) => yaziYamasi('sag', SAG.x, 22, etiket, { hiza: 'start', boy: 'kucuk' });
  const son = (d: Dil) => s(d).mesajlar.length;
  const sahneler = [
    { id: 'parcalar', sure: 1200, sahne: { ...pencere, ...sag('baslikParcalar'), ...ikiDil((d) => istek(d, s(d), 0)) } },
    { id: 'ilk-tur', sure: 1300, sahne: { ...pencere, ...sag('baslikIstek'), ...ikiDil((d) => ({ ...balonlar(d, s(d), 2), ...istek(d, s(d), 1) })) } },
    { id: 'ikinci-tur', sure: 1300, sahne: { ...pencere, ...sag('baslikIstek'), ...ikiDil((d) => ({ ...balonlar(d, s(d), 4), ...istek(d, s(d), 3) })) } },
    { id: 'son-tur', sure: 1300, sahne: { ...pencere, ...sag('baslikIstek'), ...ikiDil((d) => ({ ...balonlar(d, s(d), son(d)), ...istek(d, s(d), son(d) - 1) })) } },
    { id: 'tokenlar', sure: 1300, sahne: { ...pencere, ...sag('baslikToken'), ...ikiDil((d) => ({ ...balonlar(d, s(d), son(d)), ...dilde(d, tokenCubuklari(d, s(d), s(d).tokenlar.length - 1)) })) } },
    { id: 'ozet', sure: 800, sahne: { ...pencere, ...sag('baslikToken'), ...ikiDil((d) => ({ ...balonlar(d, s(d), son(d)), ...dilde(d, tokenCubuklari(d, s(d), -1)) })) } },
  ];
  const hesap: Record<string, number> = { sohbetNo: i + 1, sohbetSayisi: VERI.sohbetler.tr.length };
  for (const d of DILLER) {
    const t = s(d).tokenlar;
    const e = d === 'tr' ? 'Tr' : 'En';
    hesap[`turSayisi${e}`] = t.length;
    hesap[`ilk${e}`] = t[0] ?? 0;
    hesap[`son${e}`] = t.at(-1) ?? 0;
    hesap[`toplam${e}`] = t.reduce((a, b) => a + b, 0);
    hesap[`kat${e}`] = (t.at(-1) ?? 0) / Math.max(1, t[0] ?? 1);
  }
  return { timeline: { initial: { deger: { oge: i }, hesap }, steps: adimlar(sahneler) } };
}

const sifirdan = kodSekmesi(
  'Python',
  [
    ...ISTEK_SATIRLARI,
    '# Örnek veriler defterde durur.',
    'sohbet = SOHBETLER[{oge:t}]',
    'gecmis = [{"role": "system",',
    '           "content": SISTEM}]',
    '',
    '# Model durumsuzdur: her turda',
    '# geçmişin tamamı gönderilir.',
    'for m in sohbet["kullanici"]:',
    '    gecmis.append({"role": "user",',
    '                   "content": m})',
    '    cevap = sor(gecmis)',
    '    gecmis.append({',
    '        "role": "assistant",',
    '        "content": cevap})',
    '    print(len(gecmis), "mesaj")',
  ],
  {
    parcalar: [['gecmis = [', 2]],
    'ilk-tur': [['for m in', 4]],
    'ikinci-tur': [['# Model durumsuzdur', 2], ['for m in', 7]],
    'son-tur': [['for m in', 8]],
    tokenlar: ['    print(len'],
  },
);

const kutuphane = kodSekmesi(
  'tiktoken',
  [
    'import tiktoken',
    '',
    '# gpt-oss tokenlayıcısı; sohbet',
    '# şablonu defterde kurulur.',
    'e = tiktoken.get_encoding(',
    '    "o200k_harmony")',
    'sohbet = SOHBETLER[{oge:t}]',
    'for n in sohbet["turlar"]:',
    '    metin = sablon(n)',
    '    print(len(e.encode(metin,',
    '        allowed_special="all")))',
  ],
  { tokenlar: [['e = tiktoken', 2], ['for n in', 4]], ozet: [['for n in', 4]] },
);

export default konuTanimla({
  unite: 'yapay-zeka-araclari',
  slug: 'sohbet-asistani',
  sira: 1,
  sahne: { tur: 'mesaj' },
  onKosul: ['prompt/sohbet-sablonu', 'diziler/tokenizasyon'],
  ilgili: ['yapay-zeka-araclari/baglam-penceresi', 'yapay-zeka-araclari/bellek'],
  girdiler: [{ id: 'oge', min: 0, max: VERI.sohbetler.tr.length - 1, adim: 1, varsayilan: 0 }],
  uret,
  kod: { sifirdan, kutuphane },
  // Defterin sonucu: seçilen Türkçe sohbetin her turunda modele giden token sayısı.
  defter: { hesapla: (g) => [...VERI.sohbetler.tr[Math.round(g['oge'] ?? 0)]!.tokenlar] },
});
