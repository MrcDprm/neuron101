// 8. ünitenin kayıp vadisi: iki ağırlıklı bir modelin kaybı, eksenlere hizalı uzun bir çukur.
// L(w₁, w₂) = a (w₁ − c₁)² + b (w₂ − c₂)². b, a'nın 20 katı: w₂ yönünde yamaçlar dik, w₁ yönünde taban yatık.
// Tanım bölgesi yüzey sahnesininkiyle aynı, iki eksende −5 ile 5 arası; dip merkezden uzakta. Bu dosya tarayıcıya
// da gider; eş kayıp bantları yüzeyinkiler gibi yalnızca derlemede hesaplanır.

export type VadiAdi = 'vadi';

export const VADI = { a: 0.1, b: 2, dip: { x: 3.5, y: -1 } } as const;

// Momentum, Adam ve öğrenme oranı planı konularında bütün yöntemler buradan başlar: dipten uzak ve dik yamacın üstünde.
export const VADI_BASLANGIC = { x: -4, y: 2.5 } as const;

export const vadiKaybi = (x: number, y: number): number => VADI.a * (x - VADI.dip.x) ** 2 + VADI.b * (y - VADI.dip.y) ** 2;

// Kaybın iki ağırlığa göre kısmi türevleri.
export const vadiGradyani = (x: number, y: number): { x: number; y: number } => ({
  x: 2 * VADI.a * (x - VADI.dip.x),
  y: 2 * VADI.b * (y - VADI.dip.y),
});
