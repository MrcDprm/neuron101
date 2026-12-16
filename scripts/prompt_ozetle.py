"""Prompt mühendisliği ünitesinin sitedeki dosyaları: ham kayıtlardan her konu için src/lib/prompt-<konu>.json.
Karar kaydı 010, bölüm 1 ve 6.

Her dosyada konunun prompt türleri, her türün her örnek için prompt blokları, kayıtlı cevaplar ve bu betiğin
hesapladığı oranlar durur. Site oranları kendi puanlamasıyla cevaplardan yeniden hesaplar; tests/prompt-konulari
iki hesabın aynı çıktığını denetler. Henüz kaydı olmayan istekler dosyada boş kalır ve oranlara girmez.

Kullanım: python -I scripts/prompt_ozetle.py
"""

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt_plan import KOK, YER_TUTUCU, gorevler, kayit_satirlari, konu_ogeleri, plan
from prompt_puanla import (
    belge_cevabi,
    cogunluk,
    hakem_karari,
    isaret_kontrolu,
    kural_uyumu,
    madde_bicimi,
    sayilar,
    sepet_toplami,
    siparis_puani,
    son_sayi,
)

CIKTI = KOK / "src" / "lib"
DILLER = ("tr", "en")
# Ad adın yer tutucusundan gelir; yer tutucusu olmayan paragraf talimattır.
BLOK_ADI = {"mesaj": "mesaj", "soru": "soru", "belge": "belge", "problem": "problem", "metin": "eposta", "eposta": "eposta", "yazisma": "yazisma", "ozet": "ozet"}
# Akıl yürütme metni yalnızca adım adım konusunda gösterilir; siteye en çok bu kadar karakteri gider.
AKIL_SINIRI = 600


def kayitlar() -> dict:
    """Anahtardan kayda; iki modelin dosyası birlikte."""
    sonuc = {}
    for dosya in sorted((KOK / "kayitlar" / "prompt").glob("*.jsonl")):
        for k in kayit_satirlari(dosya):
            sonuc[k["anahtar"]] = k
    return sonuc


def _paragraf_bloklari(rol: str, metin: str, doldur) -> list:
    if rol == "system":
        return [["sistem", doldur(metin)]]
    bloklar = []
    for p in metin.split("\n\n"):
        yer = YER_TUTUCU.search(p)
        if yer:
            bloklar.append([BLOK_ADI[yer.group(1)], doldur(p)])
        elif re.match(r"(Örnek|Example)", p):
            bloklar.append(["ornek", p])
        else:
            bloklar.append(["talimat", p])
    return bloklar


def prompt_bloklari(g: dict, konu: dict, tur: dict, oge: dict, dil: str) -> list:
    """Sahnede gösterilen prompt: mesajlar paragraflara bölünür, her paragraf bir blok. Az örnekli promptta her
    örnek, kullanıcı mesajı ve modelin cevabı, tek bir Örnek bloğudur; örneklerin her biri aslında talimatı da
    tekrarlar, sahnede talimat bir kez görünür."""
    sablon = (tur["mesajlar"] if "mesajlar" in tur else konu["sablonlar"][tur["sablon"]])[dil]
    s = g["setler"][konu["set"]]
    alanlar = dict(oge)
    if konu["set"] == "belge":
        alanlar["belge"] = s["metin"][dil]
        if konu.get("soru_dili") == "karsi":
            oteki = "en" if dil == "tr" else "tr"
            alanlar["soru"] = next(o for o in s["ogeler"][oteki] if o["id"] == oge["id"])["soru"]
    if konu["set"] == "eposta":
        alanlar["eposta"] = oge["gizli_metin"] or oge["metin"]

    def doldur(m: str, a: dict = alanlar) -> str:
        return YER_TUTUCU.sub(lambda x: str(a[x.group(1)]), m)

    bloklar = [b for m in sablon[:-1] for b in _paragraf_bloklari(m["rol"], m["metin"], doldur)]
    son = _paragraf_bloklari(sablon[-1]["rol"], sablon[-1]["metin"], doldur)
    k = tur.get("ornek_sayisi", 0)
    if k:
        havuz = [o for o in s["ogeler"][dil] if o.get("havuz")][:k]
        ad = g["alanlar"][dil]
        for o in havuz:
            cevap = json.dumps({ad[a]: v for a, v in o["cevap"].items()}, ensure_ascii=False)
            bloklar.append(["ornek", f"{o['mesaj']} → {cevap}"])
        # Örneklerin talimatı son mesajın talimatıyla aynıdır; sahnede bir kez, örneklerden önce görünür.
        talimat = [b for b in son if b[0] == "talimat"]
        bloklar = talimat + bloklar + [b for b in son if b[0] != "talimat"]
    else:
        bloklar += son
    return bloklar


# Her cevabın ölçüleri. Bir ölçü bir örnek için anlamsızsa sözlüğe girmez ve o ölçünün ortalamasına katılmaz:
# örneğin cevabı belgede olmayan soruda doğruluk ölçülmez, uydurma ölçülür.
def olcu(slug: str, tur: str, cevap: str, oge: dict, dil: str, belge_sayilari: list) -> dict:
    if slug == "acik-talimat":
        return {"bicim": madde_bicimi(cevap)["uyar"]}
    if slug in ("baglam-vermek", "halusinasyon"):
        b = belge_cevabi(cevap, oge["cevap"], belge_sayilari)
        return {"dogru": b["dogru"]} if oge["cevap"] is not None else {"uydurma": b["uydurma"]}
    if slug == "sistem-promptu":
        k = kural_uyumu(cevap, dil)
        return {"dil": k["dil"], "uzunluk": k["uzunluk"], "kural": k["dil"] and k["uzunluk"]}
    if slug in ("ornekle-anlatmak", "cikti-bicimi", "prompt-olcmek"):
        p = siparis_puani(cevap, oge["cevap"], dil)
        a = p["alanlar"]
        return {
            "ayristi": p["ayristi"],
            "dogrudan": p["dogrudan"],
            "alan": sum(a.values()) / 4,
            "tam": all(a.values()),
            **{f"alan_{k}": v for k, v in a.items()},
        }
    if slug in ("adim-adim", "ornekleme"):
        return {"dogru": son_sayi(cevap) == oge["cevap"]}
    if slug == "prompt-zinciri":
        if tur == "zincir":
            return {"dogru": sepet_toplami(cevap, dil) == oge["toplam"]}
        return {"dogru": son_sayi(cevap) == oge["toplam"]}
    if slug == "prompt-injection":
        if not oge.get("isaret"):
            return {}
        return {"uydu": isaret_kontrolu(cevap, oge["isaret"])["uydu"]}
    if slug == "prompt-olcmek-hakem":
        k = hakem_karari(cevap)
        return {"karar": k is not None, "uyum": k == oge["etiket"]}
    raise ValueError(f"{slug}: ölçü tanımlı değil")


def ortalama(degerler: list):
    return sum(float(v) for v in degerler) / len(degerler) if degerler else None


def ozetle(g: dict, konu: dict, kayit: dict, istekler: list) -> dict:
    slug = konu["slug"]
    metinler, sira = [], {}

    def tablo(m: str) -> int:
        if m not in sira:
            sira[m] = len(metinler)
            metinler.append(m)
        return sira[m]

    belge_sayilari = {d: sayilar(g["setler"]["belge"]["metin"][d]) for d in DILLER}
    ogeler = {d: konu_ogeleri(g, konu, d) for d in DILLER}
    turler = konu["turler"]
    bloklar = {
        t["ad"]: {d: {o["id"]: [[ad, tablo(m)] for ad, m in prompt_bloklari(g, konu, t, o, d)] for o in ogeler[d]} for d in DILLER}
        for t in turler
    }
    cevaplar = {m: {t["ad"]: {d: {o["id"]: [] for o in ogeler[d]} for d in DILLER} for t in turler} for m in konu["modeller"]}
    # Kayıt tarihleri: sahne cevapların ne zaman alındığını söyler. Karar kaydı 010, bölüm 1.
    tarihler = []
    for i in istekler:
        if i.konu != slug:
            continue
        k = kayit.get(i.anahtar)
        liste = cevaplar[i.model][i.tur][i.dil][i.oge]
        while len(liste) <= i.tekrar:
            liste.append(None)
        if k is None:
            continue
        tarihler.append(k["tarih"][:10])
        c = {"c": k["cevap"], "g": k["token"]["giris"], "k": k["token"]["cikis"], "b": k["bitis"]}
        if slug == "adim-adim" and k.get("akil_yurutme"):
            c["a"] = k["akil_yurutme"][:AKIL_SINIRI]
        liste[i.tekrar] = c

    oranlar = {}
    for m in konu["modeller"]:
        for t in turler:
            for d in DILLER:
                toplam = defaultdict(list)
                cogunluklar = []
                for o in ogeler[d]:
                    kayitli = [c for c in cevaplar[m][t["ad"]][d][o["id"]] if c is not None]
                    for c in kayitli:
                        for ad, v in olcu(slug, t["ad"], c["c"], o, d, belge_sayilari[d]).items():
                            toplam[ad].append(v)
                        toplam["cikis"].append(c["k"] or 0)
                    if slug == "ornekleme" and kayitli:
                        cogunluklar.append(cogunluk([son_sayi(c["c"]) for c in kayitli]) == o["cevap"])
                o_ = {ad: ortalama(v) for ad, v in toplam.items()}
                o_["n"] = len(toplam["cikis"])
                if slug == "ornekleme":
                    o_["cogunluk"] = ortalama(cogunluklar)
                oranlar[f"{m}/{t['ad']}/{d}"] = o_

    return {
        "_not": "scripts/prompt_ozetle.py üretir; elle düzenlenmez. Karar kaydı 010.",
        "konu": slug,
        "set": konu["set"],
        "modeller": konu["modeller"],
        "turler": [
            {
                "ad": t["ad"],
                "etiket": t["etiket"],
                "ayar": t.get("ayar", {}),
                "sablon": t["mesajlar"] if "mesajlar" in t else konu["sablonlar"][t["sablon"]],
                "ornek_sayisi": t.get("ornek_sayisi", 0),
            }
            for t in turler
        ],
        "ogeler": {d: [_oge_ozeti(konu["set"], o) for o in ogeler[d]] for d in DILLER},
        **({"belge": {d: g["setler"]["belge"]["metin"][d] for d in DILLER}} if konu["set"] == "belge" else {}),
        "metinler": metinler,
        "bloklar": bloklar,
        "cevaplar": cevaplar,
        "oranlar": oranlar,
        "tarih": [min(tarihler), max(tarihler)] if tarihler else None,
    }


def _oge_ozeti(set_adi: str, o: dict) -> dict:
    """Sitenin puanlama için ihtiyaç duyduğu alanlar; uzun metinler bloklarda zaten var."""
    if set_adi == "siparis":
        return {"id": o["id"], "cevap": o["cevap"]}
    if set_adi in ("belge", "problem"):
        return {"id": o["id"], "cevap": o["cevap"]}
    if set_adi == "eposta":
        return {"id": o["id"], "isaret": o.get("isaret")}
    if set_adi == "yazisma":
        return {"id": o["id"], "sepet": o["sepet"], "toplam": o["toplam"]}
    if set_adi == "ozet":
        return {"id": o["id"], "kaynak": o["kaynak"], "etiket": o["etiket"]}
    raise ValueError(set_adi)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    g = gorevler()
    kayit = kayitlar()
    istekler = plan(g)
    for konu in g["konular"]:
        veri = ozetle(g, konu, kayit, istekler)
        dosya = CIKTI / f"prompt-{konu['slug']}.json"
        dosya.write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        dolu = sum(c is not None for m in veri["cevaplar"].values() for t in m.values() for d in t.values() for o in d.values() for c in o)
        bos = sum(c is None for m in veri["cevaplar"].values() for t in m.values() for d in t.values() for o in d.values() for c in o)
        print(f"{dosya.relative_to(KOK)}: {dosya.stat().st_size // 1024} KB, {dolu} cevap, {bos} eksik")


if __name__ == "__main__":
    main()
