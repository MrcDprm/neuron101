"""9. ünitenin görüntüsünü üretir: gökyüzü önünde bir külah ve iki top dondurma, 64 × 64 piksel.

İndirilen bir fotoğraf kullanılmaz; görüntü bu betikle çizilir ve tohumlu gürültü eklenir. Çıktı
src/lib/goruntu-veri.json dosyasıdır: renkli görüntünün RGB baytları, OpenCV'nin formülüyle gri hali ve morfoloji
konusunun ikili levhası. Site de defterler de bu baytları kullanır. Kullanım: python scripts/goruntu_uret.py
"""

import json
import math
from pathlib import Path

N = 64
TOHUM = 9
GURULTU = 3.0
LEKE = 40


def uretec(tohum):
    """Sitedeki tohumlu üretecin aynısı, mulberry32: 0 ile 1 arası sayı ve standart normal sayı."""
    durum = [int(tohum) & 0xFFFFFFFF]

    def imul(a, b):
        return (a * b) & 0xFFFFFFFF

    def sayi():
        durum[0] = (durum[0] + 0x6D2B79F5) & 0xFFFFFFFF
        t = durum[0]
        t = imul(t ^ (t >> 15), t | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    def normal():
        u = 0.0
        while u == 0:
            u = sayi()
        v = sayi()
        return math.sqrt(-2 * math.log(u)) * math.cos(2 * math.pi * v)

    return sayi, normal


# Işık sol üstten gelir; topların gölgesi bu yöne göre düşer.
ISIK = (-0.5, -0.6, 0.62)
_u = math.sqrt(sum(a * a for a in ISIK))
ISIK = tuple(a / _u for a in ISIK)

# Toplar arkadan öne: önce fıstıklı, onun üstünde çilekli.
TOPLAR = [
    {"merkez": (32.0, 27.0), "r": 12.5, "renk": (150, 192, 112)},
    {"merkez": (32.0, 13.5), "r": 10.0, "renk": (234, 142, 162)},
]
KULAH = {"ust": 31, "alt": 61, "sol": 20.5, "sag": 43.5, "renk": (204, 146, 78), "desen": (146, 96, 50)}


def kulahta(x, y):
    """Külahın üçgeni: üst kenarı geniş, ucu aşağıda."""
    k = KULAH
    if y < k["ust"] or y > k["alt"]:
        return False
    t = (y - k["ust"]) / (k["alt"] - k["ust"])
    yari = (k["sag"] - k["sol"]) / 2 * (1 - t)
    orta = (k["sol"] + k["sag"]) / 2
    return abs(x - orta) <= yari


def top(x, y):
    """Pikselin önünde duran top ve o noktadaki ışık çarpanı; top yoksa None."""
    for t in reversed(TOPLAR):
        cx, cy = t["merkez"]
        nx, ny = (x - cx) / t["r"], (y - cy) / t["r"]
        d = nx * nx + ny * ny
        if d <= 1:
            nz = math.sqrt(1 - d)
            isik = max(0.0, nx * ISIK[0] + ny * ISIK[1] + nz * ISIK[2])
            return t, 0.72 + 0.4 * isik
    return None


def ciz():
    """Gürültüsüz renk ve külahla topların ikili maskesi."""
    renk, maske = [], []
    for y in range(N):
        for x in range(N):
            # Piksel merkezi.
            px, py = x + 0.5, y + 0.5
            t = top(px, py)
            if t:
                (r, g, b), c = t[0]["renk"], t[1]
                renk.append((r * c, g * c, b * c))
                maske.append(1)
            elif kulahta(px, py):
                desen = (x + y) % 6 == 0 or (x - y) % 6 == 0
                renk.append(KULAH["desen"] if desen else KULAH["renk"])
                maske.append(1)
            else:
                # Gökyüzü yukarıdan aşağı açılır.
                s = y / (N - 1)
                renk.append((176 + 50 * s, 204 + 32 * s, 232 + 10 * s))
                maske.append(0)
    return renk, maske


def bayt(v):
    return max(0, min(255, int(math.floor(v + 0.5))))


def gri(r, g, b):
    """OpenCV'nin RGB'den griye 8 bitlik formülü: 0,299 R + 0,587 G + 0,114 B, 15 bitlik tamsayı aritmetikle.
    Katsayıların toplamı tam 2^15'tir; beyaz yine 255 olur."""
    return (r * 9798 + g * 19235 + b * 3735 + (1 << 14)) >> 15


def uret():
    _, normal = uretec(TOHUM)
    temiz, maske = ciz()
    renkli = []
    for r, g, b in temiz:
        renkli += [bayt(r + GURULTU * normal()), bayt(g + GURULTU * normal()), bayt(b + GURULTU * normal())]
    gri_ = [gri(renkli[3 * i], renkli[3 * i + 1], renkli[3 * i + 2]) for i in range(N * N)]
    # İkili levha: külahın ve topların silueti, dışına serpilmiş lekeler ve içinde delikler.
    sayi, _ = uretec(TOHUM + 1)
    ikili = list(maske)
    disari = [i for i in range(N * N) if maske[i] == 0]
    iceri = [i for i in range(N * N) if maske[i] == 1]
    for liste, deger in ((disari, 1), (iceri, 0)):
        for _ in range(LEKE):
            ikili[liste[int(sayi() * len(liste))]] = deger
    return {"n": N, "renkli": renkli, "gri": gri_, "ikili": ikili}


if __name__ == "__main__":
    yol = Path(__file__).resolve().parent.parent / "src" / "lib" / "goruntu-veri.json"
    yol.write_text(json.dumps(uret(), separators=(",", ":")) + "\n", encoding="utf-8")
    print(yol)
