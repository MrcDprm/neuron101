// Ünlü evrişimli ağların katman tanımları ve her aşamanın çıktı boyutu ile parametre sayısı. Ağırlık yoktur; sayılar
// tanımdan hesaplanır. AlexNet, VGG-16 ve ResNet-18 torchvision'daki halleriyle birebir aynıdır, testler bunu
// torchvision'ın weights=None ile kurulan modelleriyle karşılaştırır.

export type Katman =
  | { tur: 'conv'; k: number; cikis: number; s?: number; p?: number; bias?: boolean }
  | { tur: 'relu' }
  | { tur: 'pool'; k: number; s?: number; p?: number; yontem: 'max' | 'ort' }
  // Girdinin boyu ne olursa olsun çıktıyı boy × boy yapan ortalama pooling, torchvision'daki AdaptiveAvgPool2d.
  | { tur: 'uyarlanir'; boy: number }
  | { tur: 'fc'; cikis: number }
  | { tur: 'bn' }
  // ResNet'in temel artık bloğu: iki 3 × 3 evrişim, iki batch normalization, gerekirse 1 × 1 kısayol evrişimi.
  | { tur: 'artik'; cikis: number; s: number };

export type Sekil = readonly [number, number, number];
export interface Asama {
  ad: string;
  katmanlar: readonly Katman[];
}
export interface Ag {
  ad: string;
  girdi: Sekil;
  asamalar: readonly Asama[];
}
export interface AsamaSonucu {
  ad: string;
  sekil: Sekil;
  parametre: number;
}

// Evrişim ve pooling çıktı boyu: girdi artı iki kat dolgu eksi çekirdek, stride'a bölünüp aşağı yuvarlanır, artı bir.
export const cikisBoyu = (n: number, k: number, s = 1, p = 0) => Math.floor((n + 2 * p - k) / s) + 1;

const conv = (k: number, cikis: number, s = 1, p = 0, bias = true): Katman => ({ tur: 'conv', k, cikis, s, p, bias });
const relu: Katman = { tur: 'relu' };
const maxp = (k: number, s = k, p = 0): Katman => ({ tur: 'pool', k, s, p, yontem: 'max' });
const fc = (cikis: number): Katman => ({ tur: 'fc', cikis });

// Bir katmanın çıktı şekli ve parametre sayısı. Tam bağlı katman girdiyi düzleştirir: c × h × w girdi.
export function katmanUygula(k: Katman, [c, h, w]: Sekil): { sekil: Sekil; parametre: number } {
  switch (k.tur) {
    case 'conv':
      return {
        sekil: [k.cikis, cikisBoyu(h, k.k, k.s, k.p), cikisBoyu(w, k.k, k.s, k.p)],
        parametre: k.k * k.k * c * k.cikis + (k.bias === false ? 0 : k.cikis),
      };
    case 'pool': {
      // PyTorch'taki gibi stride verilmezse çekirdek boyudur: 2 × 2 pooling haritayı yarıya indirir.
      const s = k.s ?? k.k;
      return { sekil: [c, cikisBoyu(h, k.k, s, k.p), cikisBoyu(w, k.k, s, k.p)], parametre: 0 };
    }
    case 'uyarlanir':
      return { sekil: [c, k.boy, k.boy], parametre: 0 };
    case 'fc':
      return { sekil: [k.cikis, 1, 1], parametre: c * h * w * k.cikis + k.cikis };
    case 'bn':
      // Ölçek ve kayma, kanal başına iki öğrenilen sayı. Hareketli ortalama ve varyans parametre değildir.
      return { sekil: [c, h, w], parametre: 2 * c };
    case 'artik': {
      const kisayol = k.s !== 1 || c !== k.cikis ? c * k.cikis + 2 * k.cikis : 0;
      const ana = 9 * c * k.cikis + 2 * k.cikis + 9 * k.cikis * k.cikis + 2 * k.cikis;
      return { sekil: [k.cikis, cikisBoyu(h, 3, k.s, 1), cikisBoyu(w, 3, k.s, 1)], parametre: ana + kisayol };
    }
    case 'relu':
      return { sekil: [c, h, w], parametre: 0 };
  }
}

export function agiHesapla(ag: Ag): AsamaSonucu[] {
  let sekil = ag.girdi;
  return ag.asamalar.map((a) => {
    let parametre = 0;
    for (const k of a.katmanlar) {
      const r = katmanUygula(k, sekil);
      sekil = r.sekil;
      parametre += r.parametre;
    }
    return { ad: a.ad, sekil, parametre };
  });
}

export const toplamParametre = (ag: Ag) => agiHesapla(ag).reduce((t, a) => t + a.parametre, 0);

// LeNet-5, LeCun ve arkadaşları, 1998. Alt örnekleme katmanları burada ortalama pooling'dir; özgün makalede her
// kanalın öğrenilen bir katsayısı ve bias'ı vardı. C3 de her kanalı bütün girdi kanallarına bağlar.
export const LENET: Ag = {
  ad: 'LeNet-5',
  girdi: [1, 32, 32],
  asamalar: [
    { ad: 'C1', katmanlar: [conv(5, 6), relu] },
    { ad: 'S2', katmanlar: [{ tur: 'pool', k: 2, s: 2, yontem: 'ort' }] },
    { ad: 'C3', katmanlar: [conv(5, 16), relu] },
    { ad: 'S4', katmanlar: [{ tur: 'pool', k: 2, s: 2, yontem: 'ort' }] },
    { ad: 'C5', katmanlar: [conv(5, 120), relu] },
    { ad: 'F6', katmanlar: [fc(84), relu] },
    { ad: 'cikis', katmanlar: [fc(10)] },
  ],
};

// AlexNet, Krizhevsky, Sutskever ve Hinton, 2012; torchvision'daki tek GPU'luk hali.
export const ALEXNET: Ag = {
  ad: 'AlexNet',
  girdi: [3, 224, 224],
  asamalar: [
    { ad: 'conv1', katmanlar: [conv(11, 64, 4, 2), relu] },
    { ad: 'pool1', katmanlar: [maxp(3, 2)] },
    { ad: 'conv2', katmanlar: [conv(5, 192, 1, 2), relu] },
    { ad: 'pool2', katmanlar: [maxp(3, 2)] },
    { ad: 'conv3', katmanlar: [conv(3, 384, 1, 1), relu] },
    { ad: 'conv4', katmanlar: [conv(3, 256, 1, 1), relu] },
    { ad: 'conv5', katmanlar: [conv(3, 256, 1, 1), relu] },
    { ad: 'pool5', katmanlar: [maxp(3, 2), { tur: 'uyarlanir', boy: 6 }] },
    { ad: 'fc6', katmanlar: [fc(4096), relu] },
    { ad: 'fc7', katmanlar: [fc(4096), relu] },
    { ad: 'fc8', katmanlar: [fc(1000)] },
  ],
};

// VGG-16, Simonyan ve Zisserman, 2014: yalnızca 3 × 3 evrişim ve 2 × 2 max pooling, beş blok.
const vggBlok = (ad: string, kanal: number, adet: number): Asama => ({
  ad,
  katmanlar: [...Array.from({ length: adet }, () => [conv(3, kanal, 1, 1), relu]).flat(), maxp(2)],
});
export const VGG16: Ag = {
  ad: 'VGG-16',
  girdi: [3, 224, 224],
  asamalar: [
    vggBlok('blok1', 64, 2),
    vggBlok('blok2', 128, 2),
    vggBlok('blok3', 256, 3),
    vggBlok('blok4', 512, 3),
    vggBlok('blok5', 512, 3),
    { ad: 'fc6', katmanlar: [{ tur: 'uyarlanir', boy: 7 }, fc(4096), relu] },
    { ad: 'fc7', katmanlar: [fc(4096), relu] },
    { ad: 'fc8', katmanlar: [fc(1000)] },
  ],
};

// ResNet-18, He ve arkadaşları, 2015: dört aşama, her birinde iki artık blok.
const artik = (cikis: number, s = 1): Katman => ({ tur: 'artik', cikis, s });
export const RESNET18: Ag = {
  ad: 'ResNet-18',
  girdi: [3, 224, 224],
  asamalar: [
    { ad: 'conv1', katmanlar: [conv(7, 64, 2, 3, false), { tur: 'bn' }, relu] },
    { ad: 'maxpool', katmanlar: [maxp(3, 2, 1)] },
    { ad: 'layer1', katmanlar: [artik(64), artik(64)] },
    { ad: 'layer2', katmanlar: [artik(128, 2), artik(128)] },
    { ad: 'layer3', katmanlar: [artik(256, 2), artik(256)] },
    { ad: 'layer4', katmanlar: [artik(512, 2), artik(512)] },
    { ad: 'avgpool', katmanlar: [{ tur: 'uyarlanir', boy: 1 }] },
    { ad: 'fc', katmanlar: [fc(1000)] },
  ],
};

export const AGLAR = { lenet: LENET, alexnet: ALEXNET, vgg16: VGG16, resnet18: RESNET18 } as const;

// Inception modülü, Szegedy ve arkadaşları, 2014. Dört kol aynı girdiye bakar, çıktıları kanal ekseninde art arda
// eklenir. daraltma kapalıysa 3 × 3 ve 5 × 5 evrişimler 1 × 1 daraltma olmadan doğrudan girdiye uygulanır.
export interface InceptionTanimi {
  girdi: number;
  bir: number;
  ucDar: number;
  uc: number;
  besDar: number;
  bes: number;
  havuz: number;
}
// GoogLeNet'in ilk modülü, 3a: 28 × 28 boyunda 192 kanallı girdi, 256 kanallı çıktı.
export const INCEPTION_3A: InceptionTanimi = { girdi: 192, bir: 64, ucDar: 96, uc: 128, besDar: 16, bes: 32, havuz: 32 };

const cp = (k: number, giris: number, cikis: number) => k * k * giris * cikis + cikis;
export function inceptionParametre(t: InceptionTanimi, daraltma = true) {
  const kollar = daraltma
    ? { bir: cp(1, t.girdi, t.bir), uc: cp(1, t.girdi, t.ucDar) + cp(3, t.ucDar, t.uc), bes: cp(1, t.girdi, t.besDar) + cp(5, t.besDar, t.bes), havuz: cp(1, t.girdi, t.havuz) }
    : { bir: cp(1, t.girdi, t.bir), uc: cp(3, t.girdi, t.uc), bes: cp(5, t.girdi, t.bes), havuz: cp(1, t.girdi, t.havuz) };
  return { ...kollar, toplam: kollar.bir + kollar.uc + kollar.bes + kollar.havuz, cikis: t.bir + t.uc + t.bes + t.havuz };
}

// VGG'nin fikri: n tane 3 × 3 evrişim üst üste, tek bir (2n + 1) × (2n + 1) evrişimle aynı alanı görür. Kanal sayısı
// c olan katmanlarda parametre sayıları, bias olmadan.
export const yiginParametre = (n: number, c: number) => ({ yigin: n * 9 * c * c, tek: (2 * n + 1) ** 2 * c * c, alan: 2 * n + 1 });
