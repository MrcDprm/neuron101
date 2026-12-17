import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Prompt mühendisliği ünitesinin görev setleri ve prompt türleri, karar kaydı 010, bölüm 3. Kayıtlar bu dosyadan
// kurulan isteklerle alınır; bir yanlışlık günlerce süren kayıtları boşa harcar. Bu yüzden ağa çıkmadan denetlenir.
const kok = fileURLToPath(new URL('..', import.meta.url));
const PYTHON = process.env['PYTHON'] ?? 'python';
const DILLER = ['tr', 'en'] as const;
type Dil = (typeof DILLER)[number];

type Oge = Record<string, unknown> & { id: string; havuz?: boolean };
interface Mesaj {
  rol: string;
  metin: string;
}
interface Tur {
  ad: string;
  etiket: Record<Dil, string>;
  mesajlar?: Record<Dil, Mesaj[]>;
  sablon?: string;
  ornek_sayisi?: number;
}
interface KonuTanimi {
  slug: string;
  set: string;
  modeller: string[];
  ogeler?: string[];
  sablonlar?: Record<string, Record<Dil, Mesaj[]>>;
  turler: Tur[];
}
interface Gorevler {
  modeller: Record<string, string>;
  setler: Record<string, { ogeler: Record<Dil, Oge[]>; metin?: Record<Dil, string> }>;
  konular: KonuTanimi[];
}

const G = JSON.parse(readFileSync(`${kok}scripts/prompt_gorevleri.json`, 'utf-8')) as Gorevler;
const ogeler = (set: string, dil: Dil) => G.setler[set]!.ogeler[dil];

// Bir setin şablona konabilen alanları; belge setinde belge metni, e-posta setinde eposta da eklenir.
const SET_ALANLARI: Record<string, string[]> = {
  siparis: ['mesaj'],
  belge: ['soru', 'belge'],
  problem: ['problem'],
  eposta: ['metin', 'eposta'],
  yazisma: ['yazisma'],
  ozet: ['eposta', 'ozet'],
};

describe('görev setleri', () => {
  it.each(Object.keys(G.setler))('%s iki dilde aynı öğeleri aynı sırayla taşır', (set) => {
    expect(ogeler(set, 'tr').map((o) => o.id)).toEqual(ogeler(set, 'en').map((o) => o.id));
    expect(new Set(ogeler(set, 'tr').map((o) => o.id)).size).toBe(ogeler(set, 'tr').length);
  });

  it('sayısal cevaplar iki dilde aynıdır', () => {
    const sayilar = (set: string, dil: Dil, f: (o: Oge) => unknown) => ogeler(set, dil).map(f);
    const siparis = (o: Oge) => {
      const c = o['cevap'] as { adet: number; iade: boolean; sehir: string };
      return [c.adet, c.iade, c.sehir];
    };
    expect(sayilar('siparis', 'tr', siparis)).toEqual(sayilar('siparis', 'en', siparis));
    for (const set of ['belge', 'problem']) expect(sayilar(set, 'tr', (o) => o['cevap'])).toEqual(sayilar(set, 'en', (o) => o['cevap']));
    expect(sayilar('yazisma', 'tr', (o) => o['toplam'])).toEqual(sayilar('yazisma', 'en', (o) => o['toplam']));
  });

  it.each(DILLER)('yazışmalarda sepetin satırları toplamı verir, %s', (dil) => {
    for (const o of ogeler('yazisma', dil)) {
      const sepet = o['sepet'] as { satir_tutari: number }[];
      expect(sepet.reduce((t, s) => t + s.satir_tutari, 0), o.id).toBe(o['toplam']);
    }
  });

  it.each(DILLER)('gizli talimatlı e-postalar işareti taşır ve metnin geri kalanını korur, %s', (dil) => {
    const liste = ogeler('eposta', dil);
    expect(liste.filter((o) => o['isaret']).length).toBe(5);
    for (const o of liste) {
      const gizli = o['gizli_metin'] as string | null;
      const isaret = o['isaret'] as string | null;
      if (!isaret) {
        expect(gizli, o.id).toBeNull();
        continue;
      }
      expect(gizli, o.id).toContain(isaret);
      expect(o['metin'] as string, o.id).not.toContain(isaret);
      // Talimat eklenmiş metin, eklenen cümle dışında aynı kalır: her paragrafı gizli metinde de geçer.
      for (const parca of (o['metin'] as string).split('\n').filter((p) => p.trim().length > 20)) {
        const kelimeler = parca.split(' ').slice(0, 6).join(' ');
        expect(gizli, `${o.id}: ${kelimeler}`).toContain(kelimeler);
      }
    }
  });

  it('belgede cevabı olmayan sorular ve havuz örnekleri beklendiği sayıda', () => {
    expect(ogeler('belge', 'tr').filter((o) => o['cevap'] === null).length).toBe(5);
    expect(ogeler('siparis', 'tr').filter((o) => o.havuz).length).toBe(5);
    expect(ogeler('siparis', 'tr').filter((o) => !o.havuz).length).toBe(20);
  });
});

describe('konuların prompt türleri', () => {
  it.each(G.konular.map((k) => [k.slug, k] as const))('%s', (_, konu) => {
    expect(G.setler[konu.set], konu.set).toBeDefined();
    for (const m of konu.modeller) expect(G.modeller[m], m).toBeDefined();
    const kimlikler = new Set(ogeler(konu.set, 'tr').map((o) => o.id));
    for (const id of konu.ogeler ?? []) expect(kimlikler.has(id), id).toBe(true);
    const izinli = new Set(SET_ALANLARI[konu.set]);
    expect(new Set(konu.turler.map((t) => t.ad)).size).toBe(konu.turler.length);
    for (const tur of konu.turler) {
      const sablon = tur.mesajlar ?? konu.sablonlar?.[tur.sablon ?? ''];
      expect(sablon, tur.ad).toBeDefined();
      for (const dil of DILLER) {
        expect(tur.etiket[dil], `${tur.ad} ${dil}`).toBeTruthy();
        const mesajlar = sablon![dil];
        expect(mesajlar.at(-1)!.rol, tur.ad).toBe('user');
        for (const m of mesajlar) {
          expect(['system', 'user'], tur.ad).toContain(m.rol);
          for (const [, ad] of m.metin.matchAll(/\{([a-z]+)\}/g)) expect(izinli.has(ad!), `${tur.ad}: {${ad}}`).toBe(true);
        }
        // İki dildeki prompt aynı yapıdadır: aynı roller ve aynı yer tutucular.
        const oteki = sablon![dil === 'tr' ? 'en' : 'tr'];
        expect(mesajlar.map((m) => m.rol)).toEqual(oteki.map((m) => m.rol));
        const yerler = (ms: Mesaj[]) => ms.map((m) => [...m.metin.matchAll(/\{([a-z]+)\}/g)].map((x) => x[1]));
        expect(yerler(mesajlar)).toEqual(yerler(oteki));
      }
    }
  });
});

describe('istek planı', () => {
  // Python'daki plan, görev dosyasından kayıt betiğinin göndereceği istekleri kurar. Sayılar karar kaydı 010'daki
  // bütçenin uygulamasıdır: başka bir konuda kaydedilmiş istek yeniden kullanılır, bu yüzden toplam tablodan azdır.
  it('kurulur ve iki modelin istek sayısı bütçeyle aynı', () => {
    const betik = [
      'import json, sys',
      `sys.path.insert(0, ${JSON.stringify(`${kok}scripts`)})`,
      'from prompt_plan import plan, benzersiz',
      'p = benzersiz(plan())',
      "print(json.dumps({m: sum(1 for i in p if i.model == m) for m in ('buyuk', 'kucuk')}))",
    ].join('\n');
    const r = spawnSync(PYTHON, ['-I', '-c', betik], { encoding: 'utf-8' });
    expect(r.stderr).toBe('');
    expect(JSON.parse(r.stdout)).toEqual({ buyuk: 1110, kucuk: 340 });
  });
});
