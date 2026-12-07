// Pikselleri sıkıştırmasız 24 bitlik BMP dosyasına çevirip veri adresi yapar. Canvas gerekmez; sunucuda da
// tarayıcıda da aynı çalışır. BMP satırları aşağıdan yukarı yazılır, her satır 4 baytın katına tamamlanır ve renk
// sırası mavi, yeşil, kırmızıdır.
const BASLIK = 54;

// btoa tarayıcıda da Node'da da vardır; Buffer yalnızca Node'dadır.
function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

// rgb: satır satır, her piksel için kırmızı, yeşil, mavi. Değerler 0-255 arasına kırpılıp yuvarlanır; Uint8Array
// taşan değeri 256'ya göre sardığı için 256 siyah olurdu.
export function bmpAdresi(n: number, m: number, rgb: readonly number[]): string {
  if (!Number.isInteger(n) || !Number.isInteger(m) || n < 1 || m < 1 || rgb.length !== n * m * 3) {
    throw new Error(`BMP boyutu tutmuyor: ${n} × ${m}, ${rgb.length} değer`);
  }
  const satir = Math.ceil((n * 3) / 4) * 4;
  const boy = BASLIK + satir * m;
  const b = new Uint8Array(boy);
  const c8 = new Uint8ClampedArray(b.buffer);
  const d = new DataView(b.buffer);
  b[0] = 0x42;
  b[1] = 0x4d;
  d.setUint32(2, boy, true);
  d.setUint32(10, BASLIK, true);
  d.setUint32(14, 40, true);
  d.setInt32(18, n, true);
  d.setInt32(22, m, true);
  d.setUint16(26, 1, true);
  d.setUint16(28, 24, true);
  d.setUint32(34, satir * m, true);
  for (let r = 0; r < m; r++) {
    const o = BASLIK + (m - 1 - r) * satir;
    for (let c = 0; c < n; c++) {
      const i = 3 * (r * n + c);
      c8[o + 3 * c] = rgb[i + 2]!;
      c8[o + 3 * c + 1] = rgb[i + 1]!;
      c8[o + 3 * c + 2] = rgb[i]!;
    }
  }
  return `data:image/bmp;base64,${base64(b)}`;
}
