// Sitenin adresi yalnızca astro.config.mjs'deki site ayarında yazılıdır. Canonical, hreflang, site haritası,
// robots.txt ve yapılandırılmış veri tam adresi buradan üretir; alan adı değişince hepsi birlikte değişir.

export function siteAdresi(site: URL | undefined): URL {
  if (!site) throw new Error('astro.config.mjs içinde site ayarı yok; tam adresler üretilemez.');
  return site;
}

// Sitedeki bir yolun tam adresi: /arama/a-yildiz → https://…/arama/a-yildiz. Sonda eğik çizgi eklenmez; canonical da
// site haritası da aynı biçimi kullanır.
export const tamAdres = (site: URL, yol: string): string => new URL(yol, site).href;
