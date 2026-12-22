// Paylaşım görsellerini, public/paylasim-tr.png ve public/paylasim-en.png, Playwright ile çizer: node scripts/paylasim-gorseli.mjs
// Görsel 1200 × 630, Open Graph ve X kartının beklediği boyut. Ünite ve konu sayısı yol.ts'ten gelir; sayılar ya da
// sitenin yazı tipleri değişirse bu betik yeniden çalıştırılır.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { TOPLAM_KONU, UNITELER } from '../src/lib/yol.ts';

const proje = fileURLToPath(new URL('..', import.meta.url));
// Yazı tipleri veri adresiyle gömülür; boş sayfadan dosya adresine erişilemez.
const f = (p) => `data:font/woff2;base64,${readFileSync(`${proje}/node_modules/${p}`).toString('base64')}`;
const METIN = {
  tr: { ust: `Levha 1 – ${TOPLAM_KONU}`, baslik: 'Yapay zekayı en temelden, adım adım öğren.', alt: `Matematikten transformer mimarisine, prompt mühendisliğine ve yapay zeka araçlarına ${UNITELER.length} ünite, ${TOPLAM_KONU} konu. Her konunun kodu yanında çalışır.`, etiket: 'kayıp', adim: 'adım' },
  en: { ust: `Plates 1 – ${TOPLAM_KONU}`, baslik: 'Learn artificial intelligence from the ground up, step by step.', alt: `From mathematics to transformers, prompt engineering and AI tools: ${UNITELER.length} units, ${TOPLAM_KONU} topics. The code runs beside every drawing.`, etiket: 'loss', adim: 'step' },
};
// Sağdaki levha: kayıp vadisinin kesiti ve gradyan inişinin adımları, sitenin işaretiyle aynı çizim
const W = 440, H = 400, ox = 220, oy = 300;
const egri = (x) => oy - 200 * Math.pow(Math.abs(x) / 190, 1.8) * (x < 0 ? 1.08 : 1);
let yol = ''; for (let x = -200; x <= 200; x += 4) yol += `${x === -200 ? 'M' : 'L'}${ox + x},${egri(x).toFixed(1)} `;
const adimlar = [-176, -112, -62, -26, 0];
const html = (dil) => {
  const m = METIN[dil];
  const toplar = adimlar.map((x, i) => {
    const son = i === adimlar.length - 1;
    return `<circle cx="${ox + x}" cy="${egri(x) - (son ? 13 : 7)}" r="${son ? 13 : 5}" fill="${son ? '#b5452f' : 'none'}" stroke="#b5452f" stroke-width="${son ? 0 : 2}" opacity="${son ? 1 : 0.35 + i * 0.1}"/>`;
  }).join('');
  const oklar = adimlar.slice(0, -1).map((x, i) => {
    const n = adimlar[i + 1];
    return `<path d="M${ox + x + 6},${egri(x) - 16} Q${ox + (x + n) / 2},${Math.min(egri(x), egri(n)) - 40} ${ox + n - 5},${egri(n) - 16}" fill="none" stroke="#4e5d55" stroke-width="1.4" stroke-dasharray="3 4"/>`;
  }).join('');
  let izgara = ''; for (let x = 20; x < W; x += 40) izgara += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#dfe4da"/>`; for (let y = 20; y < H; y += 40) izgara += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#dfe4da"/>`;
  return `<!doctype html><html lang="${dil}"><head><meta charset="utf-8"><style>
@font-face{font-family:SG;src:url(${f('@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-ext-wght-normal.woff2')}) format('woff2');font-weight:400 900}
@font-face{font-family:SG;src:url(${f('@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2')}) format('woff2');font-weight:400 900}
@font-face{font-family:MM;src:url(${f('@fontsource-variable/martian-mono/files/martian-mono-latin-ext-wght-normal.woff2')}) format('woff2');font-weight:100 800}
@font-face{font-family:MM;src:url(${f('@fontsource-variable/martian-mono/files/martian-mono-latin-wght-normal.woff2')}) format('woff2');font-weight:100 800}
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:#eaeee6;color:#22302b;font-family:SG;display:grid;grid-template-columns:1fr 480px;gap:48px;padding:64px 64px 56px 72px}
.sol{display:flex;flex-direction:column}
.marka{display:flex;align-items:center;gap:14px;font-weight:700;font-size:34px;letter-spacing:-.01em}
.marka svg{width:40px;height:40px}
.ust{font-family:MM;font-size:15px;color:#4e5d55;margin-top:56px;letter-spacing:.02em}
h1{font-size:${dil === 'tr' ? 58 : 50}px;line-height:1.04;letter-spacing:-.025em;margin:14px 0 0;font-weight:700}
p{font-size:22px;line-height:1.42;color:#4e5d55;margin:22px 0 0;max-width:30em}
.adres{margin-top:auto;font-family:MM;font-size:15px;color:#4e5d55}
.levha{background:#f4f6f1;border:2px solid #22302b;align-self:stretch;position:relative;display:flex;align-items:center;justify-content:center}
.levha .no{position:absolute;left:16px;top:12px;font-family:MM;font-size:13px;color:#4e5d55}
</style></head><body>
<div class="sol">
 <div class="marka"><svg viewBox="0 0 20 20"><path d="M1.5 5 C6 5 7 15.5 10 15.5 C13 15.5 14 5 18.5 5" fill="none" stroke="#22302b" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="12.6" r="2.6" fill="#b5452f"/></svg>Neuron 101</div>
 <div class="ust">${m.ust}</div>
 <h1>${m.baslik}</h1>
 <p>${m.alt}</p>
 <div class="adres">neuron101.miracdeprem.com</div>
</div>
<div class="levha"><span class="no">${m.etiket} · ${m.adim} 1 – 5</span>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${izgara}<path d="${yol}" fill="none" stroke="#22302b" stroke-width="3" stroke-linecap="round"/>${oklar}${toplar}</svg></div>
</body></html>`;
};
const b = await chromium.launch();
const s = await b.newPage({ viewport: { width: 1200, height: 630 } });
for (const dil of ['tr', 'en']) {
  await s.setContent(html(dil), { waitUntil: 'load' });
  await s.evaluate(() => document.fonts.ready);
  await s.screenshot({ path: `${proje}/public/paylasim-${dil}.png` });
}
await b.close();
