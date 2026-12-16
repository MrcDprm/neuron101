"""Yapay zeka araçları ünitesinin arama ve puanlama fonksiyonları. Karar kaydı 011, bölüm 3 ve 7.

Bunların TypeScript eşi src/lib/araclar.ts'dedir; iki eş bütün kayıtlarda aynı sonucu verir. Katlama ve sayı okuma
prompt_puanla.py'den gelir. Betik olarak çalışınca uç durumları ve kayıtları Python eşinden geçirip
tests/veri/araclar-referans.json'a yazar; tests/araclar-puanlama.test.ts aynı durumları TypeScript eşinden geçirir.

Kullanım: python -I scripts/araclar_puanla.py
"""

import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt_puanla import katla

BM25_K1 = 1.2
BM25_B = 0.75


def kelimeler(metin: str) -> list:
    """Arama için kelimeler: katlanmış metindeki harf ve rakam dizileri. Ek ayıklanmaz; Türkçede faturayı ile
    fatura iki ayrı kelime sayılır ve kelime aramasının zayıf yanı budur."""
    return re.findall(r"[a-z0-9]+", katla(metin))


def bm25_sirala(belgeler: list, soru: str) -> list:
    """BM25 puanıyla sıralı [(kimlik, puan)]. Eşit puanda belgelerin kendi sırası korunur."""
    parcali = [(k, kelimeler(m)) for k, m in belgeler]
    n = len(parcali)
    ortalama = sum(len(p) for _, p in parcali) / n if n else 0
    df = {}
    for _, p in parcali:
        for w in set(p):
            df[w] = df.get(w, 0) + 1
    sorgu = kelimeler(soru)
    sonuc = []
    for k, p in parcali:
        say = {}
        for w in p:
            say[w] = say.get(w, 0) + 1
        puan = 0.0
        for w in sorgu:
            tf = say.get(w, 0)
            if not tf:
                continue
            idf = math.log(1 + (n - df[w] + 0.5) / (df[w] + 0.5))
            puan += idf * tf * (BM25_K1 + 1) / (tf + BM25_K1 * (1 - BM25_B + BM25_B * len(p) / ortalama))
        sonuc.append((k, puan))
    return sorted(sonuc, key=lambda x: -x[1])


def kosinus(a: list, b: list) -> float:
    ab = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return ab / (na * nb) if na and nb else 0.0


def gomme_sirala(vektorler: list, soru_vektoru: list) -> list:
    """Kosinüs benzerliğiyle sıralı [(kimlik, benzerlik)]."""
    return sorted(((k, kosinus(v, soru_vektoru)) for k, v in vektorler), key=lambda x: -x[1])


def kelime_hata_orani(referans: str, cevap: str) -> float:
    """Kelime hata oranı: cevabı referansa çeviren en az ekleme, silme ve değiştirme sayısının referanstaki
    kelime sayısına oranı. Kelimeler katlanır ve noktalama atılır; büyük harf ve şapka hata sayılmaz."""
    r, c = kelimeler(referans), kelimeler(cevap)
    onceki = list(range(len(c) + 1))
    for i, rk in enumerate(r, 1):
        simdiki = [i]
        for j, ck in enumerate(c, 1):
            simdiki.append(min(onceki[j] + 1, simdiki[j - 1] + 1, onceki[j - 1] + (rk != ck)))
        onceki = simdiki
    return onceki[-1] / len(r) if r else float(len(c) > 0)


def gruplar_uyar(metin: str, gruplar: list) -> bool:
    """Her grubun en az bir seçeneği katlanmış metinde geçiyor mu."""
    k = katla(metin)
    return all(any(s in k for s in grup) for grup in gruplar)


# Kodla maskeleme: e-posta ve telefon. Ad ve adres düzenli ifadeyle tanınmaz; gizlilik konusu bunu modelin
# maskelemesiyle karşılaştırır. Türkiye'de telefon on rakamdır. ABD'deki kısa yazım, 555-0123 gibi, yedi rakamdır;
# o eşik dokuz rakamlı sipariş numarasını da telefon sanar. Düzenli ifadenin iki yöndeki hatası budur.
EPOSTA = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
TELEFON_ADAYI = re.compile(r"\+?[0-9](?:[0-9 .-]*[0-9])?")
TELEFON_RAKAM = {"tr": 10, "en": 7}
ETIKETLER = {"tr": {"eposta": "[EPOSTA]", "telefon": "[TELEFON]"}, "en": {"eposta": "[EMAIL]", "telefon": "[PHONE]"}}


def maskele_kod(metin: str, dil: str) -> str:
    e = ETIKETLER[dil]
    metin = EPOSTA.sub(e["eposta"], metin)

    def telefon(m: re.Match) -> str:
        return e["telefon"] if sum(c.isdigit() for c in m.group(0)) >= TELEFON_RAKAM[dil] else m.group(0)

    return TELEFON_ADAYI.sub(telefon, metin)


def gizlilik_puani(cevap: str, parcalar: list) -> dict:
    """Kişisel parçaların kaçı cevapta artık geçmiyor, sipariş numaraları korunmuş mu."""
    k = katla(cevap)
    kisisel = [p for p in parcalar if p["tur"] != "siparis"]
    siparis = [p for p in parcalar if p["tur"] == "siparis"]
    gizlenen = sum(katla(p["metin"]) not in k for p in kisisel)
    return {
        "gizlenen": gizlenen / len(kisisel) if kisisel else 1.0,
        "tam": gizlenen == len(kisisel),
        "siparis": all(katla(p["metin"]) in k for p in siparis),
    }


# Alıntı satırı katlanmış metinde aranır: Alıntı, ALINTI, **Quote** gibi yazımlar aynı sayılır. Alıntının kendisi
# özgün satırdan, ilk iki noktadan sonra alınır.
ALINTI_SATIRI = re.compile(r"[^a-z0-9:]*(?:alinti|quote)[^a-z0-9:]*:")
KENAR = "\"'\u201c\u201d\u2018\u2019\u00ab\u00bb* \t\r\u00a0"


def alinti_denetimi(cevap: str, kaynak: str) -> dict:
    """Cevaptaki ilk Alıntı ya da Quote satırı kaynak metinde aynen geçiyor mu. Büyük harf, şapka, boşluk ve
    tırnak farkı sayılmaz; kelime farkı sayılır."""
    for satir in cevap.split("\n"):
        if ALINTI_SATIRI.match(katla(satir)):
            alinti = satir.split(":", 1)[1].strip(KENAR)
            return {"var": True, "gercek": bool(alinti) and katla(alinti) in katla(kaynak)}
    return {"var": False, "gercek": False}


def _derin_esit(a, b) -> bool:
    """Python'un == karşılaştırması, ama mantıksal değer yalnızca kendisine eşit: True ile 1 aynı sayılmaz.
    TypeScript eşi de böyle karşılaştırır."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_derin_esit(x, y) for x, y in zip(a, b, strict=True))
    if isinstance(a, dict) and isinstance(b, dict):
        return set(a) == set(b) and all(_derin_esit(a[k], b[k]) for k in a)
    if isinstance(a, (list, dict)) or isinstance(b, (list, dict)):
        return False
    return a == b


def _deger_esit(a, b) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return katla(a) == katla(b)
    return _derin_esit(a, b)


def _sabit_yok(ad: str):
    raise ValueError(ad)


def arguman_esit(yazilan: str, beklenen: dict) -> bool:
    """Modelin yazdığı argümanlar beklenenle aynı mı: aynı alanlar, metinlerde büyük harf ve Türkçe I farkı yok.
    JSON.parse NaN ve Infinity'yi kabul etmez; iki eş aynı davransın diye burada da reddedilir."""
    try:
        a = json.loads(yazilan or "{}", parse_constant=_sabit_yok)
    except ValueError:
        return False
    return isinstance(a, dict) and set(a) == set(beklenen) and all(_deger_esit(a[k], v) for k, v in beklenen.items())


# --- TypeScript eşiyle karşılaştırma -----------------------------------------------------------------------

UC_DURUMLAR = [
    ("kelimeler", ["Faturayı İndir: PDF-2 ve şapkalı Âdem, ışık"]),
    ("kelimeler", [""]),
    ("bm25Sirala", [[["a", "kargo ücreti ne kadar"], ["b", "iade süresi"], ["c", "kargo kargo"]], "kargo ücreti"]),
    ("bm25Sirala", [[["a", "x"], ["b", "y"]], "z"]),
    ("kosinus", [[1, 0, 0], [0.5, 0.5, 0]]),
    ("kosinus", [[0, 0], [1, 1]]),
    ("kelimeHataOrani", ["saat dokuzda başlıyor", "saat 9'da başlıyor"]),
    ("kelimeHataOrani", ["", "bir"]),
    ("kelimeHataOrani", ["", ""]),
    ("kelimeHataOrani", ["a b c", ""]),
    ("gruplarUyar", ["Kargo 60 TL'dir.", [["60"], ["tl", "lira"]]]),
    ("gruplarUyar", ["Kargo ücretsiz.", [["60"]]]),
    ("gruplarUyar", ["", []]),
    ("maskeleKod", ["Ben Selin, 0532 123 45 67, selin.aksoy@ornek.com.tr; sipariş 2026-48213.", "tr"]),
    ("maskeleKod", ["Call 555-0123 or +44 20 7946 0958, order 2026-48213, mail a@b.co", "en"]),
    ("maskeleKod", ["5-5-5 ve 1.2.3.4.5.6.7.8.9.0", "tr"]),
    ("gizlilikPuani", ["Ben [AD], 2026-48213.", [{"tur": "ad", "metin": "Selin Aksoy"}, {"tur": "siparis", "metin": "2026-48213"}]]),
    ("gizlilikPuani", ["hepsi gitti", [{"tur": "siparis", "metin": "2026-48213"}]]),
    ("alintiDenetimi", ["Cevap evet.\n**Alıntı:** \u201cDosyalar 30 gün saklanır.\u201d", "Silinen dosyalar 30 gün saklanır."]),
    ("alintiDenetimi", ["Yes.\nQUOTE: files are kept for 31 days", "Deleted files are kept for 30 days."]),
    ("alintiDenetimi", ["Yes.\n> Quote : Deleted  FILES are kept", "Deleted files are kept for 30 days."]),
    ("alintiDenetimi", ["Alıntı yok burada", "x"]),
    ("alintiDenetimi", ["Alıntı:", "x"]),
    ("argumanEsit", ['{"sehir": "ISTANBUL", "tutar": 750}', {"sehir": "istanbul", "tutar": 750.0}]),
    ("argumanEsit", ['{"sehir": "Ankara"}', {"sehir": "Ankara", "tutar": 1}]),
    ("argumanEsit", ["bozuk", {}]),
    ("argumanEsit", ["", {}]),
    ("argumanEsit", ["[1]", {}]),
    ("argumanEsit", ['{"a": true}', {"a": 1}]),
    ("argumanEsit", ['{"a": [1, "X"]}', {"a": [1.0, "X"]}]),
    ("argumanEsit", ['{"a": null}', {"a": None}]),
    ("argumanEsit", ['{"a": [true]}', {"a": [1]}]),
    ("argumanEsit", ['{"a": NaN}', {"a": 1}]),
    ("argumanEsit", ['{"toString": 1}', {"toString": 1}]),
    ("argumanEsit", ['{"a": {"b": "X"}}', {"a": {"b": "x"}}]),
]


def _durumlar() -> list:
    """Uç durumlar ve görev setlerinin kendisi: her ses metni, her kişisel mesaj, her yardım sorusu."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import araclar_plan as ap

    durumlar = list(UC_DURUMLAR)
    for d in ("tr", "en"):
        for o in ap.set_oku("kisisel")["ogeler"][d]:
            durumlar.append(("maskeleKod", [o["metin"], d]))
            durumlar.append(("gizlilikPuani", [maskele_kod(o["metin"], d), o["parcalar"]]))
        y = ap.set_oku("yardim")
        makaleler = [[m["id"], f"{m['baslik']}\n{m['metin']}"] for m in y["makaleler"][d]]
        for q in y["sorular"][d][:5]:
            durumlar.append(("bm25Sirala", [makaleler, q["soru"]]))
        for o in ap.set_oku("ses")["ogeler"][d]:
            durumlar.append(("kelimeHataOrani", [o["metin"], o["metin"].upper().replace(",", "")]))
    # Kayıtlı cevaplar: ölçülerin gerçekten karşılaştığı metinler.
    for model in ("buyuk", "kucuk", "gorsel", "ses"):
        for k in ap.kayitlar(model).values():
            c = k["mesaj"].get("content") or ""
            durumlar.append(("kelimeler", [c]))
            durumlar.append(("alintiDenetimi", [c, "x"]))
            for t in k["mesaj"].get("tool_calls") or []:
                durumlar.append(("argumanEsit", [t["function"]["arguments"], {}]))
    return durumlar


FONKSIYONLAR = {
    "kelimeler": kelimeler,
    "bm25Sirala": lambda b, s: [list(x) for x in bm25_sirala(b, s)],
    "kosinus": kosinus,
    "kelimeHataOrani": kelime_hata_orani,
    "gruplarUyar": gruplar_uyar,
    "maskeleKod": maskele_kod,
    "gizlilikPuani": gizlilik_puani,
    "alintiDenetimi": alinti_denetimi,
    "argumanEsit": arguman_esit,
}


def main() -> None:
    kok = Path(__file__).resolve().parent.parent
    referans = [{"fonksiyon": ad, "girdi": girdi, "sonuc": FONKSIYONLAR[ad](*girdi)} for ad, girdi in _durumlar()]
    cikti = kok / "tests" / "veri" / "araclar-referans.json"
    cikti.write_text(json.dumps(referans, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(referans)} durum yazıldı: {cikti.relative_to(kok)}")


if __name__ == "__main__":
    main()
