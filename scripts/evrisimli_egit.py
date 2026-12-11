"""Evrişimli ağlar ünitesinin verisi ve eğitimi. Sitedeki ağırlıkları, örnekleri ve deney sonuçlarını bu betik üretir.

Hazır veri kümesi indirilmez. Rakamlar 5. ünitenin kalem çizgisi şablonlarından, harfler aynı yolla yazılan altı
şablondan çizilir. Görüntü 16 × 16 ve gridir: pikselin değeri, merkezinin kalem çizgisine uzaklığından gelir.
Rakam ortalanmaz, ızgaranın herhangi bir yerine düşer.

Eğitim PyTorch'la, float64'te, tek iş parçacığında ve sabit tohumla yapılır; betik her çalıştığında aynı sayıları
verir. Ana ağ: 3 × 3 evrişim 8 kanal, ReLU, 2 × 2 max pooling, 3 × 3 evrişim 16 kanal, ReLU, 400'den 10'a tam
bağlı katman. Deneyler: aynı veride tam bağlı ağ, veri artırmalı ve artırmasız eğitim, harflerde sıfırdan eğitim,
düz ve artık bağlantılı derin ağ.

Kullanım: python scripts/evrisimli_egit.py
Gereken paketler: numpy, torch.
Çıktılar: src/lib/evrisimli-veri.json, src/lib/evrisimli-harfler.json
"""

import base64
import json
import math
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
from rakam_egit import SABLONLAR, yay  # noqa: E402

torch.set_num_threads(1)
torch.set_default_dtype(torch.float64)
N = 16
HARFLER = "AEHLTX"

# Harf şablonları: birim karede kalem çizgileri, y aşağı.
HARF_SABLON = {
    "A": [[[(0.15, 0.9), (0.5, 0.1), (0.85, 0.9)], [(0.3, 0.6), (0.7, 0.6)]]],
    "E": [[[(0.78, 0.1), (0.25, 0.1), (0.25, 0.9), (0.78, 0.9)], [(0.25, 0.5), (0.68, 0.5)]]],
    "H": [[[(0.22, 0.1), (0.22, 0.9)], [(0.78, 0.1), (0.78, 0.9)], [(0.22, 0.5), (0.78, 0.5)]]],
    "L": [[[(0.28, 0.1), (0.28, 0.9), (0.8, 0.9)]]],
    "T": [[[(0.15, 0.1), (0.85, 0.1)], [(0.5, 0.1), (0.5, 0.9)]]],
    "X": [[[(0.2, 0.1), (0.8, 0.9)], [(0.8, 0.1), (0.2, 0.9)]]],
}

MERKEZ = np.stack(np.meshgrid(np.arange(N) + 0.5, np.arange(N) + 0.5), -1).reshape(-1, 2)


def ciz(cizgiler, rng, aci_derece=14.0, aci=None, ortala=False):
    """Bir yazılışı 16 × 16 ızgaraya rastgele dönüşümle çizer; 0-1 arası gri değerler döndürür.
    aci verilirse dönme açısı rastgele değil odur. ortala ise şeklin kutusu ızgaranın ortasına konur."""
    a = math.radians(rng.uniform(-aci_derece, aci_derece) if aci is None else aci)
    kayma = rng.uniform(-0.2, 0.2)
    sx = rng.uniform(0.75, 1.05)
    boy = rng.uniform(9, 13)
    kalin = rng.uniform(0.45, 0.95)
    parcalar = []
    for cizgi in cizgiler:
        p = []
        for x, y in cizgi:
            x, y = x - 0.5 + rng.uniform(-0.03, 0.03), y - 0.5 + rng.uniform(-0.03, 0.03)
            x = x * sx + kayma * y
            p.append((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)))
        parcalar.append(np.array(p) * boy)
    # Döndürülmüş şeklin kutusu ızgaraya sığacak biçimde rastgele bir yere konur.
    hepsi = np.concatenate(parcalar)
    lo, hi = hepsi.min(0) - kalin, hepsi.max(0) + kalin
    bos = np.maximum(0, N - (hi - lo))
    kay = N / 2 - (lo + hi) / 2 if ortala else np.array([rng.uniform(0, bos[0]), rng.uniform(0, bos[1])]) - lo
    d = np.full(N * N, np.inf)
    for p in parcalar:
        p = p + kay
        for (x0, y0), (x1, y1) in zip(p, p[1:]):
            dx, dy = x1 - x0, y1 - y0
            uz = dx * dx + dy * dy
            t = np.zeros(N * N) if uz == 0 else np.clip(((MERKEZ[:, 0] - x0) * dx + (MERKEZ[:, 1] - y0) * dy) / uz, 0, 1)
            d = np.minimum(d, np.hypot(MERKEZ[:, 0] - x0 - t * dx, MERKEZ[:, 1] - y0 - t * dy))
    return np.clip(kalin + 0.5 - d, 0, 1).reshape(N, N)


def bayta(x):
    """0-1 arası görüntü 0-255 tamsayıya; site ve defterler bu baytları kullanır."""
    return np.round(np.asarray(x) * 255).astype(np.uint8)


def rakamlar(adet, tohum, **ek):
    rng = np.random.RandomState(tohum)
    X, Y = np.zeros((adet, N, N)), np.zeros(adet, dtype=np.int64)
    for k in range(adet):
        r = k % 10
        X[k] = ciz(SABLONLAR[r][rng.randint(len(SABLONLAR[r]))], rng, **ek)
        Y[k] = r
    # Eğitimde de bayt hassasiyeti kullanılır ki site aynı girdiyi görsün.
    return bayta(X) / 255.0, Y


def harfler(adet, tohum):
    rng = np.random.RandomState(tohum)
    X, Y = np.zeros((adet, N, N)), np.zeros(adet, dtype=np.int64)
    for k in range(adet):
        h = k % len(HARFLER)
        X[k] = ciz(HARF_SABLON[HARFLER[h]][0], rng)
        Y[k] = h
    return bayta(X) / 255.0, Y


class Kucuk(nn.Module):
    """Ana ağ: conv 3 × 3 × 8, ReLU, max pooling 2, conv 3 × 3 × 16, ReLU, tam bağlı 400 → sınıf."""

    def __init__(self, sinif=10):
        super().__init__()
        self.c1 = nn.Conv2d(1, 8, 3)
        self.c2 = nn.Conv2d(8, 16, 3)
        self.fc = nn.Linear(400, sinif)

    def ozellik(self, x):
        return F.relu(self.c2(F.max_pool2d(F.relu(self.c1(x)), 2))).flatten(1)

    def forward(self, x):
        return self.fc(self.ozellik(x))


class TamBagli(nn.Module):
    """5. ünitenin ağının 16 × 16 hali: 256 girdi, 32 ReLU gizli nöron, 10 çıktı."""

    def __init__(self):
        super().__init__()
        self.a = nn.Linear(256, 32)
        self.b = nn.Linear(32, 10)

    def forward(self, x):
        return self.b(F.relu(self.a(x.flatten(1))))


def dondur(x, rng, derece):
    """Veri artırma: her görüntü rastgele bir açıyla döndürülür, çift doğrusal ara değerle."""
    a = torch.tensor(rng.uniform(-derece, derece, len(x)) * math.pi / 180)
    c, s = torch.cos(a), torch.sin(a)
    theta = torch.stack([torch.stack([c, -s, torch.zeros_like(a)], 1), torch.stack([s, c, torch.zeros_like(a)], 1)], 1)
    izgara = F.affine_grid(theta, list(x.shape), align_corners=False)
    return F.grid_sample(x, izgara, mode="bilinear", padding_mode="zeros", align_corners=False)


def egit(model, X, Y, tohum, epok=12, yigin=64, lr=0.005, artirma=0.0):
    torch.manual_seed(tohum)
    rng = np.random.RandomState(tohum)
    for p in model.parameters():
        if p.dim() == 1:
            nn.init.zeros_(p)
        else:
            nn.init.kaiming_normal_(p, nonlinearity="relu")
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    Xt, Yt = torch.tensor(X).unsqueeze(1), torch.tensor(Y)
    for e in range(epok):
        sira = rng.permutation(len(X))
        for k in range(0, len(X), yigin):
            idx = torch.tensor(sira[k : k + yigin])
            x = Xt[idx]
            if artirma:
                x = dondur(x, rng, artirma)
            opt.zero_grad()
            F.cross_entropy(model(x), Yt[idx]).backward()
            opt.step()
        if e == epok // 2:
            for g in opt.param_groups:
                g["lr"] /= 3
    return model


def yuvarla(model, basamak=4):
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.round(p * 10**basamak) / 10**basamak)
    return model


def dogruluk(model, X, Y):
    with torch.no_grad():
        return float((model(torch.tensor(X).unsqueeze(1)).argmax(1) == torch.tensor(Y)).double().mean())


def liste(t, basamak=4):
    return [round(float(v), basamak) for v in t.detach().reshape(-1)]


def b64(x):
    return base64.b64encode(bayta(x).tobytes()).decode()


# --- ResNet deneyi: düz ve artık bağlantılı derin ağ ---


class Derin(nn.Module):
    """Giriş evrişimi, katman sayısı kadar 3 × 3 evrişim, genel ortalama pooling ve tam bağlı katman. artik ise her
    iki evrişim bir artık bloktur: çıktı, bloğun hesabı artı girdisi."""

    def __init__(self, katman, artik, genislik=8):
        super().__init__()
        self.artik = artik
        self.giris = nn.Conv2d(1, genislik, 3, padding=1)
        self.convlar = nn.ModuleList(nn.Conv2d(genislik, genislik, 3, padding=1) for _ in range(katman))
        self.fc = nn.Linear(genislik, 10)

    def forward(self, x):
        h = F.relu(self.giris(x))
        for i in range(0, len(self.convlar), 2):
            if self.artik:
                h = F.relu(h + self.convlar[i + 1](F.relu(self.convlar[i](h))))
            else:
                h = F.relu(self.convlar[i + 1](F.relu(self.convlar[i](h))))
        return self.fc(h.mean((2, 3)))


def derin_deney(X, Y, katman, artik, tohum=5, adim=600, yigin=32, lr=0.001):
    torch.manual_seed(tohum)
    rng = np.random.RandomState(tohum)
    m = Derin(katman, artik)
    for c in [m.giris, *m.convlar]:
        nn.init.kaiming_normal_(c.weight, nonlinearity="relu")
        nn.init.zeros_(c.bias)
    if artik:
        # Bloğun ikinci evrişimi küçük başlar: blok başta girdisini neredeyse olduğu gibi geçirir ve 20 blok üst üste
        # binince sinyal patlamaz. Batch norm'suz artık ağların bilinen başlatma yoludur.
        with torch.no_grad():
            for c in m.convlar[1::2]:
                c.weight.mul_(0.1)
    nn.init.zeros_(m.fc.bias)
    opt = torch.optim.Adam(m.parameters(), lr=lr)
    Xt, Yt = torch.tensor(X).unsqueeze(1), torch.tensor(Y)
    kayip, gradyan = [], []
    ortalama = 0.0
    for t in range(adim):
        idx = torch.tensor(rng.randint(0, len(X), yigin))
        opt.zero_grad()
        l = F.cross_entropy(m(Xt[idx]), Yt[idx])
        l.backward()
        if t == 0:
            # İlk adımda katman başına gradyan büyüklüğü: girişe yakın katmana ne kadar sinyal ulaşıyor.
            gradyan = [round(float(c.weight.grad.norm()), 5) for c in [m.giris, *m.convlar]]
        opt.step()
        ortalama += float(l.detach())
        if (t + 1) % 10 == 0:
            kayip.append(round(ortalama / 10, 4))
            ortalama = 0.0
    return {"kayip": kayip, "gradyan": gradyan}


if __name__ == "__main__":
    X, Y = rakamlar(20000, 1)
    Xd, Yd = rakamlar(2000, 2)

    ana = yuvarla(egit(Kucuk(), X, Y, tohum=0))
    tam = yuvarla(egit(TamBagli(), X, Y, tohum=0))
    print("evrişimli", dogruluk(ana, Xd, Yd), "tam bağlı", dogruluk(tam, Xd, Yd))

    # Veri artırma: az dönmüş rakamlarla eğitim, döndürülmüş rakamlarla deneme.
    Xa, Ya = rakamlar(20000, 3, aci_derece=5)
    duz = yuvarla(egit(Kucuk(), Xa, Ya, tohum=0))
    artirmali = yuvarla(egit(Kucuk(), Xa, Ya, tohum=0, artirma=35))
    acilar = list(range(-40, 41, 10))
    aci_dogruluk = {"artirmasiz": [], "artirmali": []}
    for a in acilar:
        Xr, Yr = rakamlar(500, 100 + a, aci=a)
        aci_dogruluk["artirmasiz"].append(round(dogruluk(duz, Xr, Yr), 4))
        aci_dogruluk["artirmali"].append(round(dogruluk(artirmali, Xr, Yr), 4))
    print("açıya göre", aci_dogruluk)

    # Transfer öğrenme: harf havuzu ve deneme harfleri; sıfırdan eğitim yalnızca betikte.
    Hh, Yh = harfler(20 * len(HARFLER), 11)
    Hd, Yhd = harfler(20 * len(HARFLER), 12)
    ornek_sayilari = [1, 2, 5, 10, 20]
    sifirdan = []
    for n in ornek_sayilari:
        idx = [i for i in range(len(Hh)) if i // len(HARFLER) < n]
        m = yuvarla(egit(Kucuk(len(HARFLER)), Hh[idx], Yh[idx], tohum=0, epok=60, yigin=16))
        sifirdan.append(round(dogruluk(m, Hd, Yhd), 4))
    print("harflerde sıfırdan", sifirdan)

    # ResNet: 4000 rakamda kısa eğitim.
    derin = {}
    for katman in [6, 12, 20, 40]:
        for artik in [False, True]:
            derin[f"{'artik' if artik else 'duz'}{katman}"] = derin_deney(X[:4000], Y[:4000], katman, artik)
    print({k: (v["kayip"][0], v["kayip"][-1]) for k, v in derin.items()})

    # Örnekler: deneme kümesinden her rakamdan 10 tane, rakam sırasıyla.
    ornek_idx = [i for r in range(10) for i in [j for j in range(len(Yd)) if Yd[j] == r][:10]]
    agirlik = lambda m: {k: liste(v) for k, v in m.state_dict().items()}  # noqa: E731
    veri = {
        "n": N,
        "ana": agirlik(ana),
        "anaDogruluk": round(dogruluk(ana, Xd, Yd), 4),
        "tamBagliDogruluk": round(dogruluk(tam, Xd, Yd), 4),
        "tamBagliParametre": sum(p.numel() for p in tam.parameters()),
        "ornekler": b64(Xd[ornek_idx]),
        "acilar": acilar,
        "aciDogruluk": aci_dogruluk,
        "derin": derin,
    }
    (KOK / "src/lib/evrisimli-veri.json").write_text(json.dumps(veri, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    harf = {
        "harfler": HARFLER,
        "havuz": b64(Hh),
        "havuzEtiket": Yh.tolist(),
        "deneme": b64(Hd),
        "denemeEtiket": Yhd.tolist(),
        "ornekSayilari": ornek_sayilari,
        "sifirdan": sifirdan,
    }
    (KOK / "src/lib/evrisimli-harfler.json").write_text(json.dumps(harf, separators=(",", ":")) + "\n", encoding="utf-8")
