// Arama motorları için yapılandırılmış veri, schema.org sözlüğüyle JSON-LD. Ana sayfa siteyi ve kursu, konu
// sayfası tek dersi ve onun yolunu anlatır. Metinler sayfanın kendi başlık ve tanımından gelir; burada yeni metin
// yazılmaz, böylece arama sonucundaki bilgi sayfada okunanla aynı kalır.
import type { Dil } from './yol.ts';

export const SITE = 'https://neuron101.miracdeprem.com';

const YAZAR = { '@type': 'Person', name: 'Miraç Deprem', url: 'https://www.miracdeprem.com' } as const;

const anaSayfa = (dil: Dil) => (dil === 'tr' ? `${SITE}/` : `${SITE}/en`);

export function anaSayfaVerisi(dil: Dil, ad: string, aciklama: string): object[] {
  const url = anaSayfa(dil);
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Neuron 101', url, inLanguage: dil, description: aciklama },
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: ad,
      description: aciklama,
      url,
      inLanguage: dil,
      isAccessibleForFree: true,
      provider: YAZAR,
    },
  ];
}

export interface KonuBilgisi {
  readonly dil: Dil;
  readonly adres: string;
  readonly ad: string;
  readonly tanim: string;
  readonly zorluk: string;
  readonly dakika: number;
  readonly uniteNo: number;
  readonly uniteAdi: string;
}

export function konuVerisi(k: KonuBilgisi): object[] {
  const url = `${SITE}${k.adres}`;
  const kok = anaSayfa(k.dil);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: k.ad,
      description: k.tanim,
      url,
      inLanguage: k.dil,
      learningResourceType: k.dil === 'tr' ? 'Etkileşimli ders' : 'Interactive lesson',
      educationalLevel: k.zorluk,
      timeRequired: `PT${k.dakika}M`,
      isAccessibleForFree: true,
      author: YAZAR,
      isPartOf: { '@type': 'Course', name: 'Neuron 101', url: kok },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Neuron 101', item: kok },
        // Ünitelerin ayrı sayfası yok; ünite ana sayfadaki kendi bölümüne gider.
        { '@type': 'ListItem', position: 2, name: k.uniteAdi, item: `${kok}#u-${k.uniteNo}` },
        { '@type': 'ListItem', position: 3, name: k.ad, item: url },
      ],
    },
  ];
}

// Veri script etiketinin içine yazılır. Metinde </script> geçse etiket erken kapanır ve sayfaya HTML sızar;
// bu yüzden < ve > JSON'un kendi kaçışıyla yazılır. Okuyan için anlam değişmez.
export const ldJson = (veri: object): string => JSON.stringify(veri).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
