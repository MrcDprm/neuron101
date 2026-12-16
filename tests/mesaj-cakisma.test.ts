import { findOverlaps, outOfView, rectPolygon, resolveStates, type SceneState, type Shape } from '@root101/cekirdek';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { yaziKutusu } from '@/components/sahneler/BantSahnesi.tsx';
import { CERCEVE, karakterGenisligi, kutuKutusu, mesajYerlesimi, oranKutusu, SAHNE, satirlaraBol } from '@/components/sahneler/MesajSahnesi.tsx';
import { YAZILMIS } from '@/lib/katalog';
import { varsayilanGirdi } from '@/lib/konu';
import { blokYamasi, cevapYamasi, oranYamasi, type Blok } from '@/lib/mesaj-sahnesi';
import { konuMetniSemasi } from '@/lib/metin-semasi';

type Dil = 'tr' | 'en';

// Bir karede görünen bütün parçaların birbirine binmediğini ve sahnede kaldığını denetler. Bloklar ve cevaplar
// ayrıca alttaki oran şeridinin üstünde bitmelidir.
function denetle(frame: SceneState, etiketler: Readonly<Record<string, string>>, degerler: Readonly<Record<string, never>>, dil: Dil, yer: string) {
  const y = mesajYerlesimi(frame, etiketler, degerler, dil);
  const gorunur = <T extends { opak: number }>(a: readonly T[]) => a.filter((p) => p.opak > 0.05);
  const sekiller: Shape[] = [
    ...gorunur(y.kutular).map((k) => ({ id: k.id, parts: [rectPolygon(kutuKutusu(k))] })),
    ...gorunur(y.oranlar).map((o) => ({ id: o.id, parts: [rectPolygon(oranKutusu(o))] })),
    ...gorunur(y.yazilar).map((t) => ({ id: t.id, parts: [rectPolygon(yaziKutusu(t))] })),
    ...[...gorunur(y.gorseller), ...gorunur(y.dalgalar), ...gorunur(y.seritler)].map((g) => ({ id: g.id, parts: [rectPolygon({ x: g.x, y: g.y, width: g.w, height: g.h })] })),
  ];
  expect(findOverlaps(sekiller), yer).toEqual([]);
  expect(outOfView(sekiller, SAHNE.genislik, SAHNE.yukseklik), yer).toEqual([]);
  // Sohbet penceresi kendi içindekilerle çakışır; onun yerine içine düşen her parçanın içerik alanında kalması,
  // başlık çubuğuna ve yazı satırına binmemesi denetlenir.
  for (const c of gorunur(y.cerceveler)) {
    expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= SAHNE.genislik && c.y + c.h <= SAHNE.yukseklik, `${yer}: ${c.id} sahnede`).toBe(true);
    for (const k of [...gorunur(y.kutular).map((k) => ({ id: k.id, x: k.x, y: k.y, w: k.w, h: k.h })), ...gorunur(y.gorseller), ...gorunur(y.dalgalar)]) {
      const icinde = k.x < c.x + c.w && k.x + k.w > c.x && k.y < c.y + c.h && k.y + k.h > c.y;
      if (!icinde) continue;
      const alanda = k.x >= c.x && k.x + k.w <= c.x + c.w && k.y >= c.y + CERCEVE.ust && k.y + k.h <= c.y + c.h - CERCEVE.alt;
      expect(alanda, `${yer}: ${k.id}, ${c.id} içinde kalmalı`).toBe(true);
    }
  }
  // Yalnızca alttaki oran şeridi; sağ sütundaki çubuklar, arama puanları ve token sayıları gibi, öteki şekillerle
  // yukarıdaki çakışma denetimine girer.
  const oranUstu = Math.min(SAHNE.yukseklik, ...gorunur(y.oranlar).filter((o) => o.y > SAHNE.yukseklik / 2 && o.x < SAHNE.genislik / 2).map((o) => o.y));
  for (const k of gorunur(y.kutular)) expect(k.y + k.h, `${yer}: ${k.id} oranların üstünde bitmeli`).toBeLessThanOrEqual(oranUstu);
}

const mesajKonulari = YAZILMIS.filter((y) => y.konu.sahne.tur === 'mesaj');

describe.each(mesajKonulari.map((y) => [y.yol, y] as const))('%s mesaj sahnesi', (_, { konu, klasor }) => {
  const girdiler = [varsayilanGirdi(konu)];
  for (const g of konu.girdiler) {
    for (let k = 0; k <= 4; k++) girdiler.push({ ...varsayilanGirdi(konu), [g.id]: Math.round(g.min + ((g.max - g.min) * k) / 4 / g.adim) * g.adim });
  }

  it.each(['tr', 'en'] as const)('bloklar, cevaplar, oranlar ve yazılar birbirine binmez ve sahnede kalır; %s', (dil) => {
    const ham = readFileSync(new URL(`../icerik/${klasor}/${dil}.mdx`, import.meta.url), 'utf8');
    const metin = konuMetniSemasi.parse(parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(ham)?.[1] ?? ''));
    for (const girdi of girdiler) {
      resolveStates(konu.uret(girdi).timeline).forEach((d, i) => {
        denetle(d, metin.etiketler, { ...d['deger'], ...d['hesap'] } as never, dil, `girdi ${JSON.stringify(girdi)}, adım ${i + 1}`);
      });
    }
  });
});

// Konular yazılmadan önce sahnenin kendisi: görev dosyasındaki gerçek promptlarla kurulan en kalabalık sahneler.
interface Gorevler {
  setler: Record<string, { metin?: Record<Dil, string>; ogeler: Record<Dil, { id: string; mesaj?: string; soru?: string; havuz?: boolean }[]> }>;
}
const G = JSON.parse(readFileSync(new URL('../scripts/prompt_gorevleri.json', import.meta.url), 'utf8')) as Gorevler;

describe('mesaj sahnesi, görev dosyasındaki promptlarla', () => {
  it.each(['tr', 'en'] as const)('beş örnekli sipariş promptu ve uzun JSON cevabı sığar; %s', (dil) => {
    const havuz = G.setler['siparis']!.ogeler[dil].filter((o) => o.havuz);
    const test = G.setler['siparis']!.ogeler[dil].find((o) => !o.havuz)!;
    const bloklar: Blok[] = [
      { baslik: dil === 'tr' ? 'Talimat' : 'Instruction', metin: dil === 'tr' ? 'Siparişi JSON olarak çıkar: urun, adet, sehir, iade.' : 'Extract the order as JSON: product, quantity, city, return.' },
      ...havuz.map((o, i) => ({ baslik: `${dil === 'tr' ? 'Örnek' : 'Example'} ${i + 1}`, metin: o.mesaj!, enCok: 1 })),
      { baslik: dil === 'tr' ? 'Mesaj' : 'Message', metin: test.mesaj! },
    ];
    // Doğru ve yanlış vurgular bir arada; cevap altı satırı aşar ve kesilir.
    const cevap = '```json\n{\n  "urun": "dosya",\n  "adet": 5,\n  "sehir": "Tepebaşı",\n  "iade": false\n}\n```\nNot: şehir yazılmamış, ilçe kullanıldı.';
    const frame: SceneState = {
      ...blokYamasi('p', dil, bloklar),
      ...cevapYamasi('c', dil, 'Model', cevap, { kod: true, vurgular: [{ metin: '"dosya"', tur: 'dogru' }, { metin: '"Tepebaşı"', tur: 'yanlis' }] }),
      ...oranYamasi('o', [0, 1, 3, 5].map((n, i) => ({ metinTr: `${n} örnek`, metinEn: `${n} examples`, deger: 0.4 + i * 0.15 })), 2),
    } as SceneState;
    const y = mesajYerlesimi(frame, {}, {}, dil);
    expect(y.kutular.filter((k) => k.tur === 'mesaj')).toHaveLength(7);
    denetle(frame, {}, {}, dil, 'beş örnek');
    const c = y.kutular.find((k) => k.tur === 'cevap')!;
    expect(c.satirlar.length).toBe(6);
    expect(c.satirlar.at(-1)).toMatch(/…$/);
    expect(c.tam).toBe(cevap);
  });

  it.each(['tr', 'en'] as const)('mağaza belgesiyle sistem promptu sığar; %s', (dil) => {
    const belge = G.setler['belge']!;
    const soru = belge.ogeler[dil][0]!.soru!;
    const bloklar: Blok[] = [
      { baslik: dil === 'tr' ? 'Sistem' : 'System', metin: dil === 'tr' ? 'Her zaman Türkçe ve en fazla iki cümleyle cevap ver.' : 'Always answer in English and in at most two sentences.' },
      { baslik: dil === 'tr' ? 'Belge' : 'Document', metin: belge.metin![dil], enCok: 5 },
      { baslik: dil === 'tr' ? 'Soru' : 'Question', metin: soru },
    ];
    const frame = { ...blokYamasi('p', dil, bloklar), ...cevapYamasi('c', dil, 'Model', 'x '.repeat(400)) } as SceneState;
    denetle(frame, {}, {}, dil, 'belge');
  });
});

describe('satırlara bölme', () => {
  it('hiçbir satır kutunun iç genişliğini aşmaz ve en çok enCok satır olur', () => {
    const metin = `Kısa bir cümle. ${'a'.repeat(90)} ve sonra\n\n\nyeni paragraf ${'uzun kelimeler '.repeat(20)}`;
    for (const kod of [false, true]) {
      for (const w of [120, 236, 244]) {
        for (const girinti of [0, 64]) {
          const s = satirlaraBol(metin, w, kod, 6, girinti);
          expect(s.length).toBeLessThanOrEqual(6);
          s.forEach((satir, i) => expect(satir.length * karakterGenisligi(kod), satir).toBeLessThanOrEqual(w - (i === 0 ? girinti : 0)));
        }
      }
    }
  });

  it('boş satırlar atlanır, satır sonları korunur, sığan metin kesilmez', () => {
    expect(satirlaraBol('bir\n\niki', 200, false, 6)).toEqual(['bir', 'iki']);
    expect(satirlaraBol('', 200, false, 6)).toEqual([]);
    expect(satirlaraBol('a b c d e f g h', 200, false, 1)).toEqual(['a b c d e f g h']);
    expect(satirlaraBol('1\n2\n3', 200, false, 2)).toEqual(['1', '2 …']);
  });
});

// Adım geçişinde satır sınırı ara değer alır; sayfa 10,4 satırlık bir kutuda çökmüştü.
describe('satır sınırı tam sayı değilken', () => {
  it('satırlara bölmek çökmez ve yuvarlanmış sınırı kullanır', () => {
    const metin = Array.from({ length: 30 }, (_, i) => `kelime${i}`).join(' ');
    expect(satirlaraBol(metin, 120, false, 2.4)).toHaveLength(2);
    expect(satirlaraBol(metin, 120, false, 0.2)).toHaveLength(1);
  });
});
