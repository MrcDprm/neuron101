"""Prompt mühendisliği ünitesinin istek planı: görev setlerinden ve konuların prompt türlerinden modele gidecek
her isteği kurar. Karar kaydı 010, bölüm 2 ve 3.

Ağa çıkmaz. Kayıt betiği bu planı Groq'a gönderir; özet betiği aynı planı kurup kayıtları isteklere bağlar.
Aynı model, aynı mesajlar ve aynı ayarlar tek istek sayılır: başka bir konuda kaydedilmiş cevap yeniden kullanılır.
"""

import hashlib
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent


def kayit_satirlari(dosya: Path) -> list:
    """Bir kayıt dosyasının satırları. Yarım yazılmış ya da bozuk satır atlanır ve uyarı verilir; o isteğin
    anahtarı kayıtlı sayılmadığı için bir sonraki çalıştırmada yeniden alınır."""
    if not dosya.exists():
        return []
    satirlar = []
    for no, satir in enumerate(dosya.read_text(encoding="utf-8").splitlines(), 1):
        if not satir.strip():
            continue
        try:
            satirlar.append(json.loads(satir))
        except ValueError:
            print(f"uyarı: {dosya.name}:{no} okunamadı, atlandı", file=sys.stderr)
    return satirlar
GOREVLER = KOK / "scripts" / "prompt_gorevleri.json"
DILLER = ("tr", "en")

# Konu ya da tür bir ayar vermezse bunlar kullanılır. Sıcaklık 0 ve örnek başına tek cevap: ünite prompt
# türlerinin etkisini ölçer, örneklemenin oynamasını ornekleme konusu ayrıca ölçer.
VARSAYILAN_AYAR = {"sicaklik": 0, "efor": "low", "tekrar": 1}
# Akıl yürütme tokenları da cevap sınırına girer. Dakikada 8 bin token sınırı istek başına toplamı aşmasın diye
# yüksek düzeyde bile 6000'de durur; sınıra takılan cevabın bitiş nedeni kayda length olarak düşer.
CEVAP_SINIRI = {"low": 2048, "medium": 4096, "high": 6000}

YER_TUTUCU = re.compile(r"\{(mesaj|soru|belge|problem|metin|eposta|yazisma|ozet)\}")
ROLLER = {"system", "user", "assistant"}


@dataclass(frozen=True)
class Istek:
    konu: str
    tur: str
    oge: str
    dil: str
    model: str  # kısa ad: buyuk ya da kucuk
    model_kimligi: str
    tekrar: int
    mesajlar: tuple  # ((rol, metin), ...)
    sicaklik: float
    efor: str

    @property
    def cevap_siniri(self) -> int:
        return CEVAP_SINIRI[self.efor]

    @property
    def anahtar(self) -> str:
        govde = {
            "model": self.model_kimligi,
            "mesajlar": [list(m) for m in self.mesajlar],
            "sicaklik": self.sicaklik,
            "efor": self.efor,
            "tekrar": self.tekrar,
        }
        metin = json.dumps(govde, ensure_ascii=False, sort_keys=True)
        return hashlib.sha256(metin.encode("utf-8")).hexdigest()[:24]

    def govde(self) -> dict:
        """Groq'un OpenAI biçimindeki sohbet uç noktasına gidecek istek gövdesi."""
        return {
            "model": self.model_kimligi,
            "messages": [{"role": r, "content": m} for r, m in self.mesajlar],
            "temperature": self.sicaklik,
            "reasoning_effort": self.efor,
            "max_completion_tokens": self.cevap_siniri,
            "seed": self.tekrar,
        }


def gorevler() -> dict:
    return json.loads(GOREVLER.read_text(encoding="utf-8"))


def _doldur(sablon: str, alanlar: dict) -> str:
    def degistir(m):
        ad = m.group(1)
        if ad not in alanlar or alanlar[ad] is None:
            raise KeyError(f"şablonda {{{ad}}} var ama öğede bu alan yok")
        return str(alanlar[ad])

    return YER_TUTUCU.sub(degistir, sablon)


def _alanlar(g: dict, set_adi: str, oge: dict, dil: str, karsi: dict | None) -> dict:
    """Bir öğenin şablona konabilecek alanları."""
    s = g["setler"][set_adi]
    alanlar = dict(oge)
    if set_adi == "belge":
        alanlar["belge"] = s["metin"][dil]
        if karsi is not None:
            alanlar["soru"] = karsi["soru"]
    if set_adi == "eposta":
        alanlar["eposta"] = oge["gizli_metin"] or oge["metin"]
    return alanlar


def _cevap_json(g: dict, oge: dict, dil: str) -> str:
    """Az örnekli promptta örneğin cevabı: dilin alan adlarıyla JSON."""
    ad = g["alanlar"][dil]
    return json.dumps({ad[k]: v for k, v in oge["cevap"].items()}, ensure_ascii=False)


def mesajlari_kur(g: dict, konu: dict, tur: dict, oge: dict, dil: str) -> tuple:
    sablon = tur["mesajlar"] if "mesajlar" in tur else konu["sablonlar"][tur["sablon"]]
    sablon = sablon[dil]
    karsi = None
    if konu.get("soru_dili") == "karsi":
        oteki = "en" if dil == "tr" else "tr"
        karsi = next(o for o in g["setler"][konu["set"]]["ogeler"][oteki] if o["id"] == oge["id"])
    alanlar = _alanlar(g, konu["set"], oge, dil, karsi)
    mesajlar = [(m["rol"], _doldur(m["metin"], alanlar)) for m in sablon]
    k = tur.get("ornek_sayisi", 0)
    if k:
        # Örnekler son kullanıcı mesajının şablonuyla sorulur ve cevaplarıyla birlikte ondan önce eklenir.
        havuz = [o for o in g["setler"][konu["set"]]["ogeler"][dil] if o.get("havuz")]
        if k > len(havuz):
            raise ValueError(f"{konu['slug']}: {k} örnek isteniyor, havuzda {len(havuz)} var")
        son = sablon[-1]["metin"]
        ornekler = []
        for o in havuz[:k]:
            ornekler.append(("user", _doldur(son, _alanlar(g, konu["set"], o, dil, None))))
            ornekler.append(("assistant", _cevap_json(g, o, dil)))
        mesajlar = mesajlar[:-1] + ornekler + mesajlar[-1:]
    for rol, _ in mesajlar:
        if rol not in ROLLER:
            raise ValueError(f"{konu['slug']}: bilinmeyen rol {rol}")
    return tuple(mesajlar)


def konu_ogeleri(g: dict, konu: dict, dil: str) -> list:
    ogeler = [o for o in g["setler"][konu["set"]]["ogeler"][dil] if not o.get("havuz")]
    if "ogeler" in konu:
        secili = set(konu["ogeler"])
        ogeler = [o for o in ogeler if o["id"] in secili]
    return ogeler


def plan(g: dict | None = None) -> list:
    """Bütün istekler, konu sırasıyla. Aynı anahtarlı istekler listede birden çok kez geçebilir."""
    g = g or gorevler()
    istekler = []
    for konu in g["konular"]:
        for dil in DILLER:
            for oge in konu_ogeleri(g, konu, dil):
                for tur in konu["turler"]:
                    ayar = {**VARSAYILAN_AYAR, **konu.get("ayar", {}), **tur.get("ayar", {})}
                    mesajlar = mesajlari_kur(g, konu, tur, oge, dil)
                    for model in konu["modeller"]:
                        for t in range(ayar["tekrar"]):
                            istekler.append(
                                Istek(
                                    konu=konu["slug"],
                                    tur=tur["ad"],
                                    oge=oge["id"],
                                    dil=dil,
                                    model=model,
                                    model_kimligi=g["modeller"][model],
                                    tekrar=t,
                                    mesajlar=mesajlar,
                                    sicaklik=float(ayar["sicaklik"]),
                                    efor=ayar["efor"],
                                )
                            )
    return istekler


def benzersiz(istekler: list) -> list:
    """Her anahtardan ilk istek; kayıt betiği yalnızca bunları gönderir."""
    gorulen, sonuc = set(), []
    for i in istekler:
        if i.anahtar not in gorulen:
            gorulen.add(i.anahtar)
            sonuc.append(i)
    return sonuc
