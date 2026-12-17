import { konuTanimla, type Konu, type KodSekmesi } from './konu.ts';
import { promptDefterSonucu, promptGirdileri, promptUret, type PromptKonusuAyari, type Secim } from './prompt-konusu.ts';

// Yapay zeka araçları ünitesinin kod panelleri ve konu tanımı. Karar kaydı 011, bölüm 7. Sıfırdan sekmesi Groq'a
// standart kütüphaneyle ham HTTP isteği atar; kütüphane sekmesi OpenAI SDK'sını kullanır. Satırlar mobilde yatay
// kaydırma olmasın diye 38 karakteri geçmez.

// Araçlı istek: modelin cevabı ya metin ya da araç çağrılarıdır; mesajın tamamı döner.
export const ARACLI_ISTEK: readonly string[] = [
  'import json, os',
  'import urllib.request',
  '',
  'URL = ("https://api.groq.com"',
  '       "/openai/v1/chat/completions")',
  'BASLIK = {',
  '    "Authorization": "Bearer "',
  '        + os.environ["GROQ_API_KEY"],',
  '    "Content-Type":',
  '        "application/json",',
  '    "User-Agent": "neuron101"}',
  '',
  'def cagir(mesajlar, araclar):',
  '    govde = json.dumps({',
  '        "model":',
  '            "openai/gpt-oss-120b",',
  '        "messages": mesajlar,',
  '        "tools": araclar,',
  '        "temperature": 0,',
  '        "reasoning_effort": "low",',
  '    }).encode()',
  '    istek = urllib.request.Request(',
  '        URL, govde, BASLIK)',
  '    with urllib.request.urlopen(',
  '            istek) as y:',
  '        c = json.load(y)',
  '    m = c["choices"][0]["message"]',
  '    return {"role": "assistant",',
  '            "content":',
  '                m.get("content"),',
  '            "tool_calls":',
  '                m.get("tool_calls")}',
  '',
];

// Araç döngüsü: model araç çağırdıkça çağrı kodda çalışır, sonucu mesajlara eklenir; model metin yazınca ya da
// adım sınırına gelince biter.
export const DONGU: readonly string[] = [
  'def dongu(mesajlar, araclar,',
  '          calistir, sinir=8):',
  '    for _ in range(sinir):',
  '        m = cagir(mesajlar, araclar)',
  '        mesajlar.append(m)',
  '        cagrilar = m.get("tool_calls")',
  '        if not cagrilar:',
  '            return m["content"]',
  '        for c in cagrilar:',
  '            f = c["function"]',
  '            s = calistir(f["name"],',
  '                f["arguments"])',
  '            mesajlar.append({',
  '                "role": "tool",',
  '                "tool_call_id":',
  '                    c["id"],',
  '                "content":',
  '                    json.dumps(s)})',
  '    return None',
  '',
];

export const SDK_ARACLI: readonly string[] = [
  'import json, os',
  'from openai import OpenAI',
  '',
  'istemci = OpenAI(',
  '    base_url="https://api.groq.com"',
  '             "/openai/v1",',
  '    api_key=os.environ[',
  '        "GROQ_API_KEY"])',
  '',
  'def cagir(mesajlar, araclar):',
  '    y = istemci.chat.completions',
  '    c = y.create(',
  '        model="openai/gpt-oss-120b",',
  '        messages=mesajlar,',
  '        tools=araclar,',
  '        temperature=0)',
  '    m = c.choices[0].message',
  '    return {"role": "assistant",',
  '            "content": m.content,',
  '            "tool_calls": [',
  '                t.model_dump() for t',
  '            in m.tool_calls or []]}',
  '',
];

export interface AraclarKonuTanimi {
  readonly slug: string;
  readonly sira: number;
  readonly onKosul: readonly string[];
  readonly ilgili: readonly string[];
  readonly ayar: PromptKonusuAyari;
  readonly varsayilan: Secim;
  readonly sifirdan: KodSekmesi;
  readonly kutuphane: KodSekmesi;
  // Tek türlü konularda tür girdisi gösterilmez.
  readonly turGirdisi?: boolean;
}

// Ölçülen bir konunun tanımı: girdiler tür ve örnek, sahne mesaj sahnesi, defterin sonucu oranlar ve seçilen
// cevabın ölçüsü.
export function araclarKonusu(t: AraclarKonuTanimi): Konu {
  const girdiler = promptGirdileri(t.ayar.veri, t.varsayilan).filter((g) => t.turGirdisi !== false || g.id !== 'tur');
  return konuTanimla({
    unite: 'yapay-zeka-araclari',
    slug: t.slug,
    sira: t.sira,
    sahne: { tur: 'mesaj' },
    onKosul: t.onKosul,
    ilgili: t.ilgili,
    girdiler,
    uret: (g) => promptUret(t.ayar, g),
    kod: { sifirdan: t.sifirdan, kutuphane: t.kutuphane },
    defter: { hesapla: (g) => promptDefterSonucu(t.ayar, g) },
  });
}
