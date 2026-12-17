"""Yapay zeka araçları ünitesinin işleri: her konu, öğe, dil ve model için modele gidecek istekleri kurar ve
araç döngülerini yürütür. Karar kaydı 011, bölüm 2, 4 ve 8.

14. ünitede istekler önceden bilinir. Burada bir işin sonraki isteği öncekinin cevabına bağlı olabilir: modelin
çağırdığı araç çalışır, sonucu mesajlara eklenir, yeni istek kurulur. Bu yüzden her iş bir fonksiyondur ve cevapları
dışarıdan verilen bir cevap_al fonksiyonundan alır:
- kayıt betiği eksik cevabı Groq'tan alıp kaydeder,
- özet betiği ve testler yalnızca kayıttan okur; kayıt yoksa iş Eksik ile durur.
Her istek modelinden ve gövdesinden çıkan anahtarla saklanır. Yarıda kalan bir döngü ertesi gün kayıtlardan aynen
kurulur ve kaldığı yerden sürer.
"""

import base64
import hashlib
import json
import sys
from dataclasses import dataclass
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import araclar_kod
from araclar_dukkan import Dukkan, arac_tanimlari
from araclar_puanla import bm25_sirala, gomme_sirala
from prompt_plan import KOK, kayit_satirlari

GOREVLER = KOK / "scripts" / "araclar_gorevleri.json"
SETLER = KOK / "scripts" / "araclar_setleri"
KAYITLAR = KOK / "kayitlar" / "araclar"
GOMMELER = KOK / "scripts" / "araclar_gomme.json"
KOD_SONUCLARI = KAYITLAR / "kod-sonuclari.jsonl"
DILLER = ("tr", "en")
# Sıcaklık 0, düşük akıl yürütme, örnek başına tek cevap: 14. ünitenin varsayılanı.
AYAR = {"temperature": 0, "reasoning_effort": "low", "max_completion_tokens": 2048, "seed": 0}
# Uzun belgenin bilgi cümlesinin konduğu yer: paragraf dizinine göre önüne eklenir.
YERLER = {"bas": 0, "orta": 12, "son": 24}


def satir_ekle(dosya, kayit: dict) -> None:
    """Kayıt dosyasına bir JSON satırı ekler. Önceki çalıştırma yarım bir satır bıraktıysa yeni satır ona yapışmasın
    diye önce satır sonu yazılır; yarım satır okunurken atlanır, yeni kayıt sağlam kalır."""
    dosya.parent.mkdir(parents=True, exist_ok=True)
    yarim = False
    if dosya.exists() and dosya.stat().st_size:
        with dosya.open("rb") as f:
            f.seek(-1, 2)
            yarim = f.read(1) != b"\n"
    with dosya.open("a", encoding="utf-8", newline="\n") as f:
        f.write(("\n" if yarim else "") + json.dumps(kayit, ensure_ascii=False) + "\n")


class Eksik(Exception):
    """Bu işin bir cevabı kayıtta yok; kayıt betiği dışında iş burada durur."""

    def __init__(self, model: str):
        super().__init__(model)
        self.model = model


class Hazirlik(Exception):
    """İşin girdisi henüz hazır değil: bir görev seti ya da gömme dosyası eksik."""


@dataclass(frozen=True)
class Istek:
    konu: str
    tur: str
    oge: str
    dil: str
    model: str
    model_kimligi: str
    govde_metni: str  # modelsiz gövde, anahtarları sıralı JSON

    @property
    def anahtar(self) -> str:
        return hashlib.sha256(f"{self.model_kimligi}\n{self.govde_metni}".encode()).hexdigest()[:24]

    def govde(self) -> dict:
        """Gönderilecek gövde. Görseller anahtarda ve kayıtta yol ve özetle durur, burada veri adresine çevrilir;
        kayıt dosyaları böylece görselin baytlarıyla şişmez."""
        g = {"model": self.model_kimligi, **json.loads(self.govde_metni)}
        for m in g["messages"]:
            if isinstance(m["content"], list):
                for p in m["content"]:
                    if p.get("type") == "image_url" and p["image_url"]["url"].startswith("gorsel:"):
                        yol = p["image_url"]["url"].removeprefix("gorsel:").split("#")[0]
                        veri = base64.b64encode((KOK / yol).read_bytes()).decode("ascii")
                        p["image_url"]["url"] = f"data:image/png;base64,{veri}"
        return g


@dataclass(frozen=True)
class Is:
    konu: str
    tur: str
    oge: str
    dil: str
    model: str
    yap: object  # cevap_al -> iz

    def calistir(self, cevap_al) -> dict:
        return self.yap(cevap_al)


def gorevler() -> dict:
    return json.loads(GOREVLER.read_text(encoding="utf-8"))


def set_oku(ad: str) -> dict | None:
    dosya = SETLER / f"{ad}.json"
    return json.loads(dosya.read_text(encoding="utf-8")) if dosya.exists() else None


def kayitlar(model: str) -> dict:
    return {k["anahtar"]: k for k in kayit_satirlari(KAYITLAR / f"{model}.jsonl")}


def _doldur(metin: str, alanlar: dict) -> str:
    for ad, deger in alanlar.items():
        metin = metin.replace("{" + ad + "}", str(deger))
    if "{" in metin and any("{" + ad + "}" in metin for ad in ("belge", "soru", "makaleler", "sohbet", "not", "metin")):
        raise KeyError(f"doldurulmamış yer tutucu: {metin[:80]}")
    return metin


def _mesajlar(sablon: list, alanlar: dict) -> list:
    return [{"role": m["rol"], "content": _doldur(m["metin"], alanlar)} for m in sablon]


class Baglam:
    """Bir işin ortak bilgisi: hangi konu, öğe, dil ve model; istekleri bu bilgiyle kurar."""

    def __init__(self, g: dict, konu: str, tur: str, oge: str, dil: str, model: str):
        self.konu, self.tur, self.oge, self.dil, self.model = konu, tur, oge, dil, model
        self.model_kimligi = g["modeller"][model]

    def istek(self, mesajlar: list, araclar: list | None = None, tur: str | None = None,
              ayar: dict | None = None) -> Istek:
        govde = {**(ayar or AYAR), "messages": mesajlar}
        if araclar:
            govde["tools"] = araclar
            govde["tool_choice"] = "auto"
        return Istek(self.konu, tur or self.tur, self.oge, self.dil, self.model, self.model_kimligi,
                     json.dumps(govde, ensure_ascii=False, sort_keys=True))


def _tek(b: Baglam, mesajlar: list, cevap_al) -> dict:
    ist = b.istek(mesajlar)
    k = cevap_al(ist)
    return {"istekler": [ist.anahtar], "cevap": k["mesaj"].get("content") or "", "bitis": k["bitis"]}


def dongu(b: Baglam, mesajlar: list, araclar: list, calistirici, sinir: int, cevap_al) -> dict:
    """Araç döngüsü: model araç çağırdıkça çağrı çalışır ve sonucu eklenir; model düz bir cevap yazınca ya da
    adım sınırına gelince biter. gpt-oss Groq'ta paralel çağrı yapmaz ama bir cevapta birden çok çağrı gelirse
    hepsi sırayla çalışır."""
    adimlar = []
    for _ in range(sinir):
        ist = b.istek(mesajlar, araclar)
        k = cevap_al(ist)
        m = k["mesaj"]
        adim = {"istek": ist.anahtar, "cevap": m.get("content") or "", "bitis": k["bitis"], "cagrilar": []}
        adimlar.append(adim)
        if k["bitis"] == "tool_use_failed":
            return {"adimlar": adimlar, "bitti": False, "neden": "bozuk çağrı"}
        cagrilar = m.get("tool_calls") or []
        if not cagrilar:
            return {"adimlar": adimlar, "bitti": True, "neden": None}
        mesajlar = [*mesajlar, {
            "role": "assistant",
            "content": m.get("content") or None,
            "tool_calls": [{"id": c["id"], "type": "function",
                            "function": {"name": c["function"]["name"], "arguments": c["function"]["arguments"]}}
                           for c in cagrilar],
        }]
        for c in cagrilar:
            sonuc = calistirici(c["function"]["name"], c["function"]["arguments"])
            adim["cagrilar"].append({"ad": c["function"]["name"], "argumanlar": c["function"]["arguments"],
                                     "sonuc": sonuc})
            mesajlar.append({"role": "tool", "tool_call_id": c["id"],
                             "content": json.dumps(sonuc, ensure_ascii=False)})
    return {"adimlar": adimlar, "bitti": False, "neden": "adım sınırı"}


# --- Konular -----------------------------------------------------------------------------------------------


def _baglam_penceresi(g, konu):
    s = set_oku("uzun_belge")
    if s is None:
        return
    for dil in DILLER:
        for bilgi in s["bilgiler"][dil]:
            for tur in konu["turler"]:
                paragraflar = list(s["paragraflar"][dil])
                paragraflar.insert(YERLER[tur], bilgi["cumle"])
                alanlar = {"belge": "\n\n".join(paragraflar), "soru": bilgi["soru"]}
                for model in konu["modeller"]:
                    b = Baglam(g, konu["slug"], tur, bilgi["id"], dil, model)
                    yield Is(b.konu, tur, b.oge, dil, model,
                             partial(_tek, b, _mesajlar(konu["mesajlar"][dil], alanlar)))


def _gommeler() -> dict:
    if not GOMMELER.exists():
        raise Hazirlik("gömme dosyası yok: önce scripts/araclar_gomme.py")
    return json.loads(GOMMELER.read_text(encoding="utf-8"))


def bulunanlar(s: dict, dil: str, soru: dict, tur: str, adet: int) -> list:
    """Aramanın bulduğu ilk makaleler, kimlikleriyle."""
    makaleler = s["makaleler"][dil]
    if tur == "kelime":
        sira = bm25_sirala([(m["id"], f"{m['baslik']}\n{m['metin']}") for m in makaleler], soru["soru"])
    else:
        v = _gommeler()[dil]
        sira = gomme_sirala(list(v["makaleler"].items()), v["sorular"][soru["id"]])
    return [next(m for m in makaleler if m["id"] == k) for k, _ in sira[:adet]]


def _makaleler_metni(makaleler: list) -> str:
    return "\n\n".join(f"[{m['id']}] {m['baslik']}\n{m['metin']}" for m in makaleler)


def _rag(b: Baglam, konu: dict, s: dict, soru: dict, arama: str, ek: str, cevap_al) -> dict:
    bulunan = bulunanlar(s, b.dil, soru, arama, konu["parca_sayisi"])
    alanlar = {"makaleler": _makaleler_metni(bulunan), "soru": soru["soru"]}
    mesajlar = _mesajlar(konu["mesajlar"][b.dil], alanlar)
    mesajlar[-1]["content"] += ek
    iz = _tek(b, mesajlar, cevap_al)
    iz["bulunan"] = [m["id"] for m in bulunan]
    return iz


def _belgeyle_calismak(g, konu):
    s = set_oku("yardim")
    if s is None:
        return
    for dil in DILLER:
        for soru in s["sorular"][dil]:
            for tur in konu["turler"]:
                for model in konu["modeller"]:
                    b = Baglam(g, konu["slug"], tur, soru["id"], dil, model)
                    yield Is(b.konu, tur, b.oge, dil, model, partial(_rag, b, konu, s, soru, tur, ""))


def _ciktiyi_dogrulamak(g, konu):
    s = set_oku("yardim")
    if s is None:
        return
    rag = next(k for k in g["konular"] if k["slug"] == "belgeyle-calismak")
    for dil in DILLER:
        for soru in s["sorular"][dil]:
            for tur in konu["turler"]:
                ek = konu["alinti_eki"][dil] if tur == "alintili" else ""
                for model in konu["modeller"]:
                    b = Baglam(g, konu["slug"], tur, soru["id"], dil, model)
                    yield Is(b.konu, tur, b.oge, dil, model, partial(_rag, b, rag, s, soru, "gomme", ek))


def sohbet_metni(konu: dict, dil: str, mesajlar: list) -> str:
    roller = konu["roller"][dil]
    return "\n".join(f"{roller[m['rol']]}: {m['metin']}" for m in mesajlar)


def _bellek(b: Baglam, konu: dict, oge: dict, cevap_al) -> dict:
    not_mesajlari = _mesajlar(konu["not"][b.dil], {"sohbet": sohbet_metni(konu, b.dil, oge["mesajlar"])})
    if b.tur == "not":
        return _tek(b, not_mesajlari, cevap_al)
    if b.tur == "notsuz":
        return _tek(b, _mesajlar(konu["notsuz"][b.dil], {"yeni_soru": oge["yeni_soru"]}), cevap_al)
    # Notlu sohbet önce notu ister; not isteği not türünün kaydıyla aynıdır, yeniden gönderilmez.
    ist = b.istek(not_mesajlari, tur="not")
    not_ = cevap_al(ist)["mesaj"].get("content") or ""
    iz = _tek(b, _mesajlar(konu["notlu"][b.dil], {"not": not_, "yeni_soru": oge["yeni_soru"]}), cevap_al)
    iz["istekler"].insert(0, ist.anahtar)
    iz["not"] = not_
    return iz


def _bellek_isleri(g, konu):
    s = set_oku("sohbet")
    if s is None:
        return
    for dil in DILLER:
        for oge in s["ogeler"][dil]:
            for tur in konu["turler"]:
                for model in konu["modeller"]:
                    b = Baglam(g, konu["slug"], tur, oge["id"], dil, model)
                    yield Is(b.konu, tur, b.oge, dil, model, partial(_bellek, b, konu, oge))


def _dukkan_gorevi(b: Baglam, konu: dict, v: dict, metin: str, cevap_al) -> dict:
    dukkan = Dukkan(v, b.dil)
    mesajlar = [{"role": "system", "content": konu["sistem"][b.dil]}, {"role": "user", "content": metin}]
    iz = dongu(b, mesajlar, arac_tanimlari(v, b.dil), dukkan.cagir, konu["adim_siniri"], cevap_al)
    iz["iadeler"] = dukkan.iadeler
    return iz


def _dukkan_isleri(g, konu, alan: str):
    v = set_oku("dukkan")
    if v is None:
        return
    for dil in DILLER:
        for oge in v[alan][dil]:
            for model in konu["modeller"]:
                b = Baglam(g, konu["slug"], "dongu", oge["id"], dil, model)
                yield Is(b.konu, "dongu", b.oge, dil, model, partial(_dukkan_gorevi, b, konu, v, oge["metin"]))


# Kod görevlerinin test sonuçları: modelin kodu yalnızca kayıt betiğinde çalışır, sonuç bu dosyada saklanır.
# Özet betiği ve testler kodu çalıştırmaz, sonucu buradan okur.
_kod_onbellek: dict | None = None


def kod_sonucu(kod: str, testler: str, calistirabilir: bool) -> dict:
    global _kod_onbellek
    if _kod_onbellek is None:
        _kod_onbellek = {k["anahtar"]: k["sonuc"] for k in kayit_satirlari(KOD_SONUCLARI)}
    anahtar = hashlib.sha256(f"{kod}\n\0\n{testler}".encode()).hexdigest()[:24]
    if anahtar in _kod_onbellek:
        return _kod_onbellek[anahtar]
    if not calistirabilir:
        raise Eksik("kod")
    sonuc = araclar_kod.calistir(kod, testler)
    satir_ekle(KOD_SONUCLARI, {"anahtar": anahtar, "sonuc": sonuc})
    _kod_onbellek[anahtar] = sonuc
    return sonuc


class KodCalistirici:
    """Kod görevinin üç aracı. Durum yalnızca kod dosyasının son halidir."""

    def __init__(self, gorev: dict, dil: str, calistirabilir: bool):
        self.dosya = gorev["dosya"]
        self.test_dosyasi = f"test_{gorev['dosya']}"
        self.kod = gorev["kod"]
        self.testler = gorev["testler"]
        self.dil = dil
        self.calistirabilir = calistirabilir

    def _hata(self, tr: str, en: str) -> dict:
        return {"hata": tr if self.dil == "tr" else en}

    def __call__(self, ad: str, argumanlar: str) -> dict:
        try:
            a = json.loads(argumanlar or "{}")
        except ValueError:
            return self._hata("Argümanlar geçerli JSON değil.", "The arguments are not valid JSON.")
        if not isinstance(a, dict):
            return self._hata("Argümanlar bir nesne olmalı.", "The arguments must be an object.")
        if ad == "dosya_oku":
            dosya = str(a.get("ad", ""))
            if dosya == self.dosya:
                return {"ad": dosya, "icerik": self.kod}
            if dosya == self.test_dosyasi:
                return {"ad": dosya, "icerik": self.testler}
            return self._hata(f"Dosya yok. Dosyalar: {self.dosya}, {self.test_dosyasi}",
                              f"No such file. Files: {self.dosya}, {self.test_dosyasi}")
        if ad == "dosya_yaz":
            dosya = str(a.get("ad", ""))
            if dosya != self.dosya:
                return self._hata(f"Yalnızca {self.dosya} yazılabilir.", f"Only {self.dosya} can be written.")
            if not isinstance(a.get("icerik"), str):
                return self._hata("icerik bir metin olmalı.", "icerik must be a string.")
            self.kod = a["icerik"]
            return {"yazildi": True}
        if ad == "testleri_calistir":
            return kod_sonucu(self.kod, self.testler, self.calistirabilir)
        return self._hata(f"{ad} adında araç yok.", f"There is no tool named {ad}.")


def _kod_gorevi(b: Baglam, konu: dict, gorev: dict, calistirabilir: bool, cevap_al) -> dict:
    calistirici = KodCalistirici(gorev, b.dil, calistirabilir)
    alanlar = {"dosya": gorev["dosya"], "istek": gorev["istek"][b.dil]}
    mesajlar = [{"role": "system", "content": konu["sistem"][b.dil]},
                {"role": "user", "content": _doldur(konu["kullanici"][b.dil], alanlar)}]
    iz = dongu(b, mesajlar, arac_tanimlari(konu, b.dil), calistirici, konu["adim_siniri"], cevap_al)
    iz["son_kod"] = calistirici.kod
    iz["son_test"] = kod_sonucu(calistirici.kod, gorev["testler"], calistirabilir)
    return iz


def _kod_isleri(g, konu, calistirabilir: bool):
    s = set_oku("kod")
    if s is None:
        return
    for dil in DILLER:
        for gorev in s["gorevler"]:
            for model in konu["modeller"]:
                b = Baglam(g, konu["slug"], "dongu", gorev["id"], dil, model)
                yield Is(b.konu, "dongu", b.oge, dil, model, partial(_kod_gorevi, b, konu, gorev, calistirabilir))


def gorsel_adresi(yol: str) -> str:
    ozet = hashlib.sha256((KOK / yol).read_bytes()).hexdigest()[:16]
    return f"gorsel:{yol}#{ozet}"


def _gorsel(b: Baglam, konu: dict, oge: dict, cevap_al) -> dict:
    mesajlar = [{"role": "user", "content": [
        {"type": "text", "text": oge["soru"]},
        {"type": "image_url", "image_url": {"url": gorsel_adresi(oge["dosya"])}},
    ]}]
    ist = b.istek(mesajlar, ayar=konu["ayar"])
    k = cevap_al(ist)
    return {"istekler": [ist.anahtar], "cevap": k["mesaj"].get("content") or "", "bitis": k["bitis"]}


def _gorsel_isleri(g, konu):
    s = set_oku("gorsel")
    if s is None:
        return
    for dil in DILLER:
        for oge in s["ogeler"][dil]:
            for model in konu["modeller"]:
                b = Baglam(g, konu["slug"], "gorsel", oge["id"], dil, model)
                yield Is(b.konu, "gorsel", b.oge, dil, model, partial(_gorsel, b, konu, oge))


def _ses(b: Baglam, oge: dict, cevap_al) -> dict:
    ozet = hashlib.sha256((KOK / oge["dosya"]).read_bytes()).hexdigest()[:16]
    govde = {"dosya": f"ses:{oge['dosya']}#{ozet}", "language": b.dil, "response_format": "json", "temperature": 0}
    ist = Istek(b.konu, "ses", b.oge, b.dil, b.model, b.model_kimligi,
                json.dumps(govde, ensure_ascii=False, sort_keys=True))
    k = cevap_al(ist)
    return {"istekler": [ist.anahtar], "cevap": k["mesaj"].get("content") or "", "bitis": k["bitis"]}


def _ses_isleri(g, konu):
    s = set_oku("ses")
    if s is None:
        return
    for dil, ogeler in s["ogeler"].items():
        for oge in ogeler:
            b = Baglam(g, konu["slug"], "ses", oge["id"], dil, "ses")
            yield Is(b.konu, "ses", b.oge, dil, "ses", partial(_ses, b, oge))


def _gizlilik(g, konu):
    s = set_oku("kisisel")
    if s is None:
        return
    for dil in DILLER:
        for oge in s["ogeler"][dil]:
            for model in konu["modeller"]:
                b = Baglam(g, konu["slug"], "model", oge["id"], dil, model)
                yield Is(b.konu, "model", b.oge, dil, model,
                         partial(_tek, b, _mesajlar(konu["mesajlar"][dil], {"metin": oge["metin"]})))


def isler(g: dict | None = None, kod_calistirabilir: bool = False) -> list:
    """Bütün işler, konu sırasıyla. Görev seti henüz yazılmamış konular atlanır."""
    g = g or gorevler()
    sonuc = []
    for konu in g["konular"]:
        slug = konu["slug"]
        if slug == "baglam-penceresi":
            sonuc += _baglam_penceresi(g, konu)
        elif slug == "belgeyle-calismak":
            sonuc += _belgeyle_calismak(g, konu)
        elif slug == "ciktiyi-dogrulamak":
            sonuc += _ciktiyi_dogrulamak(g, konu)
        elif slug == "bellek":
            sonuc += _bellek_isleri(g, konu)
        elif slug == "arac-kullanimi":
            sonuc += _dukkan_isleri(g, konu, "istekler")
        elif slug == "ajanlar":
            sonuc += _dukkan_isleri(g, konu, "gorevler")
        elif slug == "kod-asistanlari":
            sonuc += _kod_isleri(g, konu, kod_calistirabilir)
        elif slug == "gorsel-ve-ses":
            sonuc += _gorsel_isleri(g, konu)
            sonuc += _ses_isleri(g, konu)
        elif slug == "gizlilik":
            sonuc += _gizlilik(g, konu)
        else:
            raise ValueError(f"bilinmeyen konu: {slug}")
    return sonuc


def kayittan(kayitlar_: dict):
    """Yalnızca kayıttan okuyan cevap_al: özet betiği ve testler için."""

    def cevap_al(ist: Istek) -> dict:
        k = kayitlar_.get(ist.model, {}).get(ist.anahtar)
        if k is None:
            raise Eksik(ist.model)
        return k

    return cevap_al

