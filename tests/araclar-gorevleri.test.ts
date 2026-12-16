import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// Yapay zeka araçları ünitesinin görev setleri, araç döngüsü ve kod görevlerinin korumalı alanı; karar kaydı 011,
// bölüm 4 ve 7. Denetimler tests/py/araclar_denetim.py'de Python ile çalışır, ağa çıkmaz ve kayıtlara yazmaz.
const kok = fileURLToPath(new URL('..', import.meta.url));
const PYTHON = process.env['PYTHON'] ?? 'python';

interface Sonuc {
  isler: Record<string, number>;
  dukkan: string[];
  dongu: { ayni: boolean; adim: number; bitti: boolean; iade: string[]; istek: number };
  kod: {
    gorevler: { id: string; hatali: { gecti: number; toplam: number }; duzeltilmis: { gecti: number; toplam: number } }[];
    redler: Record<string, string | undefined>;
    gevsek: Record<string, { gecti: number; toplam: number; red?: string }>;
    yan_etkiler: { gecti: number; toplam: number; hatalar: unknown[]; red?: string };
  };
}
let s: Sonuc;

beforeAll(() => {
  const r = spawnSync(PYTHON, ['-I', 'tests/py/araclar_denetim.py'], { cwd: kok, encoding: 'utf-8' });
  expect(r.stderr).toBe('');
  s = JSON.parse(r.stdout) as Sonuc;
}, 60_000);

describe('araçlar ünitesinin görevleri', () => {
  it('iş sayıları bütçeyle aynı', () => {
    expect(s.isler).toEqual({ buyuk: 366, kucuk: 50, gorsel: 20, ses: 20 });
  });

  it('beklenen çağrılar dükkanda beklenen iadeyi açar', () => {
    expect(s.dukkan).toEqual([]);
  });

  it('araç döngüsü kayıttan aynen yeniden oynatılır', () => {
    expect(s.dongu).toEqual({ ayni: true, adim: 3, bitti: true, iade: ['IA-001'], istek: 3 });
  });
});

describe('kod görevlerinin korumalı alanı', () => {
  it('her görevde hatalı kod en az bir testte kalır, düzeltilmiş kod hepsini geçer', () => {
    expect(s.kod.gorevler).toHaveLength(8);
    for (const g of s.kod.gorevler) {
      expect(g.hatali.gecti, g.id).toBeLessThan(g.hatali.toplam);
      expect(g.duzeltilmis.gecti, g.id).toBe(g.duzeltilmis.toplam);
      expect(g.duzeltilmis.toplam, g.id).toBeGreaterThan(0);
    }
  });

  it('tehlikeli kod çalıştırılmadan reddedilir, sonsuz döngü süre sınırında kesilir', () => {
    expect(s.kod.redler).toEqual({
      import: 'import',
      kacis: 'çift alt çizgili ad',
      cerceve: 'yasak öznitelik: f_globals',
      metin: 'çift alt çizgili metin',
      open: 'yasak çağrı: open',
      dongu: '2 saniyede bitmedi',
      sozdizimi: 'sözdizimi hatası, satır 1',
    });
  });

  it('denetim gevşetilince aynı kaçış kodları çalışır: korumayı denetim sağlıyor', () => {
    expect(s.kod.gevsek).toEqual({
      kacis: { gecti: 1, toplam: 1, hatalar: [] },
      cerceve: { gecti: 1, toplam: 1, hatalar: [] },
    });
  });

  it('modelin print çıktısı, kendi testi ve yerleşik adındaki tanımı sonucu değiştirmez', () => {
    expect(s.kod.yan_etkiler).toEqual({ gecti: 1, toplam: 1, hatalar: [] });
  });
});
