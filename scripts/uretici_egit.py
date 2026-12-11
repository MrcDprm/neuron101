"""Üretici modeller ünitesinin verisi ve eğitimi. Karar kaydı 009.

Hazır veri kümesi indirilmez. Rakamlar 10. ünitenin kalem çizgisi şablonlarından 16 × 16 gri olarak çizilir ve
ızgaranın ortasına konur. Kısıtlı Boltzmann makinesi ve derin inanç ağı için pikseller 0,5 eşiğiyle siyah beyaza
çevrilir. GAN eğitim sorunları için ikinci veri, düzlemde bir çember üstüne dizilmiş 8 Gauss kümesidir.

Eğitim PyTorch'la, float64'te, tek iş parçacığında ve sabit tohumla yapılır; betik her çalıştığında aynı sayıları
verir. RBM'nin gradyanı autograd'dan gelmez, CD-1 ile NumPy'da hesaplanır. Eğitimden sonra ağırlıklar dört ondalığa
yuvarlanır; ölçümler yuvarlanmış ağırlıklarla yapılır, site de aynı ağırlıkları kullanır. Modeller:
- autoencoder, darboğazı 2 ve 16;
- gürültü giderici autoencoder, darboğaz 16;
- varyasyonel autoencoder, gizli uzay 2 boyutlu;
- kısıtlı Boltzmann makinesi, 256 görünür ve 64 gizli birim;
- derin inanç ağının üst RBM'i, etiket birimleriyle;
- rakam üreten GAN;
- düzlemde üç biçimde eğitilen küçük GAN'lar ve doyan kaybın sönen gradyanının ölçümü.

Kullanım: python scripts/uretici_egit.py [veri ae dae vae rbm dbn gan duzlem]
Gereken paketler: numpy, torch. Çıktılar: src/lib/uretici-*.json
"""

import base64
import copy
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from evrisimli_egit import N, SABLONLAR, bayta, ciz  # noqa: E402

torch.set_num_threads(1)
torch.set_default_dtype(torch.float64)
P = N * N  # piksel sayısı


def rakamlar(adet, tohum):
    """Ortalanmış 16 × 16 gri rakamlar; sırayla 0, 1, ..., 9. Değerler bayt hassasiyetindedir."""
    rng = np.random.RandomState(tohum)
    X, Y = np.zeros((adet, N, N)), np.zeros(adet, dtype=np.int64)
    for k in range(adet):
        r = k % 10
        X[k] = ciz(SABLONLAR[r][rng.randint(len(SABLONLAR[r]))], rng, ortala=True)
        Y[k] = r
    return (bayta(X) / 255.0).reshape(adet, P), Y


EGITIM_X, EGITIM_Y = rakamlar(6000, 41)
DENEME_X, DENEME_Y = rakamlar(1000, 42)
# Sahnedeki örnekler deneme kümesinden: her rakamdan ilk 10, rakam * 10 + sıra.
ORNEK = np.concatenate([np.where(DENEME_Y == r)[0][:10] for r in range(10)])


def ikili(x):
    return (x >= 0.5).astype(np.float64)


# --- Ortak ---


def yuvarla(model, basamak=4):
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.round(p * 10**basamak) / 10**basamak)
    return model


def yuvarla_np(a, basamak=4):
    return np.round(np.asarray(a, dtype=np.float64) * 10**basamak) / 10**basamak


def agirlik(model):
    return {k: [round(float(v), 4) for v in t.reshape(-1)] for k, t in model.state_dict().items()}


def liste(a, basamak=4):
    return [round(float(v), basamak) for v in np.asarray(a).reshape(-1)]


def b64(x):
    return base64.b64encode(bayta(np.clip(x, 0, 1)).tobytes()).decode()


def yaz(ad, veri):
    yol = KOK / f"src/lib/uretici-{ad}.json"
    yol.write_text(json.dumps(veri, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"  {yol.name}: {yol.stat().st_size // 1024} KB")


def tensor(x):
    return torch.tensor(np.asarray(x, dtype=np.float64))


def baslat(model, tohum):
    torch.manual_seed(tohum)
    for p in model.parameters():
        if p.dim() == 1:
            nn.init.zeros_(p)
        else:
            nn.init.kaiming_normal_(p, nonlinearity="relu")


# --- Veri ---


def pca(k):
    """Eğitim kümesinin ortalaması ve ilk k bileşeni; bileşenler satır satır, işareti ilk büyük değeri artı olacak
    biçimde sabitlenir ki sitede ve scikit-learn'de aynı çıksın."""
    ort = EGITIM_X.mean(0)
    _, _, vt = np.linalg.svd(EGITIM_X - ort, full_matrices=False)
    v = vt[:k]
    isaret = np.sign(v[np.arange(k), np.abs(v).argmax(1)])
    return ort, v * isaret[:, None]


def pca_hata(k):
    ort, v = pca(k)
    ort, v = yuvarla_np(ort), yuvarla_np(v)
    z = (DENEME_X - ort) @ v.T
    return float(((z @ v + ort - DENEME_X) ** 2).mean())


def halka(adet, rng, yaricap=2.0, sapma=0.02):
    """Çember üstündeki 8 Gauss kümesi; Metz ve diğerleri 2017."""
    k = rng.randint(8, size=adet)
    a = 2 * math.pi * k / 8
    return np.stack([yaricap * np.cos(a), yaricap * np.sin(a)], 1) + sapma * rng.randn(adet, 2), k


def veri():
    ort, v = pca(16)
    rng = np.random.RandomState(7)
    noktalar, _ = halka(256, rng)
    yaz(
        "veri",
        {
            "n": N,
            "ornekler": b64(DENEME_X[ORNEK]),
            "etiketler": [int(y) for y in DENEME_Y[ORNEK]],
            "pcaOrtalama": liste(ort),
            "pcaBilesen": liste(v),
            "pcaHata": {str(k): round(pca_hata(k), 6) for k in (2, 16)},
            "halka": liste(noktalar),
        },
    )


# --- Autoencoder ---


class AE(nn.Module):
    """256 → 32 ReLU → d → 32 ReLU → 256 sigmoid. Darboğaz doğrusaldır."""

    def __init__(self, d, gizli=32):
        super().__init__()
        self.kod1 = nn.Linear(P, gizli)
        self.kod2 = nn.Linear(gizli, d)
        self.coz1 = nn.Linear(d, gizli)
        self.coz2 = nn.Linear(gizli, P)

    def kodla(self, x):
        return self.kod2(F.relu(self.kod1(x)))

    def coz(self, z):
        return torch.sigmoid(self.coz2(F.relu(self.coz1(z))))

    def forward(self, x):
        return self.coz(self.kodla(x))


def gurultu(x, rng, tur, duzey):
    """tur 0 Gauss: x + duzey · n, 0 ile 1 arasına kırpılır. tur 1 maske: her piksel duzey olasılıkla sıfırlanır."""
    x = np.asarray(x)
    if tur == 0:
        return np.clip(x + duzey * rng.randn(*x.shape), 0, 1)
    return x * (rng.rand(*x.shape) >= duzey)


def ae_egit(d, tohum, gurultulu=False, epok=40, yigin=64, lr=0.003):
    model = AE(d)
    baslat(model, tohum)
    rng = np.random.RandomState(tohum)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    X = tensor(EGITIM_X)
    for e in range(epok):
        sira = rng.permutation(len(X))
        for k in range(0, len(X), yigin):
            idx = sira[k : k + yigin]
            hedef = X[idx]
            girdi = hedef
            if gurultulu:
                # Her örneğe ya Gauss gürültüsü ya maske, düzeyi 0 ile üst sınır arasında rastgele.
                g = np.array(EGITIM_X[idx])
                for i in range(len(idx)):
                    tur = rng.randint(2)
                    g[i] = gurultu(g[i], rng, tur, rng.uniform(0, 0.5))
                girdi = tensor(g)
            opt.zero_grad()
            F.binary_cross_entropy(model(girdi), hedef).backward()
            opt.step()
        if e == epok * 3 // 4:
            for gr in opt.param_groups:
                gr["lr"] /= 3
    return yuvarla(model)


def ae_hata(model, X=None):
    with torch.no_grad():
        X = tensor(DENEME_X if X is None else X)
        return float(((model(X) - tensor(DENEME_X)) ** 2).mean())


def ae():
    for d in (2, 16):
        t = time.time()
        model = ae_egit(d, tohum=3)
        sonuc = {"d": d, "agirlik": agirlik(model), "hata": round(ae_hata(model), 6), "pcaHata": round(pca_hata(d), 6)}
        if d == 2:
            with torch.no_grad():
                sonuc["kodlar"] = liste(model.kodla(tensor(DENEME_X[:300])))
            sonuc["kodEtiket"] = [int(y) for y in DENEME_Y[:300]]
        print(f"ae{d}: hata {sonuc['hata']}, pca {sonuc['pcaHata']}, {time.time() - t:.0f} sn")
        yaz(f"ae{d}", sonuc)


def dae():
    t = time.time()
    model = ae_egit(16, tohum=4, gurultulu=True)
    duz = ae_egit(16, tohum=3)
    rng = np.random.RandomState(11)
    tablo = {}
    for tur in (0, 1):
        for duzey in (0.1, 0.3, 0.5):
            g = np.stack([gurultu(x, rng, tur, duzey) for x in DENEME_X])
            tablo[f"{tur}-{duzey}"] = {"gurultulu": round(float(((g - DENEME_X) ** 2).mean()), 6), "duz": round(ae_hata(duz, g), 6), "giderici": round(ae_hata(model, g), 6)}
    print(f"dae: {tablo}, {time.time() - t:.0f} sn")
    yaz("dae", {"agirlik": agirlik(model), "tablo": tablo})


# --- Varyasyonel autoencoder ---


class VAE(nn.Module):
    def __init__(self, d=2, gizli=32):
        super().__init__()
        self.kod1 = nn.Linear(P, gizli)
        self.mu = nn.Linear(gizli, d)
        self.logvar = nn.Linear(gizli, d)
        self.coz1 = nn.Linear(d, gizli)
        self.coz2 = nn.Linear(gizli, P)

    def kodla(self, x):
        h = F.relu(self.kod1(x))
        return self.mu(h), self.logvar(h)

    def coz(self, z):
        return torch.sigmoid(self.coz2(F.relu(self.coz1(z))))


def vae_kayip(model, x, eps):
    mu, logvar = model.kodla(x)
    z = mu + torch.exp(0.5 * logvar) * eps
    yeniden = F.binary_cross_entropy(model.coz(z), x, reduction="none").sum(1)
    kl = -0.5 * (1 + logvar - mu**2 - logvar.exp()).sum(1)
    return yeniden.mean(), kl.mean()


def vae():
    t = time.time()
    model = VAE()
    baslat(model, 5)
    rng = np.random.RandomState(5)
    opt = torch.optim.Adam(model.parameters(), lr=0.003)
    X = tensor(EGITIM_X)
    epok = 80
    for e in range(epok):
        sira = rng.permutation(len(X))
        for k in range(0, len(X), 64):
            x = X[sira[k : k + 64]]
            yeniden, kl = vae_kayip(model, x, tensor(rng.randn(len(x), 2)))
            opt.zero_grad()
            (yeniden + kl).backward()
            opt.step()
        if e == epok * 3 // 4:
            for gr in opt.param_groups:
                gr["lr"] /= 3
    yuvarla(model)
    with torch.no_grad():
        yeniden, kl = vae_kayip(model, tensor(DENEME_X), tensor(np.random.RandomState(6).randn(len(DENEME_X), 2)))
        mu, _ = model.kodla(tensor(DENEME_X[:300]))
        hata = float(((model.coz(model.kodla(tensor(DENEME_X))[0]) - tensor(DENEME_X)) ** 2).mean())
    print(f"vae: yeniden {float(yeniden):.2f}, kl {float(kl):.2f}, hata {hata:.4f}, {time.time() - t:.0f} sn")
    yaz(
        "vae",
        {
            "agirlik": agirlik(model),
            "yeniden": round(float(yeniden), 4),
            "kl": round(float(kl), 4),
            "hata": round(hata, 6),
            "kodlar": liste(mu),
            "kodEtiket": [int(y) for y in DENEME_Y[:300]],
        },
    )


# --- Kısıtlı Boltzmann makinesi ---


def sigmoid(z):
    return 1 / (1 + np.exp(-z))


def rbm_egit(V, gizli, tohum, epok=30, yigin=20, lr=0.05, bozunma=2e-4):
    """CD-1, momentum ve ağırlık bozunmasıyla. V ikili satırlardır. W gizli × görünür, b görünür, c gizli sapma."""
    rng = np.random.RandomState(tohum)
    g = V.shape[1]
    W = 0.01 * rng.randn(gizli, g)
    p = np.clip(V.mean(0), 1e-3, 1 - 1e-3)
    b = np.log(p / (1 - p))  # görünür sapma
    c = np.zeros(gizli)  # gizli sapma
    hW, hb, hc = np.zeros_like(W), np.zeros_like(b), np.zeros_like(c)
    for e in range(epok):
        mom = 0.5 if e < 5 else 0.9
        sira = rng.permutation(len(V))
        for k in range(0, len(V), yigin):
            v0 = V[sira[k : k + yigin]]
            ph0 = sigmoid(v0 @ W.T + c)
            h0 = (rng.rand(*ph0.shape) < ph0).astype(np.float64)
            pv1 = sigmoid(h0 @ W + b)
            v1 = (rng.rand(*pv1.shape) < pv1).astype(np.float64)
            ph1 = sigmoid(v1 @ W.T + c)
            n = len(v0)
            dW = (ph0.T @ v0 - ph1.T @ v1) / n - bozunma * W
            hW = mom * hW + lr * dW
            hb = mom * hb + lr * (v0 - v1).mean(0)
            hc = mom * hc + lr * (ph0 - ph1).mean(0)
            W, b, c = W + hW, b + hb, c + hc
    return yuvarla_np(W), yuvarla_np(b), yuvarla_np(c)


def gibbs(W, b, c, v, rng, adim, sabit=None):
    """v'den başlayıp adim kez h ~ p(h|v), v ~ p(v|h). sabit, v'nin değişmeyen son sütunlarıdır."""
    for _ in range(adim):
        h = (rng.rand(len(c)) < sigmoid(W @ v + c)).astype(np.float64)
        pv = sigmoid(h @ W + b)
        yeni = (rng.rand(len(b)) < pv).astype(np.float64)
        if sabit is not None:
            yeni[-len(sabit) :] = sabit
        v = yeni
    return v, pv


def lojistik(X, Y, tohum=1, adim=600):
    """Tam toplu Adam'la çok sınıflı lojistik regresyon; deneme doğruluğu döner."""
    torch.manual_seed(tohum)
    m = nn.Linear(X[0].shape[1], 10)
    opt = torch.optim.Adam(m.parameters(), lr=0.05)
    x, y = tensor(X[0]), torch.tensor(Y[0])
    for _ in range(adim):
        opt.zero_grad()
        F.cross_entropy(m(x), y).backward()
        opt.step()
    with torch.no_grad():
        return float((m(tensor(X[1])).argmax(1) == torch.tensor(Y[1])).double().mean())


def rbm():
    t = time.time()
    V = ikili(EGITIM_X)
    W, b, c = rbm_egit(V, 64, tohum=8)
    ozellik = [sigmoid(ikili(x) @ W.T + c) for x in (EGITIM_X, DENEME_X)]
    ham = lojistik([ikili(EGITIM_X), ikili(DENEME_X)], [EGITIM_Y, DENEME_Y])
    oz = lojistik(ozellik, [EGITIM_Y, DENEME_Y])
    # Yeniden kurma hatası: bir yukarı, bir aşağı, olasılıklarla.
    D = ikili(DENEME_X)
    hata = float(((sigmoid(sigmoid(D @ W.T + c) @ W + b) - D) ** 2).mean())
    print(f"rbm: yeniden kurma {hata:.4f}, lojistik ham {ham:.3f}, rbm özellik {oz:.3f}, {time.time() - t:.0f} sn")
    yaz("rbm", {"W": liste(W), "b": liste(b), "c": liste(c), "gizli": 64, "hata": round(hata, 6), "dogrulukHam": round(ham, 4), "dogrulukOzellik": round(oz, 4)})


def dbn(gizli=64):
    """Üst RBM: görünür katmanı ilk RBM'in 64 gizli birimi ve 10 etiket birimi; etiket Hinton ve diğerleri 2006'daki
    gibi görünür katmanın parçasıdır."""
    t = time.time()
    r = json.loads((KOK / "src/lib/uretici-rbm.json").read_text(encoding="utf-8"))
    W1, c1 = np.array(r["W"]).reshape(r["gizli"], P), np.array(r["c"])
    rng = np.random.RandomState(9)
    # Üst RBM'in verisi: ilk RBM'in gizli birimlerinden örnek ve etiketin one-hot'ı.
    ph = sigmoid(ikili(EGITIM_X) @ W1.T + c1)
    H = (rng.rand(*ph.shape) < ph).astype(np.float64)
    V = np.concatenate([H, np.eye(10)[EGITIM_Y]], 1)
    W2, b2, c2 = rbm_egit(V, gizli, tohum=10, epok=40)
    print(f"dbn: {time.time() - t:.0f} sn")
    yaz("dbn", {"W": liste(W2), "b": liste(b2), "c": liste(c2), "gizli": gizli})


# --- GAN ---


class Uretici(nn.Module):
    """8 boyutlu gürültü → 64 ReLU → 256 sigmoid piksel."""

    def __init__(self, z=8, gizli=64):
        super().__init__()
        self.a = nn.Linear(z, gizli)
        self.b = nn.Linear(gizli, P)

    def forward(self, z):
        return torch.sigmoid(self.b(F.relu(self.a(z))))


class Ayirici(nn.Module):
    """256 piksel → 64 LeakyReLU → tek sayı; sigmoid'i kayıp fonksiyonunun içindedir."""

    def __init__(self, girdi=P, gizli=64):
        super().__init__()
        self.a = nn.Linear(girdi, gizli)
        self.b = nn.Linear(gizli, 1)

    def forward(self, x):
        return self.b(F.leaky_relu(self.a(x), 0.2)).squeeze(-1)


ANLAR = (0, 1, 5, 20, 60, 200)  # GAN'ın kaydedilen epokları
ORTALAMA = 0.999  # üreticinin ağırlıklarının hareketli ortalaması


def gan():
    """Doymayan üretici kaybı ve Adam. Anlar eğitilen üreticinin kendisinden alınır; sitenin oynattığı son üretici,
    ağırlıklarının eğitim boyunca hareketli ortalamasıdır. Tek tek adımlardaki gürültü böyle azalır."""
    t = time.time()
    G, D = Uretici(), Ayirici()
    baslat(G, 12)
    baslat(D, 13)
    Gort = Uretici()
    Gort.load_state_dict(G.state_dict())
    rng = np.random.RandomState(12)
    oG = torch.optim.Adam(G.parameters(), lr=2e-4, betas=(0.5, 0.999))
    oD = torch.optim.Adam(D.parameters(), lr=2e-4, betas=(0.5, 0.999))
    X = tensor(EGITIM_X)
    sabitZ = tensor(np.random.RandomState(14).randn(16, 8))
    anlar, egri = [], []
    for e in range(ANLAR[-1] + 1):
        if e in ANLAR:
            with torch.no_grad():
                anlar.append({"epok": e, "goruntu": b64(G(sabitZ).numpy())})
        if e == ANLAR[-1]:
            break
        sira = rng.permutation(len(X))
        tD = tG = 0.0
        for k in range(0, len(X), 64):
            x = X[sira[k : k + 64]]
            sahte = G(tensor(rng.randn(len(x), 8)))
            kD = F.binary_cross_entropy_with_logits(D(x), torch.ones(len(x))) + F.binary_cross_entropy_with_logits(D(sahte.detach()), torch.zeros(len(x)))
            oD.zero_grad()
            kD.backward()
            oD.step()
            kG = F.binary_cross_entropy_with_logits(D(sahte), torch.ones(len(x)))
            oG.zero_grad()
            kG.backward()
            oG.step()
            with torch.no_grad():
                for a, b in zip(Gort.parameters(), G.parameters()):
                    a.copy_(ORTALAMA * a + (1 - ORTALAMA) * b)
            tD, tG = tD + kD.item() * len(x), tG + kG.item() * len(x)
        egri.append([round(tD / len(X), 4), round(tG / len(X), 4)])
    yuvarla(Gort)
    yuvarla(D)
    with torch.no_grad():
        gercek = float(torch.sigmoid(D(tensor(DENEME_X))).mean())
        sahte = float(torch.sigmoid(D(Gort(tensor(np.random.RandomState(15).randn(1000, 8))))).mean())
    print(f"gan: D(gerçek) {gercek:.3f}, D(sahte) {sahte:.3f}, son kayıplar {egri[-1]}, {time.time() - t:.0f} sn")
    yaz("gan-uretici", {"agirlik": agirlik(Gort)})
    yaz("gan-ayirici", {"agirlik": agirlik(D), "gercek": round(gercek, 4), "sahte": round(sahte, 4)})
    yaz("gan-anlar", {"anlar": anlar, "egri": egri})


# --- Düzlem GAN'ları ---


class Kucuk(nn.Module):
    """İki gizli katmanlı, LeakyReLU'lu küçük ağ; düzlemin üreticisi ve ayırıcısı."""

    def __init__(self, girdi, cikis, gizli=32):
        super().__init__()
        self.a = nn.Linear(girdi, gizli)
        self.b = nn.Linear(gizli, gizli)
        self.c = nn.Linear(gizli, cikis)

    def forward(self, x):
        return self.c(F.leaky_relu(self.b(F.leaky_relu(self.a(x), 0.2)), 0.2))


DUZLEM_ANLAR = (0, 500, 1000, 2000, 4000, 8000)  # kaydedilen üretici adımları
# Üç eğitim: aynı ağlar, aynı veri, aynı tohum. ayirici ve uretici, bir turdaki adım sayılarıdır.
DUZLEM = {
    "dengeli": {"wgan": False, "ayirici": 1, "uretici": 1},
    "dengesiz": {"wgan": False, "ayirici": 1, "uretici": 5},
    "wgan": {"wgan": True, "ayirici": 5, "uretici": 1},
}


def kume_say(noktalar, esik=0.2):
    """Üretilen noktaların kümelere dağılımı: her nokta en yakın küme merkezine, uzaklığı eşikten küçükse."""
    a = 2 * np.pi * np.arange(8) / 8
    m = np.stack([2 * np.cos(a), 2 * np.sin(a)], 1)
    d = np.linalg.norm(noktalar[:, None] - m[None], axis=2)
    yakin = d.min(1) < esik
    return np.bincount(d.argmin(1)[yakin], minlength=8), float(yakin.mean())


def ayirici_adimi(G, D, oD, rng, wgan, yigin):
    x = tensor(halka(yigin, rng)[0])
    sahte = G(tensor(rng.randn(yigin, 2))).detach()
    if wgan:
        # Gradyan cezası: gerçek ve sahte noktaların arasındaki rastgele noktalarda puanın gradyanının boyu 1'e çekilir.
        e = tensor(rng.rand(yigin, 1))
        ara = (e * x + (1 - e) * sahte).requires_grad_(True)
        gr = torch.autograd.grad(D(ara).sum(), ara, create_graph=True)[0]
        kayip = D(sahte).mean() - D(x).mean() + 10 * ((gr.norm(dim=1) - 1) ** 2).mean()
    else:
        kayip = F.binary_cross_entropy_with_logits(D(x), torch.ones(yigin, 1)) + F.binary_cross_entropy_with_logits(D(sahte), torch.zeros(yigin, 1))
    oD.zero_grad()
    kayip.backward()
    oD.step()


def uretici_kaybi(cikti, tur):
    if tur == "wgan":
        return -cikti.mean()
    if tur == "doyan":
        # Asıl minimax: log(1 - D(G(z))) küçültülür.
        return -F.binary_cross_entropy_with_logits(cikti, torch.zeros_like(cikti))
    return F.binary_cross_entropy_with_logits(cikti, torch.ones_like(cikti))


def duzlem_egit(ayar, tohum=1, yigin=256):
    torch.manual_seed(tohum)
    rng = np.random.RandomState(tohum)
    G, D = Kucuk(2, 2), Kucuk(2, 1)
    b = (0.5, 0.9) if ayar["wgan"] else (0.5, 0.999)
    oG = torch.optim.Adam(G.parameters(), lr=1e-3, betas=b)
    oD = torch.optim.Adam(D.parameters(), lr=1e-3, betas=b)
    deneme = tensor(np.random.RandomState(99).randn(1000, 2))
    anlar = []
    for adim in range(DUZLEM_ANLAR[-1] + 1):
        if adim in DUZLEM_ANLAR:
            G2, D2 = yuvarla(copy.deepcopy(G)), yuvarla(copy.deepcopy(D))
            with torch.no_grad():
                sayi, oran = kume_say(G2(deneme).numpy())
            anlar.append({"adim": adim, "G": agirlik(G2), "D": agirlik(D2), "kume": int((sayi >= 10).sum()), "oran": round(oran, 4)})
        if adim == DUZLEM_ANLAR[-1]:
            break
        for _ in range(ayar["ayirici"]):
            ayirici_adimi(G, D, oD, rng, ayar["wgan"], yigin)
        for _ in range(ayar["uretici"]):
            kayip = uretici_kaybi(D(G(tensor(rng.randn(yigin, 2)))), "wgan" if ayar["wgan"] else "doymayan")
            oG.zero_grad()
            kayip.backward()
            oG.step()
    return anlar


def sonme(tohum=1, on=2000, yigin=256):
    """Ayırıcı, üretici hiç eğitilmeden önce on adım eğitilir. Sonra iki üretici kaybının gradyanının boyu, aynı
    örneklerde ölçülür; Arjovsky ve Bottou 2017'deki deneyin sade hali."""
    torch.manual_seed(tohum)
    rng = np.random.RandomState(tohum)
    G, D = Kucuk(2, 2), Kucuk(2, 1)
    oD = torch.optim.Adam(D.parameters(), lr=1e-3, betas=(0.5, 0.999))
    for _ in range(on):
        ayirici_adimi(G, D, oD, rng, False, yigin)
    z = tensor(rng.randn(yigin, 2))
    sonuc = {"adim": on}
    for tur in ("doyan", "doymayan"):
        G.zero_grad()
        cikti = D(G(z))
        uretici_kaybi(cikti, tur).backward()
        sonuc[tur] = round(float(sum(p.grad.norm() ** 2 for p in G.parameters()) ** 0.5), 6)
    sonuc["D"] = round(torch.sigmoid(cikti.detach()).mean().item(), 6)
    return sonuc


def duzlem():
    for ad, ayar in DUZLEM.items():
        t = time.time()
        anlar = duzlem_egit(ayar)
        print(f"düzlem {ad}: " + " ".join(f"{a['adim']}:{a['kume']}/{a['oran']:.2f}" for a in anlar) + f" ({time.time() - t:.0f} sn)")
        yaz(f"duzlem-{ad}", {"ayar": ayar, "anlar": anlar})
    s = sonme()
    print(f"sönme: {s}")
    yaz("duzlem-sonme", s)


ISLER = {"veri": veri, "ae": ae, "dae": dae, "vae": vae, "rbm": rbm, "dbn": dbn, "gan": gan, "duzlem": duzlem}

if __name__ == "__main__":
    for ad in sys.argv[1:] or list(ISLER):
        ISLER[ad]()
