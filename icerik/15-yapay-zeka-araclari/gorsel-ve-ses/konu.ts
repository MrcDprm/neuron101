import { araclarAyari, araclarBloklari, araclarVerisi, gorselEk, sesEk } from '@/lib/araclar-konusu.ts';
import { araclarKonusu } from '@/lib/araclar-kod.ts';
import { kodSekmesi, type Baglam } from '@/lib/prompt-konusu.ts';
import type { Dil } from '@/lib/prompt.ts';
import type { StatePatch } from '@root101/cekirdek';
import V from '@/lib/araclar-gorsel-ve-ses.json';

// Görsel ve ses girdisi: betikle çizilen fiş ve grafik görsellerinden bir değer okumak; Piper ile sentezlenen
// konuşmaları yazıya dökmek. Görselde ölçü okunan değerin doğruluğu, seste bir eksi kelime hata oranı. Karar
// kaydı 011, 8. konu.
const veri = araclarVerisi(V);
const ADLAR = {
  gorsel: { tr: 'Görsel model', en: 'Vision model' },
  ses: { tr: 'Ses modeli', en: 'Speech model' },
} as const;
const SES_BASLIGI = { tr: 'Modele giden ses', en: 'The audio sent to the model' } as const;

// Görselin ya da sesin kendisi; görev ve prompt adımlarında blokların altında.
function medya(b: Baglam, d: Dil): StatePatch {
  const bloklar = araclarBloklari(veri, b.tur, d, b.ogeler[d]);
  if (b.tur === 'ses') {
    const s = b.ogeler[d]['ses'] as { tepeler: number[] };
    return sesEk(veri, b, d, bloklar, SES_BASLIGI[d], s.tepeler);
  }
  return gorselEk(veri, b, d, bloklar);
}

const ayar = araclarAyari(veri, 'puan', {
  kisaAd: { tr: ['Görsel: doğru değer', 'Ses: doğru kelime'], en: ['Image: right value', 'Audio: right words'] },
  modelAdi: (_, tur, d) => ADLAR[tur === 'ses' ? 'ses' : 'gorsel'][d],
  promptEk: medya,
  gorevEk: medya,
  // Kendin dene: görselin sorusu açılır, görsel kullanıcı tarafından eklenir. Ses için düğme yok.
  istemFn: (b, d) => (b.tur === 'ses' ? '' : araclarBloklari(veri, b.tur, d, b.ogeler[d]).map((x) => x.metin).join('\n\n')),
  // Görev adımında bloklar yalnızca sorudur; altında görsel ya da ses durur.
  gorevBloklari: (b) => [...b],
  hesapEk: (b) => {
    const g = b.ogeler.tr['gorsel'] as { tur: string; toplam?: number; en_yuksek?: string };
    const kelime = (d: Dil) => (b.ogeler[d]['ses'] as { metin: string }).metin.split(/\s+/).length;
    return { fisMi: Number(g.tur === 'fis'), kelimeTr: kelime('tr'), kelimeEn: kelime('en') };
  },
});

const sifirdan = kodSekmesi(
  'Python',
  [
    'import base64, json, os',
    'import urllib.request',
    '',
    'URL = "https://api.groq.com/openai/v1"',
    'ANAHTAR = os.environ["GROQ_API_KEY"]',
    '',
    '# Örnek veriler ve yardımcı',
    '# işlevler defterde durur.',
    '',
    '# Görsel: base64 veri adresi olarak',
    'def gorsel_sor(soru, dosya):',
    '    b = base64.b64encode(open(',
    '        dosya, "rb").read()).decode()',
    '    icerik = [',
    '        {"type": "text",',
    '         "text": soru},',
    '        {"type": "image_url",',
    '         "image_url": {"url":',
    '          "data:image/png;base64,"',
    '          + b}}]',
    '    govde = json.dumps({',
    '        "model": GORSEL_MODEL,',
    '        "messages": [{"role": "user",',
    '            "content": icerik}],',
    '        "temperature": 0}).encode()',
    '    return istek("/chat/completions",',
    '        govde, "application/json")',
    '',
    '# Ses: çok parçalı form olarak',
    'def ses_yaz(dosya, dil):',
    '    govde, tur = form(dosya, {',
    '        "model": "whisper-large-v3",',
    '        "language": dil})',
    '    return istek(',
    '        "/audio/transcriptions",',
    '        govde, tur)["text"]',
    '',
    'oge = OGELER[{oge:t}]',
    'if {tur:t} == 0:',
    '    print(gorsel_sor(oge["soru"],',
    '                     oge["dosya"]))',
    'else:',
    '    print(ses_yaz(oge["ses"],',
    '                  "tr"))',
  ],
  {
    gorev: ['oge = OGELER'],
    prompt: [['# Görsel', 11], ['# Ses', 5]],
    cevap: [['    govde = json', 7], ['    return istek("/chat', 2], ['if {tur:t}', 6]],
  },
);

const kutuphane = kodSekmesi(
  'OpenAI SDK',
  [
    'import os',
    'from openai import OpenAI',
    '',
    'istemci = OpenAI(',
    '    base_url="https://api.groq.com"',
    '             "/openai/v1",',
    '    api_key=os.environ[',
    '        "GROQ_API_KEY"])',
    '',
    'def ses_yaz(dosya, dil):',
    '    f = open(dosya, "rb")',
    '    y = istemci.audio',
    '    return y.transcriptions.create(',
    '        model="whisper-large-v3",',
    '        file=f, language=dil).text',
    '',
    'oge = OGELER[{oge:t}]',
    'print(ses_yaz(oge["ses"], "tr"))',
  ],
  { cevap: [['def ses_yaz', 6], 'print(ses_yaz'] },
);

export default araclarKonusu({
  slug: 'gorsel-ve-ses',
  sira: 8,
  onKosul: ['yapay-zeka-araclari/sohbet-asistani'],
  ilgili: ['yapay-zeka-araclari/ciktiyi-dogrulamak', 'goruntu-isleme/dijital-goruntu'],
  ayar,
  varsayilan: { tur: 0, oge: 0 },
  sifirdan,
  kutuphane,
});
