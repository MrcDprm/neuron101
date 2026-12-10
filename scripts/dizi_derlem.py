"""Diziler ünitesinin küçük dünyası: Türkçe ve İngilizce cümle çiftleri, hatırlama görevi ve sıcaklık serisi.

Karar kaydı 008, bölüm 1. Cümleler bir dilbilgisinden üretilir; her cümlenin Türkçesi ve İngilizcesi aynı anda
kurulur. Türkçe kelime biçimleri, çoğul ve belirtme hali ile fiil çekimleri, elle yazılmış bir tablodan gelir:
ünsüz yumuşaması ve ünlü uyumu gibi kurallar kural motoruyla değil, doğru biçimlerin kendisiyle yazıldı.

Dilbilgisi anlamlı cümle kurar: kedi süt içer, çocuk kitap okur; kitap süt içmez, inek mektup yazmaz.

Bu dosya yalnızca standart kütüphaneyi kullanır; dizi_egit.py ve dizi_referans.py buradan alır.
"""

import math
import random

# --- Sözcükler ---

# Canlılar: tekil, çoğul, belirtme tekil, belirtme çoğul; İngilizce tekil ve çoğul.
CANLI = {
    "kedi": ("kedi", "kediler", "kediyi", "kedileri", "cat", "cats"),
    "kopek": ("köpek", "köpekler", "köpeği", "köpekleri", "dog", "dogs"),
    "kus": ("kuş", "kuşlar", "kuşu", "kuşları", "bird", "birds"),
    "inek": ("inek", "inekler", "ineği", "inekleri", "cow", "cows"),
    "cocuk": ("çocuk", "çocuklar", "çocuğu", "çocukları", "child", "children"),
    "ogretmen": ("öğretmen", "öğretmenler", "öğretmeni", "öğretmenleri", "teacher", "teachers"),
}

# Nesneler: yalın, belirtme; İngilizce ad ve sayılabilir mi. Sayılamayanlar belirsizken tanımlıksız yazılır: milk.
NESNE = {
    "sut": ("süt", "sütü", "milk", False),
    "su": ("su", "suyu", "water", False),
    "et": ("et", "eti", "meat", False),
    "ekmek": ("ekmek", "ekmeği", "bread", False),
    "ot": ("ot", "otu", "grass", False),
    "elma": ("elma", "elmayı", "apple", True),
    "top": ("top", "topu", "ball", True),
    "kitap": ("kitap", "kitabı", "book", True),
    "mektup": ("mektup", "mektubu", "letter", True),
}

# Sıfatlar ve niteleyebildikleri.
SIFAT = {
    "kucuk": ("küçük", "small", (set(CANLI) - {"ogretmen"}) | {"elma", "top", "kitap"}),
    "buyuk": ("büyük", "big", (set(CANLI) - {"ogretmen"}) | {"elma", "top", "kitap"}),
    "yasli": ("yaşlı", "old", set(CANLI)),
    "kirmizi": ("kırmızı", "red", {"elma", "top", "kitap"}),
    "sicak": ("sıcak", "warm", {"sut", "su", "ekmek"}),
    "taze": ("taze", "fresh", {"sut", "et", "ekmek", "ot"}),
    "uzun": ("uzun", "long", {"mektup", "kitap"}),
}

ZAMANLAR = ("genis", "gecmis", "simdiki")

# Fiiller: Türkçe çekimler zamana ve özne sayısına göre; İngilizce biçimler.
FIIL = {
    "ic": {
        "tr": {"genis": ("içer", "içerler"), "gecmis": ("içti", "içtiler"), "simdiki": ("içiyor", "içiyorlar")},
        "en": ("drinks", "drink", "drank", "drinking"),
    },
    "ye": {
        "tr": {"genis": ("yer", "yerler"), "gecmis": ("yedi", "yediler"), "simdiki": ("yiyor", "yiyorlar")},
        "en": ("eats", "eat", "ate", "eating"),
    },
    "izle": {
        "tr": {"genis": ("izler", "izlerler"), "gecmis": ("izledi", "izlediler"), "simdiki": ("izliyor", "izliyorlar")},
        "en": ("watches", "watch", "watched", "watching"),
    },
    "oku": {
        "tr": {"genis": ("okur", "okurlar"), "gecmis": ("okudu", "okudular"), "simdiki": ("okuyor", "okuyorlar")},
        "en": ("reads", "read", "read", "reading"),
    },
    "yaz": {
        "tr": {"genis": ("yazar", "yazarlar"), "gecmis": ("yazdı", "yazdılar"), "simdiki": ("yazıyor", "yazıyorlar")},
        "en": ("writes", "write", "wrote", "writing"),
    },
    "at": {
        "tr": {"genis": ("atar", "atarlar"), "gecmis": ("attı", "attılar"), "simdiki": ("atıyor", "atıyorlar")},
        "en": ("throws", "throw", "threw", "throwing"),
    },
}

# Kim neyi yapar: fiil → özne → nesneler. izle'nin nesnesi canlılar ve top.
INSAN = {"cocuk", "ogretmen"}
YAPABILIR = {
    "ic": {**{k: {"su"} for k in CANLI}, "kedi": {"su", "sut"}, "cocuk": {"su", "sut"}, "ogretmen": {"su", "sut"}},
    "ye": {"kedi": {"et"}, "kopek": {"et", "ekmek"}, "kus": {"ekmek"}, "inek": {"ot", "elma"}, "cocuk": {"ekmek", "elma"}, "ogretmen": {"ekmek", "elma", "et"}},
    "izle": {k: (set(CANLI) - {k}) | {"top"} for k in CANLI},
    "oku": {k: {"kitap", "mektup"} for k in INSAN},
    "yaz": {k: {"mektup"} for k in INSAN},
    "at": {"cocuk": {"top"}, "ogretmen": {"top"}},
}

# Zaman sözcükleri: Türkçede cümlenin başında, İngilizcede sonunda.
ZAMAN_SOZU = {"genis": (["her", "gün"], ["every", "day"]), "gecmis": (["dün"], ["yesterday"]), "simdiki": (["şimdi"], ["now"])}

BITIS = "."


def _tanimlik(sozcukler):
    """Sayılabilir belirsiz ad öbeğinin önüne a ya da an: a red apple, an apple, an old dog."""
    return "an" if sozcukler[0][0] in "aeiou" else "a"


def _ozne(rng):
    ad = rng.choice(sorted(CANLI))
    cogul = rng.random() < 0.35
    sifat = None
    if rng.random() < 0.3:
        sifat = rng.choice(sorted(s for s, (_, _, olur) in SIFAT.items() if ad in olur))
    return ad, cogul, sifat


def _yan_cumle(rng, zaman):
    """Tek bir özne, nesne, fiil üçlüsü. Türkçe ve İngilizce kelime listesi ve yapısı döner."""
    while True:
        fiil = rng.choice(sorted(FIIL))
        ad, cogul, sifat = _ozne(rng)
        if ad in YAPABILIR[fiil]:
            break
    nesne = rng.choice(sorted(YAPABILIR[fiil][ad]))
    ozne_tr, ozne_en = [], ["the"]
    if sifat:
        ozne_tr.append(SIFAT[sifat][0])
        ozne_en.append(SIFAT[sifat][1])
    c = CANLI[ad]
    ozne_tr.append(c[1] if cogul else c[0])
    ozne_en.append(c[5] if cogul else c[4])

    n_sifat = None
    if rng.random() < 0.3:
        olasi = sorted(s for s, (_, _, olur) in SIFAT.items() if nesne in olur)
        if olasi:
            n_sifat = rng.choice(olasi)
    nesne_tr, nesne_en = [], []
    if n_sifat:
        nesne_tr.append(SIFAT[n_sifat][0])
        nesne_en.append(SIFAT[n_sifat][1])
    if nesne in CANLI:
        # Canlı nesne her zaman belirlidir: kediyi, kedileri; the cat, the cats.
        n_cogul = rng.random() < 0.3
        n = CANLI[nesne]
        nesne_tr.append(n[3] if n_cogul else n[2])
        nesne_en = ["the", *nesne_en, n[5] if n_cogul else n[4]]
    else:
        yalin, belirtme, ingilizce, sayilabilir = NESNE[nesne]
        belirli = rng.random() < 0.4
        nesne_tr.append(belirtme if belirli else yalin)
        nesne_en.append(ingilizce)
        if belirli:
            nesne_en = ["the", *nesne_en]
        elif sayilabilir:
            nesne_en = [_tanimlik(nesne_en), *nesne_en]

    tekil_tr, cogul_tr = FIIL[fiil]["tr"][zaman]
    fiil_tr = cogul_tr if cogul else tekil_tr
    uc, cogul_en, gecmis_en, ing = FIIL[fiil]["en"]
    if zaman == "genis":
        fiil_en = [cogul_en if cogul else uc]
    elif zaman == "gecmis":
        fiil_en = [gecmis_en]
    else:
        fiil_en = ["are" if cogul else "is", ing]
    tr = [*ozne_tr, *nesne_tr, fiil_tr]
    en = [*ozne_en, *fiil_en, *nesne_en]
    yapi = {"fiil": fiil, "ozne": ad, "cogul": cogul, "nesne": nesne}
    return tr, en, yapi


def cumle(rng, yan_olasiligi=0.4, zaman_olasiligi=0.35):
    """Bir cümle çifti: Türkçe ve İngilizce kelime listeleri, ikisi de nokta ile biter."""
    zaman = rng.choice(ZAMANLAR)
    tr, en, _ = _yan_cumle(rng, zaman)
    if rng.random() < yan_olasiligi:
        tr2, en2, _ = _yan_cumle(rng, zaman)
        tr, en = [*tr, "ve", *tr2], [*en, "and", *en2]
    if rng.random() < zaman_olasiligi:
        zt, ze = ZAMAN_SOZU[zaman]
        tr, en = [*zt, *tr], [*en, *ze]
    return [*tr, BITIS], [*en, BITIS]


def derlem(n, tohum):
    """n cümle çifti, tekrarlar dahil: sık kurulan kısa cümleler derlemde birkaç kez geçer."""
    rng = random.Random(tohum)
    return [cumle(rng) for _ in range(n)]


def sozluk(cumleler):
    """Kelime listesi: önce özel işaretler, sonra sıklığa göre, eşitlikte alfabeye göre."""
    sayim = {}
    for c in cumleler:
        for k in c:
            sayim[k] = sayim.get(k, 0) + 1
    return sorted(sayim, key=lambda k: (-sayim[k], k))


# --- Hatırlama görevi ---

HEDEFLER = ("A", "B", "C", "D")
DOLGULAR = ("a", "b", "c", "d", "e", "f", "g", "h")
SORU = "?"
HATIRLAMA_SOZLUGU = (*HEDEFLER, *DOLGULAR, SORU)


def hatirlama(rng, gecikme):
    """İlk sembol dört hedeften biri, ardından gecikme kadar dolgu, sonunda soru işareti. Cevap ilk semboldür."""
    hedef = rng.randrange(len(HEDEFLER))
    dizi = [hedef] + [len(HEDEFLER) + rng.randrange(len(DOLGULAR)) for _ in range(gecikme)] + [len(HATIRLAMA_SOZLUGU) - 1]
    return dizi, hedef


# --- Sıcaklık serisi ---


def sicaklik(gun=730, tohum=12):
    """İki yıllık günlük sıcaklık: mevsim dalgası ve bir günden ötekine taşınan gürültü. Bir ondalığa yuvarlanır."""
    rng = random.Random(tohum)
    seri, g = [], 0.0
    for t in range(gun):
        g = 0.7 * g + rng.gauss(0, 1.3)
        mevsim = 14 - 10 * math.cos(2 * math.pi * (t - 15) / 365)
        seri.append(round(mevsim + g, 1))
    return seri


if __name__ == "__main__":
    rng = random.Random(1)
    for _ in range(12):
        tr, en = cumle(rng)
        print(" ".join(tr), "|", " ".join(en))
    d = derlem(20000, 3)
    print(len(sozluk([t for t, _ in d])), len(sozluk([e for _, e in d])))
    print(max(len(t) for t, _ in d), max(len(e) for _, e in d))
    print(len(set(" ".join(t) for t, _ in d)))
