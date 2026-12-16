"""Prompt mühendisliği ünitesinin ölçülen konularının defterlerini kayıtlardan üretir. Karar kaydı 010, bölüm 5.

Her defterde konunun promptları, büyük modelin Türkçe kayıtlı cevapları, puanlama ve beklenen sayılar durur.
İstek atan hücreler ag, OpenAI SDK hücresi ayrıca kutuphane etiketlidir; testte atlanırlar ve defter kayıtlı
cevaplarla çalışır. Puanlama scripts/prompt_puanla.py'den yalnızca konunun kullandığı işlevler alınarak kopyalanır,
böylece defter tek başına açılır. Konunun metinleri icerik/14-prompt/<konu>/defter.json'dadır.

Kullanım: python -I scripts/prompt_defter.py [konu ...]
"""

import ast
import json
import sys
from pathlib import Path
from pprint import pformat

sys.path.insert(0, str(Path(__file__).resolve().parent))
import prompt_puanla
from prompt_plan import KOK, gorevler, konu_ogeleri

KLASOR = KOK / "icerik" / "14-prompt"
PUANLA = Path(prompt_puanla.__file__).read_text(encoding="utf-8")

ISTEK = '''import json, os
import urllib.request

URL = ("https://api.groq.com"
       "/openai/v1/chat/completions")
ANAHTAR = os.environ["GROQ_API_KEY"]

def sor(mesajlar, efor="low",
        sicaklik=0):
    govde = json.dumps({
        "model":
            "openai/gpt-oss-120b",
        "messages": mesajlar,
        "temperature": sicaklik,
        "reasoning_effort": efor,
    }).encode()
    istek = urllib.request.Request(
        URL, govde, {
        "Authorization":
            "Bearer " + ANAHTAR,
        "Content-Type":
            "application/json",
        "User-Agent": "neuron101"})
    with urllib.request.urlopen(
            istek) as y:
        c = json.load(y)
    m = c["choices"][0]["message"]
    return m["content"]'''

SDK = '''import os
from openai import OpenAI

# Groq OpenAI biçimini kullanır: aynı kod ChatGPT API ile de çalışır, adres ve model değişir.
istemci = OpenAI(
    base_url="https://api.groq.com/openai/v1",
    api_key=os.environ["GROQ_API_KEY"])

def sor(mesajlar, efor="low", sicaklik=0):
    c = istemci.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=mesajlar,
        temperature=sicaklik,
        reasoning_effort=efor)
    return c.choices[0].message.content'''

MESAJ = '''def doldur(metin, alanlar):
    for ad, deger in alanlar.items():
        yer = "{" + ad + "}"
        metin = metin.replace(
            yer, str(deger))
    return metin

def mesajlar(tur, alanlar):
    return [{"role": r, "content":
             doldur(m, alanlar)}
            for r, m in TURLER[tur]]'''


def _kod(kaynak: str, etiketler: tuple = ()) -> dict:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {"tags": list(etiketler)} if etiketler else {},
        "outputs": [],
        "source": kaynak.strip("\n").splitlines(keepends=True),
    }


def _md(metin: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": metin.strip("\n").splitlines(keepends=True)}


def puanlama_kaynagi(adlar: set) -> str:
    """prompt_puanla.py'den verilen adların ve onların kullandığı bütün sabit ve işlevlerin kaynağı, dosyadaki
    sırayla."""
    agac = ast.parse(PUANLA)
    tanimlar = {}
    for dugum in agac.body:
        if isinstance(dugum, ast.FunctionDef):
            tanimlar[dugum.name] = dugum
        elif isinstance(dugum, ast.Assign) and isinstance(dugum.targets[0], ast.Name):
            tanimlar[dugum.targets[0].id] = dugum
    gerekli, bekleyen = set(), list(adlar)
    while bekleyen:
        ad = bekleyen.pop()
        if ad in gerekli or ad not in tanimlar:
            continue
        gerekli.add(ad)
        bekleyen += [n.id for n in ast.walk(tanimlar[ad]) if isinstance(n, ast.Name)]
    parcalar = []
    for dugum in agac.body:
        ad = dugum.name if isinstance(dugum, ast.FunctionDef) else dugum.targets[0].id if isinstance(dugum, ast.Assign) and isinstance(dugum.targets[0], ast.Name) else None
        if ad in gerekli:
            parcalar.append(ast.get_source_segment(PUANLA, dugum, padded=True))
    kullanilan = {n.id for a in gerekli for n in ast.walk(tanimlar[a]) if isinstance(n, ast.Name)}
    kullanilan |= {n.value.id for a in gerekli for n in ast.walk(tanimlar[a]) if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name)}
    ice = [m for m in ("json", "math", "re", "unicodedata") if m in kullanilan]
    bas = "\n".join(f"import {m}" for m in ice)
    return (bas + "\n\n\n" if bas else "") + "\n\n\n".join(parcalar)


def turler_kaynagi(konu: dict) -> str:
    """Türlerin Türkçe şablonları: her mesaj rol ve metin, metnin her satırı ayrı bir dizge parçası."""
    satirlar = ["TURLER = {"]
    for t in konu["turler"]:
        sablon = (t["mesajlar"] if "mesajlar" in t else konu["sablonlar"][t["sablon"]])["tr"]
        satirlar.append(f"    {json.dumps(t['ad'])}: [")
        for m in sablon:
            parcalar = m["metin"].splitlines(keepends=True) or [""]
            satirlar.append(f"        ({json.dumps(m['rol'])},")
            for i, p in enumerate(parcalar):
                son = "),"if i == len(parcalar) - 1 else ""
                satirlar.append(f"         {json.dumps(p, ensure_ascii=False)}{son}")
        satirlar.append("    ],")
    satirlar.append("}")
    return "\n".join(satirlar)


def _python(deger) -> str:
    return pformat(deger, width=100, sort_dicts=False)


def defter(slug: str, g: dict, kayit: dict, istekler: list) -> dict:
    konu = next(k for k in g["konular"] if k["slug"] == slug)
    metin = json.loads((KLASOR / slug / "defter.json").read_text(encoding="utf-8"))
    ogeler = konu_ogeleri(g, konu, "tr")
    buyuk = konu["modeller"][0]
    cevaplar = {t["ad"]: {o["id"]: [] for o in ogeler} for t in konu["turler"]}
    for i in istekler:
        if i.konu == slug and i.model == buyuk and i.dil == "tr":
            liste = cevaplar[i.tur][i.oge]
            while len(liste) <= i.tekrar:
                liste.append(None)
            k = kayit.get(i.anahtar)
            liste[i.tekrar] = k["cevap"] if k else None
    veri = f"OGELER = {_python(ogeler)}\n"
    if konu["set"] == "belge":
        veri += f"\nBELGE = {_python(g['setler']['belge']['metin']['tr'])}\n"
    if any(t.get("ornek_sayisi") for t in konu["turler"]):
        havuz = [o for o in g["setler"][konu["set"]]["ogeler"]["tr"] if o.get("havuz")]
        veri += f"\nHAVUZ = {_python(havuz)}\n"

    hucreler = [
        _md(metin["giris"]),
        _md("## Promptlar\n\nHer türün mesajları rol ve metin çiftleridir; metindeki {ad} yerleri örneğin alanlarıyla dolar."),
        _kod(turler_kaynagi(konu) + "\n\n" + MESAJ + metin.get("mesaj_ek", "")),
        _md("## Örnekler\n\n" + metin["ornekler"]),
        _kod(veri),
        _md(
            "## Kayıtlı cevaplar\n\nBüyük modelin Türkçe cevapları, türe ve örneğe göre. Sitedeki sahne bu cevapları "
            "gösterir; istek atan hücreler aşağıda ama bu defterin geri kalanı onlarsız da çalışır. Kaydı olmayan "
            "istekler None'dır ve oranlara girmez."
        ),
        _kod(f"CEVAPLAR = {_python(cevaplar)}"),
        _md(
            "## Sıfırdan: HTTP isteği\n\nGroq'un ücretsiz katmanı için bir anahtar gerekir: console.groq.com'dan alınıp "
            "GROQ_API_KEY ortam değişkenine konur. İstek, OpenAI'nin sohbet biçimindeki bir JSON gövdesidir ve yalnızca "
            "Python'un standart kütüphanesiyle atılır. Kayıtlar sıcaklık 0 ile alındı, ama sunucu tarafındaki "
            "küçük farklar yüzünden aynı istek bugün biraz farklı bir cevap verebilir."
        ),
        _kod(ISTEK + "\n\n" + metin["istek"], ("ag",)),
        _md("## Kütüphaneyle: OpenAI SDK\n\nAynı istek OpenAI'nin Python kütüphanesiyle. Kurulum: pip install openai."),
        _kod(SDK + "\n\n" + metin["sdk"], ("kutuphane", "ag")),
        _md("## Puanlama\n\n" + metin["puanlama"]),
        _kod(puanlama_kaynagi(set(metin["puan_adlari"])) + "\n\n\n" + metin["olcu"]),
        _md("## Kendin dene\n\n" + metin["dene"]),
        _md(
            "## Beklenen sayılar\n\nSitenin testleri bu hücrenin çıktısını sitedeki hesapla karşılaştırır: her türün "
            "oranı ve seçilen cevabın ölçüsü. Ölçü o örnek için anlamsızsa ya da kayıt yoksa -1 yazılır."
        ),
        _kod(
            '''import json


def oran(tur):
    v = [olcu(c, o) for o in OGELER
         for c in CEVAPLAR[tur][o["id"]] if c is not None]
    v = [float(x) for x in v if x is not None]
    return sum(v) / len(v) if v else -1


def hesapla(t, i):
    turler = list(TURLER)
    o = OGELER[i]
    c = CEVAPLAR[turler[t]][o["id"]][0]
    secilen = olcu(c, o) if c is not None else None
    return [oran(x) for x in turler] + [-1 if secilen is None else float(secilen)]


sonuc = []
for t in range(len(TURLER)):
    for i in (0, len(OGELER) - 1):
        sonuc.append({"girdi": {"tur": t, "oge": i}, "sonuc": hesapla(t, i)})
print(json.dumps(sonuc))''',
            ("beklenen",),
        ),
    ]
    return {
        "cells": hucreler,
        "metadata": {
            "colab": {"provenance": []},
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    from prompt_ozetle import kayitlar
    from prompt_plan import plan

    g = gorevler()
    kayit = kayitlar()
    istekler = plan(g)
    sluglar = sys.argv[1:] or [k["slug"] for k in g["konular"] if (KLASOR / k["slug"] / "defter.json").exists()]
    for slug in sluglar:
        d = defter(slug, g, kayit, istekler)
        for i, h in enumerate(d["cells"]):
            h["id"] = f"d{i:02d}"
        dosya = KLASOR / slug / "defter.ipynb"
        dosya.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(f"{dosya.relative_to(KOK)}: {dosya.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
