import { describe, expect, it } from 'vitest';
import { siteAdresi, tamAdres } from '@/lib/adres';
import { YAZILMIS } from '@/lib/katalog';
import { anaSayfaVerisi, konuVerisi, ldJson } from '@/lib/yapisalVeri';
import { konuAdresi } from '@/lib/yol';
import { GET as robots } from '@/pages/robots.txt';
import { GET as harita } from '@/pages/sitemap.xml';

// Testler başka bir alan adıyla çalışır: adreslerin yalnızca site ayarından geldiği böylece görülür.
const site = new URL('https://ornek.test');

describe('site adresi', () => {
  it('site ayarı yoksa sessizce yanlış adres üretmek yerine hata verir', () => {
    expect(() => siteAdresi(undefined)).toThrow();
  });

  it('robots.txt site haritasını site ayarındaki adresle gösterir', async () => {
    expect(await robots({ site }).text()).toContain('Sitemap: https://ornek.test/sitemap.xml');
  });
});

describe('yapılandırılmış veri', () => {
  it('script etiketini kapatabilecek metin kaçışlanır, veri aynı kalır', () => {
    const veri = { name: 'a </script><b>' };
    const yazi = ldJson(veri);
    expect(yazi).not.toContain('<');
    expect(yazi).not.toContain('>');
    expect(JSON.parse(yazi)).toEqual(veri);
  });

  const bilgi = {
    dil: 'en',
    adres: '/en/learning/gradient-descent',
    ad: 'Gradient descent',
    aciklama: 'açıklama',
    duzey: 'Intermediate',
    dakika: 8,
    uniteNo: 3,
    uniteAdi: 'Learning from examples',
  } as const;

  it('konu sayfası ders ve üç basamaklı yol verir', () => {
    const [ders, yol] = konuVerisi(site, bilgi) as [Record<string, unknown>, { itemListElement: { item: string }[] }];
    expect(ders['@type']).toBe('LearningResource');
    expect(ders['url']).toBe('https://ornek.test/en/learning/gradient-descent');
    expect(ders['timeRequired']).toBe('PT8M');
    expect(ders['educationalLevel']).toBe('Intermediate');
    expect(yol.itemListElement.map((o) => o.item)).toEqual([
      'https://ornek.test/en',
      'https://ornek.test/en#u-3',
      'https://ornek.test/en/learning/gradient-descent',
    ]);
  });

  it('ana sayfadaki kurs ile konunun bağlı olduğu kurs aynı varlık', () => {
    for (const dil of ['tr', 'en'] as const) {
      const [, kurs] = anaSayfaVerisi(site, dil, 'açıklama') as [unknown, { '@id': string; name: string }];
      const [ders] = konuVerisi(site, { ...bilgi, dil }) as [{ isPartOf: { '@id': string; name: string } }];
      expect(ders.isPartOf['@id']).toBe(kurs['@id']);
      expect(ders.isPartOf.name).toBe(kurs.name);
    }
  });

  it('site verisi iki dilde de alan adının kökünü gösterir', () => {
    for (const dil of ['tr', 'en'] as const) {
      const [webSitesi] = anaSayfaVerisi(site, dil, 'açıklama') as [{ '@type': string; url: string }];
      expect(webSitesi['@type']).toBe('WebSite');
      expect(webSitesi.url).toBe('https://ornek.test/');
    }
  });
});

describe('site haritası', () => {
  const xml = harita({ site }).text();
  const bloklar = async () =>
    [...(await xml).matchAll(/<url><loc>(.*?)<\/loc>(.*?)<\/url>/g)].map((m) => ({
      loc: m[1] ?? '',
      diller: Object.fromEntries([...(m[2] ?? '').matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((d) => [d[1], d[2]])),
    }));

  it('ana sayfayı ve yazılmış her konuyu iki dilde, canonical ile aynı adresle listeler', async () => {
    const adresler = (await bloklar()).map((b) => b.loc);
    expect(adresler).toHaveLength(2 + YAZILMIS.length * 2);
    expect(new Set(adresler).size).toBe(adresler.length);
    // Temel.astro canonical'ı tamAdres(site, yol) ile yazar; harita da aynı adresi vermeli.
    for (const y of YAZILMIS) {
      for (const dil of ['tr', 'en'] as const) expect(adresler).toContain(tamAdres(site, konuAdresi(y.yol, dil) ?? ''));
    }
  });

  it('her adres kendi dilinde yer alır, öteki dildeki karşılığı da onu gösterir', async () => {
    const liste = await bloklar();
    const bul = (loc: string) => liste.find((b) => b.loc === loc);
    for (const b of liste) {
      expect(Object.keys(b.diller).sort()).toEqual(['en', 'tr', 'x-default']);
      expect([b.diller['tr'], b.diller['en']]).toContain(b.loc);
      expect(b.diller['x-default']).toBe(b.diller['tr']);
      for (const karsi of [b.diller['tr'], b.diller['en']]) expect(bul(karsi ?? '')?.diller).toEqual(b.diller);
    }
  });
});
