import type { Value } from '@root101/cekirdek';

// Konunun zaman çizelgesi dilden bağımsızdır; Türkçe ve İngilizce sayfa aynı adımları oynatır. Diziler ünitesinde
// iki sayfa farklı kelimeler gösterir: Türkçe sayfa Türkçe modelin, İngilizce sayfa İngilizce modelin cümlesini.
// Bunun için bir varlık iki yolla dile bağlanır:
// - dil alanı: varlık yalnızca o dilin sayfasında çizilir, öteki sayfada yok sayılır. Kart dizisi gibi yerleşimi
//   dile göre değişen parçalar her dil için ayrı varlık olur.
// - metinTr ve metinEn alanları: aynı yerde iki dilde ayrı yazı; ikisi de yoksa metin alanı.

export const dildeMi = (e: Readonly<Record<string, Value>>, dil: 'tr' | 'en'): boolean => e['dil'] === undefined || e['dil'] === dil;

export function dilYazisi(e: Readonly<Record<string, Value>>, dil: 'tr' | 'en'): string {
  const v = e[dil === 'tr' ? 'metinTr' : 'metinEn'] ?? e['metin'];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}
