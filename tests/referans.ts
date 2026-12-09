import { expect } from 'vitest';

// Referans dosyaları büyük çıktıları üç toplamla taşır: toplam, kareler toplamı ve konuma göre ağırlıklı toplam.
// Bir değer bile değişirse en az biri değişir.
export function toplamlar(v: readonly number[]): number[] {
  let [a, b, c] = [0, 0, 0];
  v.forEach((x, i) => {
    a += x;
    b += x * x;
    c += x * ((i % 97) + 1);
  });
  return [a, b, c];
}

// Üç toplam, referansın büyüklüğüne göre bağıl tolerans içinde aynı olmalı.
export function ayni(v: readonly number[], ref: readonly number[], ad: string, tolerans = 1e-9): void {
  toplamlar(v).forEach((x, i) => expect(Math.abs(x - ref[i]!), `${ad} ${i}: ${x} ve ${ref[i]}`).toBeLessThanOrEqual(tolerans * Math.max(1, Math.abs(ref[i]!))));
}

export const baytlar = (b64: string): number[] => Array.from(atob(b64), (c) => c.charCodeAt(0));
