import type { StatePatch, Step } from '@root101/cekirdek';
import { yaziYamasi } from '@/lib/bant-sahnesi.ts';
import { konuTanimla } from '@/lib/konu.ts';
import { blokYamasi, cevapYamasi, MESAJ, oranYamasi, type Blok } from '@/lib/mesaj-sahnesi.ts';
import { kodSekmesi } from '@/lib/prompt-konusu.ts';
import V from '@/lib/sohbet-sablonu.json';

// Sohbet şablonu: API'ye giden mesaj listesi modelin gördüğü tek bir metne, sonra tokenlara çevrilir. Ölçüm yok;
// şablon ve tokenlar scripts/sohbet_sablonu.py'de gpt-oss'un açık tokenlayıcısıyla üretilir ve betik, şablonun
// token sayısının kayıtlı isteklerde Groq'un saydığıyla aynı olduğunu denetler. Karar kaydı 010, 1. konu.

type Dil = 'tr' | 'en';
const DILLER: readonly Dil[] = ['tr', 'en'];

interface Konusma {
  readonly mesajlar: readonly (readonly [string, string])[];
  readonly sablon: string;
  readonly tokenlar: readonly (readonly [number, string])[];
}
const KONUSMALAR = V.konusmalar as unknown as readonly Readonly<Record<Dil, Konusma>>[];

const ROL: Readonly<Record<Dil, Readonly<Record<string, string>>>> = {
  tr: { system: 'Sistem', user: 'Kullanıcı', assistant: 'Asistan' },
  en: { system: 'System', user: 'User', assistant: 'Assistant' },
};

const ozelMi = (m: string) => m.startsWith('<|') && m.endsWith('|>');
const SABLON_METNI = new Set(['#', ' Instructions', '\n\n']);

// Tokenların üç parçası: sağlayıcının sistem mesajı, şablonun işaretleri ve rol adları, mesajların metni.
// developer mesajının başındaki # Instructions satırı da şablonun eklediği bir metindir.
export function parcalar(tokenlar: readonly (readonly [number, string])[]): { sistem: number; isaret: number; metin: number } {
  const s = { sistem: 0, isaret: 0, metin: 0 };
  let sistemde = true;
  let onceki = '';
  let rol = '';
  for (const [, m] of tokenlar) {
    if (sistemde) {
      s.sistem += 1;
      if (m === '<|end|>') sistemde = false;
    } else if (ozelMi(m) || onceki === '<|start|>' || onceki === '<|channel|>') {
      s.isaret += 1;
      if (onceki === '<|start|>') rol = m;
    } else if (rol === 'developer' && SABLON_METNI.has(m)) {
      s.isaret += 1;
    } else {
      s.metin += 1;
    }
    onceki = m;
  }
  return s;
}

// Son kullanıcı mesajının tokenları: dil karşılaştırmasında gösterilir.
function sonMesajTokenlari(k: Konusma): string[] {
  const t = k.tokenlar.map(([, m]) => m);
  const bas = t.lastIndexOf('user') + 2;
  return t.slice(bas, t.indexOf('<|end|>', bas));
}

const TAM = { x: MESAJ.sol, w: 560 - 2 * MESAJ.sol } as const;
const SAG_Y = 22;

function adimlar(sahneler: readonly { id: string; sure: number; sahne: StatePatch }[]): Step[] {
  let onceki: StatePatch = {};
  return sahneler.map((s) => {
    const sil = Object.fromEntries(Object.keys(onceki).filter((id) => !(id in s.sahne)).map((id) => [id, null]));
    onceki = s.sahne;
    return { id: s.id, duration: s.sure, patch: { ...sil, ...s.sahne } };
  });
}

const ikiDil = (f: (d: Dil) => StatePatch): StatePatch => Object.assign({}, ...DILLER.map(f));

// Model cevaba başlayınca şablonu böyle sürdürür: önce analysis kanalında akıl yürütür, sonra final kanalında
// cevabı yazar ve <|return|> ile durur. Bu metin elle yazılmış bir örnektir, sahnede örnek diye işaretlidir.
// Örnek, seçilen konuşmanın son sorusuna göre: ilk ikisinde pazar günü, üçüncüsünde iade ücreti. Modele bu
// bilgiler verilmediği için örnek cevap bilmediğini söyler.
const PAZAR: Readonly<Record<Dil, string>> = {
  tr: '<|channel|>analysis<|message|>Kullanıcı pazar günü açık olup olmadığımızı soruyor. Çalışma saatleri bana verilmedi.<|end|><|start|>assistant<|channel|>final<|message|>Çalışma saatlerimizi bilmiyorum, mağazayı arayarak öğrenebilirsiniz.<|return|>',
  en: '<|channel|>analysis<|message|>The user asks whether we are open on Sunday. I was not given the opening hours.<|end|><|start|>assistant<|channel|>final<|message|>I do not know our opening hours; you can call the shop to find out.<|return|>',
};
const IADE: Readonly<Record<Dil, string>> = {
  tr: '<|channel|>analysis<|message|>Kullanıcı iade kargo ücretini soruyor. Bu bilgi bana verilmedi.<|end|><|start|>assistant<|channel|>final<|message|>İade kargo ücretini bilmiyorum, mağazaya sorabilirsiniz.<|return|>',
  en: '<|channel|>analysis<|message|>The user asks about the return shipping fee. I was not given this information.<|end|><|start|>assistant<|channel|>final<|message|>I do not know the return shipping fee; please ask the shop.<|return|>',
};
const DEVAM = [PAZAR, PAZAR, IADE] as const;
const ORNEK_BASLIK: Readonly<Record<Dil, string>> = { tr: 'Örnek devam', en: 'Example continuation' };
const SABLON_BASLIK: Readonly<Record<Dil, string>> = { tr: 'Şablon', en: 'Template' };
const TOKEN_BASLIK: Readonly<Record<Dil, string>> = { tr: 'Tokenlar', en: 'Tokens' };
const DIL_BASLIK: Readonly<Record<Dil, string>> = { tr: 'Türkçe', en: 'English' };

const isaretler = (s: string) => [...new Set(s.match(/<\|\w+\|>/g) ?? [])].map((m) => ({ metin: m, tur: 'dogru' as const }));
const SISTEM_SATIRLARI = ['Knowledge cutoff', 'Current date', 'Reasoning: low'].map((metin) => ({ metin, tur: 'dogru' as const }));

export function uret(girdi: Readonly<Record<string, number>>) {
  const i = Math.min(KONUSMALAR.length - 1, Math.max(0, Math.round(girdi['konusma'] ?? 2)));
  const k = KONUSMALAR[i]!;

  const bloklar = (d: Dil): Blok[] => k[d].mesajlar.map(([rol, metin]) => ({ baslik: ROL[d][rol] ?? rol, metin, enCok: 3 }));
  const api = (d: Dil) => JSON.stringify(k[d].mesajlar.map(([role, content]) => ({ role, content })), null, 1);
  const kutu = (baslik: Readonly<Record<Dil, string>>, metin: (d: Dil) => string, vurgular: (d: Dil) => { metin: string; tur: 'dogru' }[] = () => [], enCok = 13): StatePatch =>
    ikiDil((d) => cevapYamasi('sablon', d, baslik[d], metin(d), { x: TAM.x, w: TAM.w, enCok, kod: true, vurgular: vurgular(d) }));
  const baslik = (sol: string, sag?: string): StatePatch => ({
    ...yaziYamasi('sol', MESAJ.sol, SAG_Y, sol, { hiza: 'start', boy: 'kucuk' }),
    ...(sag ? yaziYamasi('sag', MESAJ.sag, SAG_Y, sag, { hiza: 'start', boy: 'kucuk' }) : {}),
  });
  const p = { tr: parcalar(k.tr.tokenlar), en: parcalar(k.en.tokenlar) };
  const oranlar = (): StatePatch => {
    const pay = (d: Dil, ad: 'sistem' | 'isaret' | 'metin') => p[d][ad] / k[d].tokenlar.length;
    return oranYamasi(
      'parca',
      [
        { metinTr: 'Sağlayıcının sistemi', metinEn: "Provider's system", degerTr: pay('tr', 'sistem'), degerEn: pay('en', 'sistem') },
        { metinTr: 'Şablon işaretleri', metinEn: 'Template markers', degerTr: pay('tr', 'isaret'), degerEn: pay('en', 'isaret') },
        { metinTr: 'Mesajların metni', metinEn: 'Message text', degerTr: pay('tr', 'metin'), degerEn: pay('en', 'metin') },
      ],
      2,
    );
  };
  const tokenMetni = (d: Dil) => k[d].tokenlar.map(([, m]) => m.replace(/\n/g, '↵')).join('·');
  const sahneler = [
    { id: 'mesajlar', sure: 1100, sahne: { ...ikiDil((d) => blokYamasi('m', d, bloklar(d))), ...ikiDil((d) => cevapYamasi('api', d, 'API', api(d), { enCok: 13, kod: true })), ...baslik('baslikMesajlar', 'baslikApi') } },
    { id: 'sablon', sure: 1200, sahne: { ...kutu(SABLON_BASLIK, (d) => k[d].sablon), ...baslik('baslikSablon') } },
    { id: 'sistem', sure: 1200, sahne: { ...kutu(SABLON_BASLIK, (d) => k[d].sablon, () => SISTEM_SATIRLARI), ...baslik('baslikSablon') } },
    { id: 'isaretler', sure: 1200, sahne: { ...kutu(SABLON_BASLIK, (d) => k[d].sablon, (d) => isaretler(k[d].sablon)), ...baslik('baslikSablon') } },
    { id: 'tokenlar', sure: 1200, sahne: { ...kutu(TOKEN_BASLIK, tokenMetni), ...baslik('baslikToken') } },
    { id: 'parcalar', sure: 1200, sahne: { ...kutu(TOKEN_BASLIK, tokenMetni, () => [], 9), ...oranlar(), ...baslik('baslikToken') } },
    {
      id: 'dil',
      sure: 1200,
      sahne: {
        ...ikiDil((d) => blokYamasi('m', d, [{ baslik: DIL_BASLIK.tr, metin: sonMesajTokenlari(k.tr).join('·'), enCok: 4, kod: true }])),
        ...ikiDil((d) => cevapYamasi('dil', d, DIL_BASLIK.en, sonMesajTokenlari(k.en).join('·'), { enCok: 4, kod: true })),
        ...baslik('baslikDilTr', 'baslikDilEn'),
      },
    },
    { id: 'devam', sure: 1200, sahne: { ...kutu(ORNEK_BASLIK, (d) => DEVAM[i]![d], (d) => isaretler(DEVAM[i]![d]), 8), ...baslik('baslikDevam') } },
    { id: 'ozet', sure: 700, sahne: { ...kutu(SABLON_BASLIK, (d) => k[d].sablon, (d) => isaretler(k[d].sablon), 9), ...oranlar(), ...baslik('baslikSablon') } },
  ];

  const hesap: Record<string, number> = { konusmaNo: i + 1, mesajSayisi: k.tr.mesajlar.length };
  for (const d of DILLER) {
    const s = d === 'tr' ? 'Tr' : 'En';
    hesap[`token${s}`] = k[d].tokenlar.length;
    hesap[`sistem${s}`] = p[d].sistem;
    hesap[`isaret${s}`] = p[d].isaret;
    hesap[`metin${s}`] = p[d].metin;
    hesap[`yuzdeMetin${s}`] = (100 * p[d].metin) / k[d].tokenlar.length;
    hesap[`ozel${s}`] = k[d].tokenlar.filter(([, m]) => ozelMi(m)).length;
    hesap[`son${s}`] = sonMesajTokenlari(k[d]).length;
  }
  return { timeline: { initial: { deger: { konusma: i }, hesap }, steps: adimlar(sahneler) } };
}

const SIFIRDAN = kodSekmesi(
  'Python',
  [
    'SISTEM = (',
    '    "<|start|>system<|message|>"',
    '    "You are ChatGPT, a large "',
    '    "language model trained by "',
    '    "OpenAI.\\nKnowledge cutoff: "',
    '    "2024-06\\nCurrent date: "',
    '    "2026-12-15\\n\\nReasoning: "',
    '    "low\\n\\n# Valid channels: "',
    '    "analysis, commentary, final."',
    '    " Channel must be included "',
    '    "for every message.<|end|>")',
    '',
    'def sablon(mesajlar):',
    '    s = SISTEM + "<|start|>"',
    '    s += "developer<|message|>"',
    '    for rol, m in mesajlar:',
    '        if rol == "system":',
    '            s += "# Instructions"',
    '            s += "\\n\\n" + m',
    '    s += "<|end|>"',
    '    for rol, m in mesajlar:',
    '        if rol == "user":',
    '            s += ("<|start|>user"',
    '                  "<|message|>" + m',
    '                  + "<|end|>")',
    '        if rol == "assistant":',
    '            s += ("<|start|>"',
    '                  "assistant"',
    '                  "<|channel|>final"',
    '                  "<|message|>" + m',
    '                  + "<|end|>")',
    '    return s + "<|start|>assistant"',
    '',
    'metin = sablon(KONUSMALAR[{konusma:t}])',
    'print(metin)',
    '',
    'import tiktoken',
    'e = tiktoken.get_encoding(',
    '    "o200k_harmony")',
    't = e.encode(metin,',
    '    allowed_special="all")',
    'print(len(t))',
    'print([e.decode([x]) for x in t])',
  ],
  {
    mesajlar: ['metin = sablon'],
    sablon: [['def sablon', 20], 'metin = sablon', 'print(metin)'],
    sistem: [['SISTEM = (', 11]],
    isaretler: [['    s = SISTEM', 2], ['        if rol == "user"', 10], '    return s'],
    tokenlar: [['import tiktoken', 7]],
    parcalar: [['t = e.encode', 3]],
    dil: [['t = e.encode', 4]],
    devam: ['    return s'],
    ozet: ['metin = sablon', ['t = e.encode', 3]],
  },
);

const KUTUPHANE = kodSekmesi(
  'openai-harmony',
  [
    'from openai_harmony import (',
    '    load_harmony_encoding,',
    '    HarmonyEncodingName as H,',
    '    Conversation, Message, Role,',
    '    SystemContent,',
    '    DeveloperContent)',
    '',
    'enc = load_harmony_encoding(',
    '    H.HARMONY_GPT_OSS)',
    'M = Message.from_role_and_content',
    'konusma = Conversation.from_messages([',
    '    M(Role.SYSTEM,',
    '      SystemContent.new()),',
    '    M(Role.DEVELOPER,',
    '      DeveloperContent.new()',
    '      .with_instructions(',
    '          "Kısa cevap ver.")),',
    '    M(Role.USER,',
    '      "Pazar günü açık mısınız?"),',
    '])',
    '# Uzun metot adı satıra sığsın diye',
    'f = getattr(enc, "render_conv"',
    '    "ersation_for_completion")',
    't = f(konusma, Role.ASSISTANT)',
    'print(len(t), enc.decode(t))',
  ],
  {
    sablon: [['konusma = ', 10], ['f = getattr', 3]],
    tokenlar: ['t = f(', 'print(len'],
  },
);

export default konuTanimla({
  unite: 'prompt',
  slug: 'sohbet-sablonu',
  sira: 1,
  sahne: { tur: 'mesaj' },
  onKosul: ['diziler/tokenizasyon', 'diziler/dil-modeli'],
  ilgili: ['prompt/sistem-promptu', 'prompt/acik-talimat'],
  girdiler: [{ id: 'konusma', min: 0, max: 2, adim: 1, varsayilan: 2 }],
  uret,
  kod: { sifirdan: SIFIRDAN, kutuphane: KUTUPHANE },
  defter: {
    hesapla: (g) => {
      const k = KONUSMALAR[Math.round(g['konusma'] ?? 2)]!;
      return DILLER.flatMap((d) => {
        const p = parcalar(k[d].tokenlar);
        return [k[d].tokenlar.length, p.sistem, p.isaret, p.metin];
      });
    },
  },
});
