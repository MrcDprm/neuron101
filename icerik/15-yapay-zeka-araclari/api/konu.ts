import type { StatePatch, Step } from '@root101/cekirdek';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { sabitSayi } from '@/lib/bicim.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { cubukYamasi, MESAJ } from '@/lib/mesaj-sahnesi.ts';
import { ISTEK_SATIRLARI, kodSekmesi } from '@/lib/prompt-konusu.ts';
import type { Dil } from '@/lib/prompt.ts';
import V from '@/lib/araclar-api.json';

// API ile kendi uygulaman: iki ünitenin kayıtlarındaki gerçek token sayılarıyla aynı işin farklı fiyatlı modellerde
// ne tutacağı hesaplanır. Model çağrılmaz. Fiyatlar milyon token başına dolardır ve FIYAT_TARIHI'nde sağlayıcıların
// fiyat sayfalarından alındı; modeller farklı tokenlayıcı kullandığı için hesap yaklaşıktır. Karar kaydı 011, 11. konu.
type Toplam = { istek: number; giris: number; cikis: number };
const VERI = V as unknown as { uniteler: Record<string, Record<string, Toplam>>; gunler: string[] };
export const FIYAT_TARIHI = '2026-12-16';
// [giriş, çıkış] dolar, milyon token başına.
export const FIYATLAR: readonly { readonly ad: Readonly<Record<Dil, string>>; readonly fiyat: readonly [number, number] }[] = [
  { ad: { tr: 'gpt-oss küçük, Groq', en: 'gpt-oss small, Groq' }, fiyat: [0.17, 0.36] },
  { ad: { tr: 'gpt-oss büyük, Groq', en: 'gpt-oss large, Groq' }, fiyat: [0.33, 0.71] },
  { ad: { tr: 'Claude Haiku', en: 'Claude Haiku' }, fiyat: [0.1, 0.5] },
  { ad: { tr: 'Claude Sonnet', en: 'Claude Sonnet' }, fiyat: [2, 10] },
  { ad: { tr: 'Claude Opus', en: 'Claude Opus' }, fiyat: [4, 20] },
];
const DILLER: readonly Dil[] = ['tr', 'en'];

// İş: iki ünitede büyük modele giden bütün istekler. Görsel modelin istekleri ayrı fiyatlanır, buraya girmez.
export function isToplami(): Toplam {
  const t = { istek: 0, giris: 0, cikis: 0 };
  for (const u of Object.values(VERI.uniteler)) {
    const b = u['buyuk'];
    if (!b) continue;
    t.istek += b.istek;
    t.giris += b.giris;
    t.cikis += b.cikis;
  }
  return t;
}

export const maliyet = (t: Toplam, f: readonly [number, number]): number => (t.giris * f[0] + t.cikis * f[1]) / 1e6;

const dolar = (x: number, d: Dil) => `${sabitSayi(x, x < 1 ? 4 : 2, d)} $`;
const dilde = (d: Dil, p: StatePatch): StatePatch => Object.fromEntries(Object.entries(p).map(([k, x]) => [k, { ...(x as object), dil: d }]));
const SAG = { x: 300, w: 244 } as const;
const SOL = { x: MESAJ.sol, w: 252 } as const;

function adimlar(sahneler: readonly { id: string; sure: number; sahne: StatePatch }[]): Step[] {
  let onceki: StatePatch = {};
  return sahneler.map((s) => {
    const sil = Object.fromEntries(Object.keys(onceki).filter((id) => !(id in s.sahne)).map((id) => [id, null]));
    onceki = s.sahne;
    return { id: s.id, duration: s.sure, patch: { ...sil, ...s.sahne } };
  });
}

function uret(girdi: Readonly<Record<string, number>>) {
  const m = Math.min(FIYATLAR.length - 1, Math.max(0, Math.round(girdi['model'] ?? 0)));
  const kat = Math.min(1000, Math.max(1, Math.round(girdi['kat'] ?? 1)));
  const t = isToplami();
  const maliyetler = FIYATLAR.map((f) => maliyet(t, f.fiyat));
  const enM = Math.max(1e-9, ...maliyetler);
  const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));
  const baslik = (sol: string, sag?: string): StatePatch => ({
    ...yaziYamasi('sol', SOL.x, 22, sol, { hiza: 'start', boy: 'kucuk' }),
    ...(sag ? yaziYamasi('sag', SAG.x, 22, sag, { hiza: 'start', boy: 'kucuk' }) : {}),
  });
  const tokenlar = ikiDil((d) =>
    dilde(
      d,
      cubukYamasi(
        `is-${d}`,
        [
          { metinTr: 'Giriş tokenı', metinEn: 'Input tokens', deger: t.giris / Math.max(1, t.giris, t.cikis), yaziTr: sabitSayi(t.giris, 0, 'tr'), yaziEn: sabitSayi(t.giris, 0, 'en') },
          { metinTr: 'Çıkış tokenı', metinEn: 'Output tokens', deger: t.cikis / Math.max(1, t.giris, t.cikis), yaziTr: sabitSayi(t.cikis, 0, 'tr'), yaziEn: sabitSayi(t.cikis, 0, 'en') },
          { metinTr: 'İstek', metinEn: 'Requests', deger: 0, yaziTr: sabitSayi(t.istek, 0, 'tr'), yaziEn: sabitSayi(t.istek, 0, 'en') },
        ],
        -1,
        SOL.x,
        MESAJ.ust + 4,
        SOL.w,
        10,
      ),
    ),
  );
  const fiyatlar = ikiDil((d) =>
    dilde(
      d,
      cubukYamasi(
        `fiyat-${d}`,
        FIYATLAR.map((f) => ({ metinTr: f.ad.tr, metinEn: f.ad.en, deger: f.fiyat[1] / 20, yaziTr: `${sabitSayi(f.fiyat[0], 3, 'tr')} / ${sabitSayi(f.fiyat[1], 2, 'tr')}`, yaziEn: `${sabitSayi(f.fiyat[0], 3, 'en')} / ${sabitSayi(f.fiyat[1], 2, 'en')}` })),
        m,
        SAG.x,
        MESAJ.ust + 4,
        SAG.w,
        6,
      ),
    ),
  );
  const maliyetCubuklari = (carpan: number) =>
    ikiDil((d) =>
      dilde(
        d,
        cubukYamasi(
          `maliyet-${d}`,
          FIYATLAR.map((f, i) => ({ metinTr: f.ad.tr, metinEn: f.ad.en, deger: maliyetler[i]! / enM, yaziTr: dolar(maliyetler[i]! * carpan, 'tr'), yaziEn: dolar(maliyetler[i]! * carpan, 'en') })),
          m,
          SAG.x,
          MESAJ.ust + 4,
          SAG.w,
          6,
        ),
      ),
    );
  const sahneler = [
    { id: 'is', sure: 1200, sahne: { ...tokenlar, ...baslik('baslikIs') } },
    { id: 'fiyatlar', sure: 1300, sahne: { ...tokenlar, ...fiyatlar, ...baslik('baslikIs', 'baslikFiyat') } },
    { id: 'maliyet', sure: 1300, sahne: { ...tokenlar, ...maliyetCubuklari(1), ...baslik('baslikIs', 'baslikMaliyet') } },
    { id: 'olcek', sure: 1300, sahne: { ...tokenlar, ...maliyetCubuklari(kat), ...baslik('baslikIs', 'baslikOlcek') } },
    { id: 'sinir', sure: 1300, sahne: { ...tokenlar, ...maliyetCubuklari(kat), ...baslik('baslikSinir', 'baslikOlcek') } },
    { id: 'ozet', sure: 800, sahne: { ...tokenlar, ...maliyetCubuklari(kat), ...baslik('baslikIs', 'baslikOlcek') } },
  ];
  const hesap: Record<string, number> = {
    istek: t.istek,
    giris: t.giris,
    cikis: t.cikis,
    girisFiyat: FIYATLAR[m]!.fiyat[0],
    cikisFiyat: FIYATLAR[m]!.fiyat[1],
    maliyet: maliyetler[m]!,
    olcekli: maliyetler[m]! * kat,
    kat,
    gunSayisi: VERI.gunler.length,
    enUcuz: Math.min(...maliyetler),
    enPahali: Math.max(...maliyetler),
  };
  return { timeline: { initial: { deger: { model: m, kat }, hesap }, steps: adimlar(sahneler) } };
}

const sifirdan = kodSekmesi(
  'Python',
  [
    'import time, urllib.error',
    ...ISTEK_SATIRLARI,
    '# Hız sınırında 429 gelir; yanıt',
    '# ne kadar bekleneceğini söyler.',
    'def tekrarla(mesajlar, n=5):',
    '    for i in range(n):',
    '        try:',
    '            return sor(mesajlar)',
    '        except urllib.error.HTTPError',
    '                as h:',
    '            if h.code != 429:',
    '                raise',
    '            time.sleep(float(h.headers',
    '                .get("retry-after",',
    '                     2 ** i)))',
    '    raise RuntimeError("sınır")',
    '',
    '# Dolar, milyon token başına',
    'FIYAT = {"gpt-oss büyük":',
    '         (0.33, 0.71)}',
    '',
    'def maliyet(giris, cikis, ad):',
    '    g, c = FIYAT[ad]',
    '    return (giris * g',
    '            + cikis * c) / 1e6',
    '',
    'print(maliyet(GIRIS, CIKIS,',
    '              "gpt-oss büyük")',
    '      * {kat:t})',
  ],
  {
    is: ['print(maliyet'],
    fiyatlar: [['# Dolar', 3]],
    maliyet: [['def maliyet', 4], ['print(maliyet', 3]],
    olcek: [['print(maliyet', 3]],
    sinir: [['# Hız sınırında', 14]],
  },
);

// Anthropic'in Python kütüphanesi: anahtar ANTHROPIC_API_KEY ortam değişkeninden okunur. Kütüphane 429 gibi geçici
// hatalarda kendisi yeniden dener; kullanım bilgisi her cevapta gelir.
const kutuphane = kodSekmesi(
  'Anthropic SDK',
  [
    'import anthropic',
    '',
    'istemci = anthropic.Anthropic(',
    '    max_retries=5)',
    '',
    'c = istemci.messages.create(',
    '    model="claude-opus-5-5",',
    '    max_tokens=1024,',
    '    messages=[{"role": "user",',
    '        "content": "Merhaba"}])',
    'print(c.content[0].text)',
    '',
    'u = c.usage',
    'print(u.input_tokens,',
    '      u.output_tokens)',
  ],
  { is: [['u = c.usage', 3]], maliyet: [['u = c.usage', 3]], sinir: [['istemci = ', 2]], ozet: [['c = istemci', 5]] },
);

export default konuTanimla({
  unite: 'yapay-zeka-araclari',
  slug: 'api',
  sira: 11,
  sahne: { tur: 'mesaj' },
  onKosul: ['yapay-zeka-araclari/sohbet-asistani', 'yapay-zeka-araclari/arac-kullanimi'],
  ilgili: ['yapay-zeka-araclari/gizlilik', 'prompt/prompt-olcmek'],
  girdiler: [
    { id: 'model', min: 0, max: FIYATLAR.length - 1, adim: 1, varsayilan: 1 },
    { id: 'kat', min: 1, max: 1000, adim: 1, varsayilan: 30 },
  ],
  uret,
  kod: { sifirdan, kutuphane },
  // Defterin sonucu: her modelde işin maliyeti ve seçilen modelde kat ile çarpılmış maliyet.
  defter: {
    hesapla: (g) => {
      const t = isToplami();
      const m = FIYATLAR[Math.round(g['model'] ?? 0)]!;
      return [...FIYATLAR.map((f) => maliyet(t, f.fiyat)), maliyet(t, m.fiyat) * Math.round(g['kat'] ?? 1)];
    },
  },
});
