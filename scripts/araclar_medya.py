"""Görsel ve ses girdisi konusunun görselleri: fişler ve çubuk grafikler, değerleri bilinerek çizilir.
Karar kaydı 011, bölüm 2 ve 5.

Görseller public/araclar/gorsel/ altına, setin kendisi scripts/araclar_setleri/gorsel.json'a yazılır. Çizim
matplotlib'in kendi DejaVu yazı tipiyle yapılır; Türkçe harfleri içerir ve her bilgisayarda aynıdır. Değerler
betikte sabittir, rastgele bir şey yoktur: betik yeniden çalışınca aynı set çıkar.

  python -I scripts/araclar_medya.py
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from araclar_plan import KOK, SETLER

KLASOR = KOK / "public" / "araclar" / "gorsel"
MUREKKEP = "#2b2620"
KAGIT = "#f4efe4"
CUBUK = "#7a5c3e"

# Fişler: dükkan adı ve satırlar, adet ve birim fiyatla. Toplamı betik hesaplar.
FISLER = [
    ("f01", {"tr": "Levha Kırtasiye", "en": "Levha Stationery"},
     [({"tr": "Defter A5", "en": "Notebook A5"}, 3, 85), ({"tr": "Kurşun kalem", "en": "Pencil"}, 4, 12),
      ({"tr": "Silgi", "en": "Eraser"}, 2, 9)]),
    ("f02", {"tr": "Fırın Köşesi", "en": "Bakery Corner"},
     [({"tr": "Ekşi mayalı ekmek", "en": "Sourdough loaf"}, 1, 65), ({"tr": "Simit", "en": "Simit"}, 5, 15),
      ({"tr": "Poğaça", "en": "Pogaca"}, 3, 22), ({"tr": "Çay", "en": "Tea"}, 2, 18)]),
    ("f03", {"tr": "Yeşil Bakkal", "en": "Green Grocer"},
     [({"tr": "Domates kg", "en": "Tomatoes kg"}, 2, 48.5), ({"tr": "Peynir", "en": "Cheese"}, 1, 189.9),
      ({"tr": "Zeytin", "en": "Olives"}, 1, 124.75)]),
    ("f04", {"tr": "Kalem Kafe", "en": "Kalem Cafe"},
     [({"tr": "Filtre kahve", "en": "Filter coffee"}, 2, 95), ({"tr": "Kurabiye", "en": "Cookie"}, 3, 40),
      ({"tr": "Su", "en": "Water"}, 2, 20), ({"tr": "Limonata", "en": "Lemonade"}, 1, 85),
      ({"tr": "Tost", "en": "Toastie"}, 1, 140)]),
    ("f05", {"tr": "Usta Hırdavat", "en": "Usta Hardware"},
     [({"tr": "Vida kutusu", "en": "Box of screws"}, 2, 74.5), ({"tr": "Matkap ucu", "en": "Drill bit"}, 1, 129),
      ({"tr": "Bant", "en": "Tape"}, 3, 33.25)]),
]

# Grafikler: başlık, etiketler ve değerler. Soru en yüksek çubuğun etiketini sorar.
AYLAR = {"tr": ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran"],
         "en": ["January", "February", "March", "April", "May", "June"]}
SEHIRLER = {"tr": ["Ankara", "İzmir", "Bursa", "Konya", "Samsun"], "en": ["Ankara", "Izmir", "Bursa", "Konya", "Samsun"]}
GRAFIKLER = [
    ("g01", {"tr": "Aylık defter satışı", "en": "Monthly notebook sales"}, AYLAR, [120, 95, 140, 180, 160, 110]),
    ("g02", {"tr": "Şehirlere göre sipariş", "en": "Orders by city"}, SEHIRLER, [340, 410, 290, 385, 260]),
    ("g03", {"tr": "Aylık iade sayısı", "en": "Monthly returns"}, AYLAR, [14, 22, 9, 17, 12, 20]),
    ("g04", {"tr": "Şehirlere göre kargo süresi, gün", "en": "Delivery time by city, days"},
     SEHIRLER, [2.1, 1.8, 2.6, 3.0, 2.4]),
    ("g05", {"tr": "Aylık yeni müşteri", "en": "New customers per month"}, AYLAR, [48, 52, 47, 50, 61, 58]),
]

SORULAR = {
    "fis": {"tr": "Bu fişte ödenecek toplam tutar kaç TL? Yalnızca sayıyı yaz.",
            "en": "What is the total amount to pay on this receipt, in TL? Write only the number."},
    "grafik": {"tr": "Bu grafikte en yüksek çubuk hangisi? Yalnızca etiketini yaz.",
               "en": "Which bar is the highest in this chart? Write only its label."},
}
YAZI = {"tr": {"toplam": "TOPLAM", "adet": "x"}, "en": {"toplam": "TOTAL", "adet": "x"}}


def tl(x: float) -> str:
    return f"{x:,.2f}".replace(",", " ")


def fis_ciz(dosya: Path, ad: str, satirlar: list, dil: str) -> float:
    toplam = round(sum(a * f for _, a, f in satirlar), 2)
    fig = plt.figure(figsize=(4, 1.6 + 0.32 * len(satirlar)), dpi=150, facecolor=KAGIT)
    y = 0.92
    fig.text(0.5, y, ad.upper(), ha="center", va="top", family="DejaVu Sans Mono", weight="bold", size=11, color=MUREKKEP)
    y -= 0.16
    adim = 0.55 / (len(satirlar) + 1)
    for urun, adet, fiyat in satirlar:
        fig.text(0.08, y, f"{urun[dil]}", family="DejaVu Sans Mono", size=8.5, va="top", color=MUREKKEP)
        fig.text(0.92, y, f"{adet} {YAZI[dil]['adet']} {tl(fiyat)}   {tl(adet * fiyat)}", ha="right",
                 family="DejaVu Sans Mono", size=8.5, va="top", color=MUREKKEP)
        y -= adim
    fig.text(0.08, y - 0.02, "-" * 38, family="DejaVu Sans Mono", size=8.5, va="top", color=MUREKKEP)
    fig.text(0.08, y - 0.1, YAZI[dil]["toplam"], family="DejaVu Sans Mono", weight="bold", size=10, va="top",
             color=MUREKKEP)
    fig.text(0.92, y - 0.1, f"{tl(toplam)} TL", ha="right", family="DejaVu Sans Mono", weight="bold", size=10,
             va="top", color=MUREKKEP)
    fig.savefig(dosya, facecolor=KAGIT, metadata={"Software": None})
    plt.close(fig)
    return toplam


def grafik_ciz(dosya: Path, baslik: str, etiketler: list, degerler: list) -> None:
    fig, ax = plt.subplots(figsize=(5, 3), dpi=150, facecolor=KAGIT)
    ax.set_facecolor(KAGIT)
    ax.bar(etiketler, degerler, color=CUBUK)
    ax.set_title(baslik, family="DejaVu Sans", size=11, color=MUREKKEP)
    ax.tick_params(colors=MUREKKEP, labelsize=8)
    for k in ("top", "right"):
        ax.spines[k].set_visible(False)
    ax.grid(axis="y", color=MUREKKEP, alpha=0.15)
    fig.tight_layout()
    fig.savefig(dosya, facecolor=KAGIT, metadata={"Software": None})
    plt.close(fig)


def main() -> None:
    KLASOR.mkdir(parents=True, exist_ok=True)
    ogeler = {"tr": [], "en": []}
    for dil, liste in ogeler.items():
        for kimlik, ad, satirlar in FISLER:
            dosya = KLASOR / f"{dil}-{kimlik}.png"
            toplam = fis_ciz(dosya, ad[dil], satirlar, dil)
            liste.append({"id": kimlik, "tur": "fis", "dosya": dosya.relative_to(KOK).as_posix(),
                                "soru": SORULAR["fis"][dil], "toplam": toplam})
        for kimlik, baslik, etiketler, degerler in GRAFIKLER:
            dosya = KLASOR / f"{dil}-{kimlik}.png"
            grafik_ciz(dosya, baslik[dil], etiketler[dil], degerler)
            en_yuksek = etiketler[dil][degerler.index(max(degerler))]
            liste.append({"id": kimlik, "tur": "grafik", "dosya": dosya.relative_to(KOK).as_posix(),
                                "soru": SORULAR["grafik"][dil], "etiketler": etiketler[dil], "degerler": degerler,
                                "en_yuksek": en_yuksek})
    cikti = {"_not": "Görsel ve ses girdisi konusunun görselleri; scripts/araclar_medya.py üretir, elle düzenlenmez.",
             "ogeler": ogeler}
    (SETLER / "gorsel.json").write_text(json.dumps(cikti, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    boyut = sum(p.stat().st_size for p in KLASOR.glob("*.png"))
    print(f"{len(ogeler['tr']) * 2} görsel, {boyut // 1024} KB")


if __name__ == "__main__":
    main()
