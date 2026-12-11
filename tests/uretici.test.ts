import { describe, expect, it } from 'vitest';
import { coz, hata, ikiliCaprazEntropi, kl, kodla, ornek, pcaKur, vaeKodla, yenidenParametrele, type Agirlik } from '@/lib/autoencoder';
import { cd1, dbnUret, gibbs, gizliOlasilik, gorunurOlasilik, ikili, serbestEnerji, type Rbm } from '@/lib/boltzmann';
import { ayir, doyanTurev, doymayanTurev, kucuk, kumeSay, uret } from '@/lib/gan';
import AE2 from '@/lib/uretici-ae2.json';
import AE16 from '@/lib/uretici-ae16.json';
import DAE from '@/lib/uretici-dae.json';
import VAE from '@/lib/uretici-vae.json';
import RBM from '@/lib/uretici-rbm.json';
import DBN from '@/lib/uretici-dbn.json';
import GU from '@/lib/uretici-gan-uretici.json';
import GA from '@/lib/uretici-gan-ayirici.json';
import DENGELI from '@/lib/uretici-duzlem-dengeli.json';
import DENGESIZ from '@/lib/uretici-duzlem-dengesiz.json';
import WGAN from '@/lib/uretici-duzlem-wgan.json';
import REF from './veri/uretici-referans.json';
import { ayni } from './referans';

// Karar kaydı 009, bölüm 5: sitenin hesapları NumPy, scikit-learn ve PyTorch ile karşılaştırılır. Referans
// scripts/uretici_referans.py ile yerelde üretilir.

const yakin = (a: readonly number[], b: readonly number[], ad: string, tol = 1e-9) => {
  expect(a.length, ad).toBe(b.length);
  a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${ad} ${i}: ${x} ve ${b[i]}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b[i]!))));
};
// Örnekler deneme kümesinin rakamlarıdır: sıra rakam * 10 + kaçıncı örnek.
const ornekOf = (i: number) => ornek(Math.floor(i / 10), i % 10);
// Verilen düzgün sayıları sırayla döndüren üreteç; liste biterse test düşer.
function liste(u: readonly number[]) {
  let k = 0;
  return () => {
    if (k >= u.length) throw new Error('düzgün sayılar bitti');
    return u[k++]!;
  };
}
const MODEL: Readonly<Record<string, Agirlik>> = { ae2: AE2.agirlik, ae16: AE16.agirlik, dae: DAE.agirlik };
const rbm: Rbm = RBM;
const ust: Rbm = DBN;

describe('autoencoder', () => {
  it.each(['ae2', 'ae16', 'dae'] as const)('%s: kod ve çıktı PyTorch ile aynı', (ad) => {
    for (const r of REF.autoencoder[ad]) {
      const x = ornekOf(r.ornek);
      const kod = kodla(MODEL[ad]!, x);
      yakin(kod, r.kod, `${ad} ${r.ornek} kod`);
      ayni(coz(MODEL[ad]!, kod), r.cikti, `${ad} ${r.ornek} çıktı`);
    }
  });

  it('gizli uzaydaki bir nokta PyTorch ile aynı çözülür', () => {
    for (const r of REF.autoencoder.coz) ayni(coz(AE2.agirlik, r.z), r.cikti, `z ${r.z.join(', ')}`);
  });

  it('PCA ile yeniden kurma scikit-learn ile aynı', () => {
    for (const r of REF.pca) {
      const p = pcaKur(ornekOf(r.ornek), r.k);
      yakin(p.z, r.z, `k ${r.k}, örnek ${r.ornek}, z`);
      ayni(p.cikti, r.cikti, `k ${r.k}, örnek ${r.ornek}, çıktı`);
    }
  });

  it('autoencoder aynı boyuttaki PCA’dan daha az hata yapar', () => {
    for (const k of [2, 16] as const) {
      const a = k === 2 ? AE2 : AE16;
      expect(a.hata).toBeLessThan(a.pcaHata);
    }
    const x = ornek(3);
    expect(hata(coz(AE16.agirlik, kodla(AE16.agirlik, x)), x)).toBeLessThan(hata(coz(AE2.agirlik, kodla(AE2.agirlik, x)), x));
  });
});

describe('varyasyonel autoencoder', () => {
  it('ortalama, log varyans, yeniden parametreleme, KL ve yeniden kurma terimi PyTorch ile aynı', () => {
    for (const r of REF.vae) {
      const x = ornekOf(r.ornek);
      const { mu, logvar } = vaeKodla(VAE.agirlik, x);
      yakin(mu, r.mu, 'mu');
      yakin(logvar, r.logvar, 'logvar');
      const z = yenidenParametrele(mu, logvar, r.eps);
      yakin(z, r.z, 'z');
      const p = coz(VAE.agirlik, z);
      ayni(p, r.cikti, 'çıktı');
      yakin([kl(mu, logvar)], [r.kl], 'KL');
      yakin([ikiliCaprazEntropi(p, x)], [r.yeniden], 'yeniden kurma');
    }
  });
});

describe('kısıtlı Boltzmann makinesi', () => {
  it('koşullu olasılıklar scikit-learn ile, serbest enerji NumPy ile aynı', () => {
    for (const r of REF.rbm.olasilik) {
      const v = ikili(ornekOf(r.ornek));
      const ph = gizliOlasilik(rbm, v);
      ayni(ph, r.gizli, 'p(h | v)');
      ayni(gorunurOlasilik(rbm, ph), r.gorunur, 'p(v | h)');
      yakin([serbestEnerji(rbm, v)], [r.serbest], 'serbest enerji');
    }
  });

  it('CD-1 adımı aynı düzgün sayılarla NumPy ile birebir aynı', () => {
    for (const r of REF.rbm.cd) {
      const s = cd1(rbm, ikili(ornekOf(r.ornek)), liste(r.u));
      expect(s.h0).toEqual(r.h0);
      ayni(s.v1, r.v1, 'v1');
      ayni(s.dW, r.dW, 'ΔW');
      ayni(s.db, r.db, 'Δb');
      ayni(s.dc, r.dc, 'Δc');
    }
  });

  it('Gibbs zinciri aynı düzgün sayılarla NumPy ile birebir aynı', () => {
    for (const r of REF.rbm.gibbs) {
      const u = liste(r.u);
      const v0 = Array.from({ length: 256 }, () => (u() < 0.5 ? 1 : 0));
      const z = gibbs(rbm, v0, r.adim, u);
      ayni(z.v, r.v, `${r.adim} adım, v`);
      ayni(z.pv, r.pv, `${r.adim} adım, p(v | h)`);
    }
  });

  it('derin inanç ağının etiket sabitlenmiş zinciri NumPy ile birebir aynı', () => {
    for (const r of REF.dbn) ayni(dbnUret(rbm, ust, r.rakam, r.adim, liste(r.u)).goruntu, r.goruntu, `rakam ${r.rakam}`);
  });
});

describe('GAN', () => {
  it('üretici ve ayırıcı PyTorch ile aynı', () => {
    for (const r of REF.gan.uretici) {
      const x = uret(GU.agirlik, r.z);
      ayni(x, r.cikti, 'üretici');
      yakin([ayir(GA.agirlik, x)], [r.ayirici], 'ayırıcı, üretilen rakam');
    }
    for (const r of REF.gan.ayirici) yakin([ayir(GA.agirlik, ornekOf(r.ornek))], [r.l], `ayırıcı, örnek ${r.ornek}`);
  });

  it('doyan ve doymayan kaybın türevi autograd ile aynı', () => {
    for (const r of REF.gan.turev) {
      const d = 1 / (1 + Math.exp(-r.l));
      yakin([doyanTurev(d), doymayanTurev(d)], [r.doyan, r.doymayan], `l ${r.l}`);
    }
  });

  it('düzlem GAN’larının son üreticisi ve ayırıcısı PyTorch ile aynı', () => {
    const son = { dengeli: DENGELI, dengesiz: DENGESIZ, wgan: WGAN } as const;
    for (const r of REF.duzlem) {
      const a = son[r.yontem as keyof typeof son].anlar.at(-1)!;
      const p = kucuk(a.G, r.z);
      yakin(p, r.nokta, `${r.yontem} nokta`);
      yakin(kucuk(a.D, p), [r.ayirici], `${r.yontem} ayırıcı`);
    }
  });

  it('kümelere düşen noktalar sayılır', () => {
    expect(kumeSay([[2, 0], [2.1, 0], [0, 2], [0, 0]], 0.2)).toEqual({ sayi: [2, 0, 1, 0, 0, 0, 0, 0], kume: 2, oran: 0.75 });
  });
});
