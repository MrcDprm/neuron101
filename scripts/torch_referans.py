"""10. ünitenin testleri için PyTorch ve torchvision'ın sonuçlarını üretir: tests/veri/torch-evrisimli.json.

Site PyTorch'u çalıştıramaz; testler sitedeki hesabı bu dosyadaki sayılarla karşılaştırır. float64 sonuçlar için üç
toplam saklanır: değerlerin toplamı, karelerinin toplamı ve sıraya göre ağırlıklı toplamı. Mimarilerde her aşamanın
çıktı şekli ve parametre sayısı saklanır; torchvision modelleri weights=None ile kurulur, ağırlık indirilmez.

Kullanım: python scripts/torch_referans.py
Gereken paketler: numpy, torch, torchvision.
"""

import base64
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision

torch.set_default_dtype(torch.float64)
torch.set_num_threads(1)
KOK = Path(__file__).resolve().parent.parent
VERI = json.loads((KOK / "src/lib/evrisimli-veri.json").read_text(encoding="utf-8"))
HARF = json.loads((KOK / "src/lib/evrisimli-harfler.json").read_text(encoding="utf-8"))
N = VERI["n"]


def goruntuler(b64):
    return np.frombuffer(base64.b64decode(b64), np.uint8).reshape(-1, 1, N, N).astype(np.float64) / 255


def toplamlar(a):
    v = np.asarray(a.detach() if torch.is_tensor(a) else a, np.float64).ravel()
    w = (np.arange(v.size) % 97) + 1
    return [float(v.sum()), float((v * v).sum()), float((v * w).sum())]


A = {k: torch.tensor(v) for k, v in VERI["ana"].items()}
w1, b1 = A["c1.weight"].reshape(8, 1, 3, 3), A["c1.bias"]
w2, b2 = A["c2.weight"].reshape(16, 8, 3, 3), A["c2.bias"]
wf, bf = A["fc.weight"].reshape(10, 400), A["fc.bias"]


def ileri(x):
    c1 = F.conv2d(x, w1, b1)
    p1 = F.max_pool2d(F.relu(c1), 2)
    c2 = F.conv2d(p1, w2, b2)
    skor = F.linear(F.relu(c2).flatten(1), wf, bf)
    return c1, p1, c2, skor


r = {}
ornek = torch.tensor(goruntuler(VERI["ornekler"]))
c1, p1, c2, skor = ileri(ornek)
r["c1"], r["p1"], r["c2"], r["skor"] = toplamlar(c1), toplamlar(p1), toplamlar(c2), toplamlar(skor)
r["tahmin"] = skor.argmax(1).tolist()
r["ornekDogruluk"] = float((skor.argmax(1) == torch.arange(10).repeat_interleave(10)).double().mean())

# Ortalama pooling ve stride ile dolgulu evrişim: ilk örneğin c1 haritalarında.
r["ortPool"] = toplamlar(F.avg_pool2d(F.relu(c1[:1]), 2))
for s, p in ((1, 1), (2, 0), (2, 1), (3, 2)):
    r[f"conv_s{s}_p{p}"] = toplamlar(F.conv2d(ornek[:1], w1, b1, stride=s, padding=p))

# Çıktı boyu: PyTorch'un evrişim katmanının ürettiği boy.
boylar = []
for n in (5, 7, 8, 16, 28, 32):
    for k in (1, 2, 3, 5, 7):
        for s in (1, 2, 3):
            for p in (0, 1, 2, 3):
                if k > n + 2 * p or p > k // 2 + 1:
                    continue
                boylar.append([n, k, s, p, F.conv2d(torch.zeros(1, 1, n, n), torch.zeros(1, 1, k, k), stride=s, padding=p).shape[-1]])
r["boylar"] = boylar


# Mimariler: her aşamanın çıktı şekli ve parametre sayısı.
def asamalar(girdi, parcalar):
    x = torch.zeros(1, *girdi)
    sonuc = []
    for ad, modul in parcalar:
        with torch.no_grad():
            x = modul(x)
        sonuc.append([ad, list(x.shape[1:]) if x.dim() == 4 else [x.shape[1], 1, 1], sum(p.numel() for p in modul.parameters())])
    return sonuc


def dizi(*m):
    return nn.Sequential(*m)


lenet = [
    ("C1", dizi(nn.Conv2d(1, 6, 5), nn.ReLU())),
    ("S2", nn.AvgPool2d(2)),
    ("C3", dizi(nn.Conv2d(6, 16, 5), nn.ReLU())),
    ("S4", nn.AvgPool2d(2)),
    ("C5", dizi(nn.Conv2d(16, 120, 5), nn.ReLU())),
    ("F6", dizi(nn.Flatten(), nn.Linear(120, 84), nn.ReLU())),
    ("cikis", nn.Linear(84, 10)),
]
r["lenet"] = asamalar((1, 32, 32), lenet)

alex = torchvision.models.alexnet(weights=None)
f, c = alex.features, alex.classifier
r["alexnet"] = asamalar(
    (3, 224, 224),
    [
        ("conv1", f[0:2]), ("pool1", f[2]), ("conv2", f[3:5]), ("pool2", f[5]), ("conv3", f[6:8]), ("conv4", f[8:10]),
        ("conv5", f[10:12]), ("pool5", dizi(f[12], alex.avgpool)), ("fc6", dizi(nn.Flatten(), *c[0:3])), ("fc7", c[3:6]), ("fc8", c[6]),
    ],
)

vgg = torchvision.models.vgg16(weights=None)
f, c = vgg.features, vgg.classifier
r["vgg16"] = asamalar(
    (3, 224, 224),
    [
        ("blok1", f[0:5]), ("blok2", f[5:10]), ("blok3", f[10:17]), ("blok4", f[17:24]), ("blok5", f[24:31]),
        ("fc6", dizi(vgg.avgpool, nn.Flatten(), *c[0:3])), ("fc7", c[3:6]), ("fc8", c[6]),
    ],
)

res = torchvision.models.resnet18(weights=None)
r["resnet18"] = asamalar(
    (3, 224, 224),
    [
        ("conv1", dizi(res.conv1, res.bn1, res.relu)), ("maxpool", res.maxpool), ("layer1", res.layer1), ("layer2", res.layer2),
        ("layer3", res.layer3), ("layer4", res.layer4), ("avgpool", res.avgpool), ("fc", dizi(nn.Flatten(), res.fc)),
    ],
)
r["toplam"] = {ad: sum(p.numel() for p in m.parameters()) for ad, m in (("alexnet", alex), ("vgg16", vgg), ("resnet18", res))}


# Inception 3a: makaledeki hali, 1 × 1 daraltmalı ve daraltmasız.
def inception(daraltma):
    if daraltma:
        kollar = [nn.Conv2d(192, 64, 1), dizi(nn.Conv2d(192, 96, 1), nn.Conv2d(96, 128, 3, padding=1)), dizi(nn.Conv2d(192, 16, 1), nn.Conv2d(16, 32, 5, padding=2)), dizi(nn.MaxPool2d(3, 1, 1), nn.Conv2d(192, 32, 1))]
    else:
        kollar = [nn.Conv2d(192, 64, 1), nn.Conv2d(192, 128, 3, padding=1), nn.Conv2d(192, 32, 5, padding=2), dizi(nn.MaxPool2d(3, 1, 1), nn.Conv2d(192, 32, 1))]
    x = torch.zeros(1, 192, 28, 28)
    return {"kollar": [sum(p.numel() for p in k.parameters()) for k in kollar], "cikis": int(torch.cat([k(x) for k in kollar], 1).shape[1])}


r["inception"] = inception(True)
r["inceptionDaraltmasiz"] = inception(False)

# Transfer öğrenme: donmuş özelliklerde son katman, sıfırdan başlayan tam toplu gradyan inişiyle.
havuz = torch.tensor(goruntuler(HARF["havuz"]))
etiket = torch.tensor(HARF["havuzEtiket"])
sinif = len(HARF["harfler"])
ozellik = lambda x: F.relu(F.conv2d(F.max_pool2d(F.relu(F.conv2d(x, w1, b1)), 2), w2, b2)).flatten(1)  # noqa: E731
for n in (1, 5, 20):
    idx = torch.arange(n * sinif)
    X, y = ozellik(havuz[idx]), etiket[idx]
    w = torch.zeros(sinif, 400, requires_grad=True)
    b = torch.zeros(sinif, requires_grad=True)
    kayip = []
    for _ in range(150):
        l = F.cross_entropy(F.linear(X, w, b), y)
        kayip.append(float(l))
        gw, gb = torch.autograd.grad(l, (w, b))
        with torch.no_grad():
            w -= 0.05 * gw
            b -= 0.05 * gb
    deneme = ozellik(torch.tensor(goruntuler(HARF["deneme"])))
    dogru = float((F.linear(deneme, w, b).argmax(1) == torch.tensor(HARF["denemeEtiket"])).double().mean())
    r[f"kafa{n}"] = {"w": toplamlar(w), "b": [float(v) for v in b], "kayip": [kayip[0], kayip[-1]], "dogruluk": dogru}

yol = KOK / "tests" / "veri" / "torch-evrisimli.json"
yol.write_text(json.dumps({"torch": torch.__version__, "torchvision": torchvision.__version__, "sonuc": r}, separators=(",", ":")) + "\n", encoding="utf-8")
print(yol, yol.stat().st_size)
