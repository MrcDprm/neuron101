import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import HARF from '@/lib/evrisimli-harfler.json';
import { C1, evrisim, girdi, goruntuler, havuzla, ileri, kafaEgit, kafaTahmin, KUCUK_ALAN, ORNEKLER, ozellik, relu, type Tensor } from '@/lib/evrisimli';
import { hesapla as transferHesapla } from '../icerik/10-evrisimli-aglar/transfer-ogrenme/konu';
import { agiHesapla, AGLAR, cikisBoyu, INCEPTION_3A, inceptionParametre, katmanUygula, toplamParametre, yiginParametre } from '@/lib/mimari';

// scripts/torch_referans.py ile yerelde PyTorch ve torchvision'dan alınan sonuçlar.
const REF = JSON.parse(readFileSync(new URL('./veri/torch-evrisimli.json', import.meta.url), 'utf8')) as { sonuc: Record<string, unknown> };
const R = REF.sonuc;

// float64 sonuçlarda üç toplam: değerler, kareleri ve sıraya göre ağırlıklı toplam.
function toplamlar(v: readonly number[]) {
  let [a, b, c] = [0, 0, 0];
  v.forEach((x, i) => {
    a += x;
    b += x * x;
    c += x * ((i % 97) + 1);
  });
  return [a, b, c];
}
function ayni(v: readonly number[], ad: string) {
  const ref = R[ad] as number[];
  toplamlar(v).forEach((x, i) => expect(Math.abs(x - ref[i]!), `${ad} ${i}: ${x} ve ${ref[i]}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(ref[i]!))));
}

describe('küçük ağın ileri yayılımı PyTorch ile aynı', () => {
  const sonuclar = ORNEKLER.map((b) => ileri(girdi(b)));
  const birlestir = (f: (s: ReturnType<typeof ileri>) => Tensor | number[]) => sonuclar.flatMap((s) => {
    const t = f(s);
    return Array.isArray(t) ? t : t.v;
  });

  it('evrişimler, pooling ve skorlar', () => {
    ayni(birlestir((s) => s.c1), 'c1');
    ayni(birlestir((s) => s.p1), 'p1');
    ayni(birlestir((s) => s.c2), 'c2');
    ayni(birlestir((s) => s.skor), 'skor');
    expect(sonuclar.map((s) => s.tahmin)).toEqual(R['tahmin']);
  });

  it('ortalama pooling, stride ve dolgu', () => {
    ayni(havuzla(relu(evrisim(girdi(ORNEKLER[0]!), C1)), 2, 'ort').v, 'ortPool');
    for (const [s, p] of [
      [1, 1],
      [2, 0],
      [2, 1],
      [3, 2],
    ] as const) {
      ayni(evrisim(girdi(ORNEKLER[0]!), C1, s, p).v, `conv_s${s}_p${p}`);
    }
  });

  it('olasılıklar toplamı 1', () => {
    for (const s of sonuclar) expect(s.olasilik.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
});

describe('çıktı boyu ve alıcı alan', () => {
  it('formül PyTorch evrişiminin ürettiği boyla aynı', () => {
    for (const [n, k, s, p, boy] of R['boylar'] as number[][]) expect(cikisBoyu(n!, k!, s, p), `${n} ${k} ${s} ${p}`).toBe(boy);
  });

  it('küçük ağda alıcı alan 3, 4 ve 8', () => {
    expect(KUCUK_ALAN).toEqual([3, 4, 8]);
  });

  it('VGG: iki 3 × 3 evrişim bir 5 × 5 ile aynı alanı daha az parametreyle görür', () => {
    expect(yiginParametre(2, 64)).toEqual({ yigin: 73728, tek: 102400, alan: 5 });
    expect(yiginParametre(3, 256)).toEqual({ yigin: 1769472, tek: 3211264, alan: 7 });
  });

  it('stride verilmeyen pooling PyTorch gibi çekirdek boyu kadar kayar', () => {
    expect(katmanUygula({ tur: 'pool', k: 2, yontem: 'max' }, [8, 14, 14]).sekil).toEqual([8, 7, 7]);
  });

  it('transfer öğrenmede donmuş ve eğitilen parametre sayısı', () => {
    // 80 + 1168 donmuş evrişim parametresi; 400 özellikten 6 harfe son katman 6 × 400 + 6.
    const h = transferHesapla({});
    expect(h.donmus).toBe(1248);
    expect(h.egitilen).toBe(2406);
  });
});

describe('mimariler torchvision ile aynı', () => {
  it.each(Object.keys(AGLAR) as (keyof typeof AGLAR)[])('%s: aşamaların şekli ve parametre sayısı', (ad) => {
    const ref = (R[ad] as [string, number[], number][]).map(([a, sekil, parametre]) => ({ ad: a, sekil, parametre }));
    expect(agiHesapla(AGLAR[ad]).map((a) => ({ ...a, sekil: [...a.sekil] }))).toEqual(ref);
  });

  it('toplam parametre', () => {
    const t = R['toplam'] as Record<string, number>;
    expect(toplamParametre(AGLAR.alexnet)).toBe(t['alexnet']);
    expect(toplamParametre(AGLAR.vgg16)).toBe(t['vgg16']);
    expect(toplamParametre(AGLAR.resnet18)).toBe(t['resnet18']);
  });

  it('Inception 3a, daraltmalı ve daraltmasız', () => {
    for (const [daraltma, ad] of [
      [true, 'inception'],
      [false, 'inceptionDaraltmasiz'],
    ] as const) {
      const ref = R[ad] as { kollar: number[]; cikis: number };
      const p = inceptionParametre(INCEPTION_3A, daraltma);
      expect([p.bir, p.uc, p.bes, p.havuz]).toEqual(ref.kollar);
      expect(p.cikis).toBe(ref.cikis);
    }
  });
});

describe('transfer öğrenmede son katman', () => {
  const havuz = goruntuler(HARF.havuz).map((b) => ozellik(girdi(b)));
  const deneme = goruntuler(HARF.deneme).map((b) => ozellik(girdi(b)));
  const sinif = HARF.harfler.length;

  it.each([1, 5, 20])('sınıf başına %i örnekle PyTorch ile aynı ağırlıklar', (n) => {
    const k = kafaEgit(havuz.slice(0, n * sinif), HARF.havuzEtiket.slice(0, n * sinif), sinif);
    const ref = R[`kafa${n}`] as { w: number[]; b: number[]; kayip: number[]; dogruluk: number };
    toplamlar(k.w).forEach((x, i) => expect(Math.abs(x - ref.w[i]!)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(ref.w[i]!))));
    k.b.forEach((x, i) => expect(x).toBeCloseTo(ref.b[i]!, 9));
    expect(k.kayip[0]).toBeCloseTo(ref.kayip[0]!, 12);
    expect(k.kayip.at(-1)).toBeCloseTo(ref.kayip[1]!, 9);
    const dogru = deneme.filter((x, i) => kafaTahmin(k, x) === HARF.denemeEtiket[i]).length / deneme.length;
    expect(dogru).toBeCloseTo(ref.dogruluk, 12);
  });
});
