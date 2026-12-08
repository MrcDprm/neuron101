import type { Value } from '@root101/cekirdek';

// Metindeki {ad} yerlerini doldurur. Sayılar dile göre biçimlenir: Türkçede ondalık virgül. {ad:3} gibi bir yer
// sayıyı tam o kadar ondalık basamakla yazar; gradyan gibi küçük sayılar iki basamakta sıfır görünmesin diye.
// {ad:e} kısa yazımdır: 0,01'den küçük sayılar iki anlamlı basamakla, 6,1e−5 gibi; büyükler ondalıksız. {ad:b} tam sayıyı
// binlik ayraçla yazar: parametre sayıları gibi milyonu geçen sayılar üslü değil 61.100.840 gibi okunsun.
// Bilinmeyen bir ad olduğu gibi bırakılır; bunu metin testleri yakalar.
export function doldur(metin: string, degerler: Readonly<Record<string, Value | undefined>>, dil: 'tr' | 'en' = 'tr'): string {
  return metin.replace(/\{(\w+)(?::([\deb]))?\}/g, (tam, ad: string, basamak?: string) => {
    const v = degerler[ad];
    if (v === undefined) return tam;
    if (typeof v !== 'number') return String(v);
    if (basamak === 'e') return kisaSayi(v, dil, 2);
    if (basamak === 'b') return Math.round(v).toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US').replace('-', '−');
    return basamak === undefined ? sayi(v, dil) : sabitSayi(v, Number(basamak), dil);
  });
}

// Dar yerler için kısa yazım, ağ düğümünün dairesi ya da grafik çubuğunun üstü gibi. 0,01 ile 10 arası iki
// ondalıkla, 10 ile 100 arası tek ondalıkla, 100 000'e kadar ondalıksız yazılır. Daha küçük ve daha büyük sayılar
// üslüdür: 6e−5 gibi. anlamli 1 iken yazı en çok beş karakterdir, eksi işareti dahil.
export function kisaSayi(v: number, dil: 'tr' | 'en' = 'tr', anlamli = 1): string {
  if (v === 0 || !Number.isFinite(v)) return sayi(v, dil);
  const m = Math.abs(v);
  const yuvarla = (basamak: number) => Math.round(m * 10 ** basamak) / 10 ** basamak;
  if (m >= 0.01 && yuvarla(2) < 10) return sayi(v, dil);
  if (m >= 0.01 && yuvarla(1) < 100) return Number.isInteger(yuvarla(1)) ? sayi(Math.sign(v) * yuvarla(1), dil) : sabitSayi(v, 1, dil);
  if (m >= 0.01 && yuvarla(0) < 1e5) return sayi(Math.round(v), dil);
  const [mantis = '', us = ''] = v.toExponential(anlamli - 1).split('e');
  return `${dil === 'tr' ? mantis.replace('.', ',') : mantis}e${us.replace('+', '')}`.replace(/-/g, '−');
}

// Sabit ondalık basamakla yazım: −0,024 gibi.
export function sabitSayi(v: number, basamak: number, dil: 'tr' | 'en' = 'tr'): string {
  if (!Number.isFinite(v) || Math.abs(v) >= 1e6) return sayi(v, dil);
  // Yuvarlanınca sıfır olan küçük eksi sayılar −0,000 değil 0,000 yazılır.
  const yuvarlak = Number(v.toFixed(basamak)) === 0 ? 0 : v;
  return yuvarlak.toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: basamak, maximumFractionDigits: basamak }).replace('-', '−');
}

// Tam sayılar ondalıksız, diğerleri iki basamakla; çok büyük sayılar bilimsel gösterimle.
export function sayi(v: number, dil: 'tr' | 'en' = 'tr'): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '?';
  if (Math.abs(v) >= 1e6) return v.toExponential(1).replace('-', '−');
  const yuvarlak = Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v;
  const metin = Number.isInteger(yuvarlak)
    ? String(yuvarlak)
    : yuvarlak.toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return metin.replace('-', '−');
}

// Kod içindeki sayılar Python yazımıyla: ondalık nokta, eksi işareti tire.
export function koddaSayi(v: number): string {
  if (Number.isInteger(v)) return `${v}.0`;
  return String(Number(v.toFixed(4)));
}

// {ad} ondalıklı sayı olarak, {ad:t} tam sayı olarak yazılır; range({k:t}) gibi yerlerde tam sayı gerekir.
export function koduDoldur(satir: string, girdi: Readonly<Record<string, number>>): string {
  return satir.replace(/\{(\w+)(:t)?\}/g, (tam, ad: string, tamSayi?: string) => {
    const v = girdi[ad];
    if (v === undefined) return tam;
    return tamSayi ? String(Math.round(v)) : koddaSayi(v);
  });
}
