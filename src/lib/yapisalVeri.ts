// Arama motorları için yapılandırılmış veri, schema.org sözlüğüyle JSON-LD. Ana sayfa siteyi ve kursu, konu
// sayfası tek dersi ve onun yolunu anlatır. Metinler sayfanın kendi başlık ve açıklamasından gelir; burada yeni metin
// yazılmaz, böylece arama sonucundaki bilgi sayfada okunanla aynı kalır.
import { tamAdres } from './adres.ts';
import type { Dil } from './yol.ts';

const YAZAR = { '@type': 'Person', name: 'Miraç Deprem', url: 'https://www.miracdeprem.com' } as const;

const anaSayfa = (site: URL, dil: Dil) => tamAdres(site, dil === 'tr' ? '/' : '/en');

// Her dilin kursu tek bir varlıktır: ana sayfadaki kurs ile konu sayfalarının bağlı olduğu kurs aynı @id'yi taşır.
const kursKimligi = (site: URL, dil: Dil) => `${anaSayfa(site, dil)}#kurs`;

export function anaSayfaVerisi(site: URL, dil: Dil, aciklama: string): object[] {
  const kok = tamAdres(site, '/');
  return [
    // Google site adını yalnızca alan adının kökündeki WebSite verisinden okur; iki dilde de aynı varlıktır.
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${kok}#site`,
      name: 'Neuron 101',
      url: kok,
      inLanguage: ['tr', 'en'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      '@id': kursKimligi(site, dil),
      name: 'Neuron 101',
      description: aciklama,
      url: anaSayfa(site, dil),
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
  readonly aciklama: string;
  // Öğrenenin düzeyi: Başlangıç, Orta, İleri.
  readonly duzey: string;
  readonly dakika: number;
  readonly uniteNo: number;
  readonly uniteAdi: string;
}

export function konuVerisi(site: URL, k: KonuBilgisi): object[] {
  const url = tamAdres(site, k.adres);
  const kok = anaSayfa(site, k.dil);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: k.ad,
      description: k.aciklama,
      url,
      inLanguage: k.dil,
      learningResourceType: k.dil === 'tr' ? 'Etkileşimli ders' : 'Interactive lesson',
      educationalLevel: k.duzey,
      timeRequired: `PT${k.dakika}M`,
      isAccessibleForFree: true,
      author: YAZAR,
      isPartOf: { '@type': 'Course', '@id': kursKimligi(site, k.dil), name: 'Neuron 101', url: kok },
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
