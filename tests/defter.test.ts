import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { YAZILMIS } from '@/lib/katalog';

// Her konunun defteri Python ile çalıştırılır; beklenen hücresinin sayıları sitedeki hesapla karşılaştırılır.
// Colab'da çalışan kod ile sitede görünen sayılar böylece hep aynı kalır.
const PYTHON = process.env['PYTHON'] ?? 'python';
const kok = fileURLToPath(new URL('..', import.meta.url));
const TOLERANS = 1e-9;
// CI makinesinde NumPy, PyTorch gibi kütüphaneler kurulu değildir; çalıştırıcı kütüphane hücrelerini atlar.
// Yerelde kurulu olsalar bile engellenir: kütüphane etiketi unutulmuş bir hücre burada da CI'daki gibi düşer.
const KUTUPHANESIZ = [
  'import runpy, sys',
  "for m in ('numpy', 'torch', 'sklearn', 'pandas', 'networkx', 'cv2', 'torchvision'): sys.modules[m] = None",
  'sys.argv = sys.argv[1:]',
  "runpy.run_path(sys.argv[0], run_name='__main__')",
].join('\n');

function yakin(a: unknown, b: unknown, yol = ''): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= TOLERANS * Math.max(1, Math.abs(b)) ? [] : [`${yol}: ${a} ve ${b}`];
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return [`${yol}: uzunluk ${a.length} ve ${b.length}`];
    return a.flatMap((v, i) => yakin(v, b[i], `${yol}/${i}`));
  }
  return Object.is(a, b) ? [] : [`${yol}: ${String(a)} ve ${String(b)}`];
}

describe.each(YAZILMIS.map((y) => [y.yol, y] as const))('%s defteri', (_, { klasor, konu }) => {
  const defter = `${kok}icerik/${klasor}/defter.ipynb`;

  it('defter var ve Python ile hatasız çalışıyor', () => {
    expect(existsSync(defter), defter).toBe(true);
  });

  it('beklenen sayılar sitedeki hesapla aynı', () => {
    const sonuc = spawnSync(PYTHON, ['-I', '-c', KUTUPHANESIZ, `${kok}scripts/defter_calistir.py`, defter], { encoding: 'utf8' });
    expect(sonuc.error, `${PYTHON} çalıştırılamadı`).toBeUndefined();
    expect(sonuc.status, sonuc.stderr).toBe(0);
    const ornekler = JSON.parse(sonuc.stdout) as { girdi: Record<string, number>; sonuc: unknown }[];
    expect(ornekler.length).toBeGreaterThan(0);
    for (const o of ornekler) expect(yakin(konu.defter.hesapla(o.girdi), o.sonuc), JSON.stringify(o.girdi)).toEqual([]);
  });
});
