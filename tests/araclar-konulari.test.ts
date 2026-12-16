import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { araclarOranlari, araclarVerisi } from '@/lib/araclar-konusu';

// Sitenin oranları ile özet betiğinin oranları aynı ölçülerden çıkar; karar kaydı 011, bölüm 7. Site oranları
// kayıtlı cevaplardan kendi ölçüsüyle yeniden hesaplar ve dosyadaki oranlarla karşılaştırır.
const kok = fileURLToPath(new URL('..', import.meta.url));
// Gömmeler, sohbet asistanı ve API konularının dosyaları ölçülen konuların biçiminde değildir.
const DIGER = new Set(['araclar-gomme.json', 'araclar-sohbet-asistani.json', 'araclar-api.json']);
const dosyalar = readdirSync(`${kok}src/lib`).filter((f) => /^araclar-.+\.json$/.test(f) && !DIGER.has(f));

describe.each(dosyalar)('%s', (dosya) => {
  const v = araclarVerisi(JSON.parse(readFileSync(`${kok}src/lib/${dosya}`, 'utf-8')));

  it('oranlar Python hesabıyla aynı', () => {
    const ts = araclarOranlari(v);
    expect(Object.keys(ts).sort()).toEqual(Object.keys(v.oranlar).sort());
    for (const [anahtar, o] of Object.entries(v.oranlar)) {
      expect(Object.keys(ts[anahtar]!).sort(), anahtar).toEqual(Object.keys(o).sort());
      for (const [ad, x] of Object.entries(o)) expect(ts[anahtar]![ad], `${anahtar} ${ad}`).toBeCloseTo(x ?? 0, 10);
    }
  });

  it('her bloğun metni var', () => {
    for (const t of Object.values(v.bloklar)) for (const d of Object.values(t)) for (const b of Object.values(d)) for (const [, i] of b) expect(v.metinler[i]).toBeTypeOf('string');
  });
});
