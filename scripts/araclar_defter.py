"""Yapay zeka araçları ünitesinin defterleri: her konu için icerik/15-yapay-zeka-araclari/<konu>/defter.ipynb.
Karar kaydı 011, bölüm 7.

Ölçülen konuların defterinde örnekler, modele giden mesajlar, büyük modelin Türkçe kayıtlı cevapları, puanlama ve
beklenen sayılar durur. İstek atan hücreler ag, OpenAI SDK hücreleri ayrıca kutuphane etiketlidir; testte atlanırlar
ve defter kayıtlı cevaplarla çalışır. Puanlama scripts/araclar_puanla.py ile scripts/prompt_puanla.py'den, ölçü de
scripts/araclar_ozetle.py'deki olcu işlevinin konuya ait dalından kopyalanır; böylece defter tek başına açılır.
Sohbet asistanı ve API konularında model çağrılmaz, defterleri kendi hesaplarını yapar. Konunun metinleri
icerik/15-yapay-zeka-araclari/<konu>/defter.json'dadır.

Kayıtlar her gün biraz daha tamamlandığından defterler araclar_ozetle.py'den sonra yeniden üretilir.

Kullanım: python -I scripts/araclar_defter.py [konu ...]
"""

import ast
import json
import sys
import textwrap
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import araclar_ozetle as ao
import araclar_plan as ap
from prompt_defter import _kod, _md, _python

KLASOR = ap.KOK / "icerik" / "15-yapay-zeka-araclari"
SITE = "https://neuron101.miracdeprem.com"
KAYNAKLAR = {ad: Path(ap.KOK / "scripts" / f"{ad}.py").read_text(encoding="utf-8")
             for ad in ("araclar_puanla", "prompt_puanla", "araclar_ozetle", "araclar_dukkan", "sohbet_sablonu")}
# Sitedeki ana ölçü; konu.ts'teki araclarAyari'nin ikinci argümanı.
ANA = {
    "baglam-penceresi": "dogru", "belgeyle-calismak": "dogru", "bellek": "puan", "arac-kullanimi": "dogru",
    "ajanlar": "basari", "kod-asistanlari": "gecti", "gorsel-ve-ses": "puan", "ciktiyi-dogrulamak": "dogru",
    "gizlilik": "gizlenen",
}
DONGU_KONULARI = ("arac-kullanimi", "ajanlar", "kod-asistanlari")
# Puanlama hücresinin sonuna eklenen kod. Gizlilikte kodla türünün cevapları maskele_kod'un çıktısıdır.
PUANLAMA_EKI = {
    "gizlilik": """


for o in OGELER:
    assert maskele_kod(METINLER[o["id"]], "tr") == CEVAPLAR["kod"][o["id"]]
print(maskele_kod(METINLER[OGELER[0]["id"]], "tr"))""",
}

ISTEK = '''import json, os
import urllib.request

URL = "https://api.groq.com/openai/v1"
BASLIK = {
    "Authorization": "Bearer " + os.environ["GROQ_API_KEY"],
    "User-Agent": "neuron101"}


def istek(yol, govde, tur):
    i = urllib.request.Request(URL + yol, govde, {**BASLIK, "Content-Type": tur})
    with urllib.request.urlopen(i) as y:
        return json.load(y)


def cagir(mesajlar, araclar=None, model="openai/gpt-oss-120b"):
    """Bir istek; dönen mesajın tamamı: metin ya da araç çağrıları."""
    govde = {"model": model, "messages": mesajlar, "temperature": 0, "seed": 0}
    if model.startswith("openai/"):
        govde["reasoning_effort"] = "low"
    if araclar:
        govde["tools"] = araclar
    c = istek("/chat/completions", json.dumps(govde).encode(), "application/json")
    m = c["choices"][0]["message"]
    return {"role": "assistant", "content": m.get("content"), "tool_calls": m.get("tool_calls")}'''

DONGU = '''def dongu(mesajlar, araclar, calistir, sinir):
    """Araç döngüsü: model araç çağırdıkça çağrı burada çalışır ve sonucu mesajlara eklenir; model metin yazınca
    ya da adım sınırına gelince biter."""
    mesajlar = list(mesajlar)
    for _ in range(sinir):
        m = cagir(mesajlar, araclar)
        mesajlar.append({k: v for k, v in m.items() if v is not None})
        if not m["tool_calls"]:
            return m["content"]
        for c in m["tool_calls"]:
            f = c["function"]
            s = calistir(f["name"], f["arguments"])
            print(f["name"], f["arguments"], "->", s)
            mesajlar.append({"role": "tool", "tool_call_id": c["id"], "content": json.dumps(s, ensure_ascii=False)})
    return None'''

SDK = '''import os
from openai import OpenAI

# Groq OpenAI biçimini kullanır: aynı kod ChatGPT API ile de çalışır, adres ve model değişir.
istemci = OpenAI(base_url="https://api.groq.com/openai/v1", api_key=os.environ["GROQ_API_KEY"])'''

# Kod görevinin üç aracı. Colab zaten ayrı bir makinedir; yine de model kodu ayrı bir süreçte ve süre sınırıyla
# çalışır. Kayıtta kullanılan denetim scripts/araclar_kod.py'dedir. Sonuç bir dosyaya yazılır, modelin print'i onu
# bozmaz; yalnızca test dosyasındaki testler sayılır.
KOD_ARACLARI = '''import ast, subprocess, sys, tempfile

CALISTIRICI = """
import json, sys
ortam = {}
sonuc = {"gecti": 0, "toplam": 0, "hatalar": []}
exec(open("kod.py", encoding="utf-8").read(), ortam)
for ad in [a for a in ortam if a.startswith("test_")]:
    del ortam[ad]
exec(open("testler.py", encoding="utf-8").read(), ortam)
for ad in sys.argv[1:]:
    sonuc["toplam"] += 1
    try:
        ortam[ad]()
        sonuc["gecti"] += 1
    except Exception as h:
        sonuc["hatalar"].append(ad + ": " + type(h).__name__)
open("sonuc.json", "w", encoding="utf-8").write(json.dumps(sonuc))
"""


def testleri_calistir(kod, testler):
    adlar = [d.name for d in ast.parse(testler).body if isinstance(d, ast.FunctionDef) and d.name.startswith("test_")]
    with tempfile.TemporaryDirectory() as k:
        open(k + "/kod.py", "w", encoding="utf-8").write(kod)
        open(k + "/testler.py", "w", encoding="utf-8").write(testler)
        try:
            p = subprocess.run([sys.executable, "-I", "-c", CALISTIRICI, *adlar], cwd=k, capture_output=True,
                               text=True, timeout=10)
        except subprocess.TimeoutExpired:
            return {"gecti": 0, "toplam": 0, "hatalar": ["süre doldu"]}
        if p.returncode != 0:
            return {"gecti": 0, "toplam": 0, "hatalar": [p.stderr[-300:]]}
        with open(k + "/sonuc.json", encoding="utf-8") as f:
            return json.load(f)


class KodAraclari:
    def __init__(self, gorev):
        self.gorev, self.kod = gorev, gorev["kod"]

    def __call__(self, ad, argumanlar):
        a = json.loads(argumanlar or "{}")
        dosya, test = self.gorev["dosya"], "test_" + self.gorev["dosya"]
        if ad == "dosya_oku":
            icerik = {dosya: self.kod, test: self.gorev["testler"]}.get(a.get("ad"))
            return {"ad": a.get("ad"), "icerik": icerik} if icerik is not None else {"hata": "Dosya yok."}
        if ad == "dosya_yaz":
            if a.get("ad") != dosya:
                return {"hata": "Yalnızca " + dosya + " yazılabilir."}
            self.kod = a["icerik"]
            return {"yazildi": True}
        if ad == "testleri_calistir":
            return testleri_calistir(self.kod, self.gorev["testler"])
        return {"hata": ad + " adında araç yok."}'''


# --- Kaynaktan kopyalama ----------------------------------------------------------------------------------


def _tanimlar() -> dict:
    """Puanlama modüllerindeki üst düzey işlev ve sabitler: ad → (kaynak, düğüm). araclar_puanla önce okunur,
    aynı ad iki modülde varsa onunki kalır."""
    t = {}
    for modul in ("prompt_puanla", "araclar_puanla"):
        kaynak = KAYNAKLAR[modul]
        for d in ast.parse(kaynak).body:
            ad = d.name if isinstance(d, ast.FunctionDef) else d.targets[0].id if isinstance(d, ast.Assign) and isinstance(d.targets[0], ast.Name) else None
            if ad and ad not in ("main", "FONKSIYONLAR", "UC_DURUMLAR"):
                t[ad] = (ast.get_source_segment(kaynak, d, padded=True), d)
    return t


def puanlama_kaynagi(govde: str) -> str:
    """Verilen kodun kullandığı puanlama işlevleri ve sabitleri, bağımlılıklarıyla, bağımlılık sırasına göre."""
    tanim = _tanimlar()
    sira, gorulen = [], set()

    def ekle(ad: str) -> None:
        if ad in gorulen or ad not in tanim:
            return
        gorulen.add(ad)
        for n in ast.walk(tanim[ad][1]):
            if isinstance(n, ast.Name) and n.id != ad:
                ekle(n.id)
        sira.append(ad)

    for n in ast.walk(ast.parse(govde)):
        if isinstance(n, ast.Name):
            ekle(n.id)
    kullanilan = {n.value.id for a in sira for n in ast.walk(tanim[a][1]) if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name)}
    kullanilan |= {n.value.id for n in ast.walk(ast.parse(govde)) if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name)}
    bas = "\n".join(f"import {m}" for m in ("json", "math", "re", "unicodedata") if m in kullanilan)
    return (bas + "\n\n\n" if bas else "") + "\n\n\n".join(tanim[a][0] for a in sira)


def olcu_kaynagi(slug: str) -> str:
    """araclar_ozetle.olcu'nun bu konuya ait dalı, tek başına bir işlev olarak."""
    kaynak = KAYNAKLAR["araclar_ozetle"]
    f = next(d for d in ast.parse(kaynak).body if isinstance(d, ast.FunctionDef) and d.name == "olcu")
    dal = next(d for d in f.body if isinstance(d, ast.If) and isinstance(d.test, ast.Compare)
               and isinstance(d.test.comparators[0], ast.Constant) and d.test.comparators[0].value == slug)
    satirlar = kaynak.splitlines()[dal.body[0].lineno - 1: dal.body[-1].end_lineno]
    govde = textwrap.indent(textwrap.dedent("\n".join(satirlar)), "    ")
    return f"def olcu(tur, cevap, oge, iz):\n{govde}"


def sinif_kaynagi(modul: str, adlar: tuple) -> str:
    kaynak = KAYNAKLAR[modul]
    return "\n\n\n".join(ast.get_source_segment(kaynak, d) for d in ast.parse(kaynak).body
                         if isinstance(d, (ast.FunctionDef, ast.ClassDef, ast.Assign))
                         and (getattr(d, "name", None) in adlar or isinstance(d, ast.Assign) and d.targets[0].id in adlar))


# --- Ölçülen konular --------------------------------------------------------------------------------------


def _ilk_istekler(slug: str, kayit: dict, isler: list, oge_listesi: list) -> dict:
    """Her tür ve öğe için modele giden ilk isteğin mesajları; notlu sohbette asıl sorunun isteği."""
    isler_ = {(i.model, i.tur, i.oge): i for i in isler if i.konu == slug and i.dil == "tr"}
    sonuc = {}
    for t, _, _ in ao.TURLER[slug]:
        sonuc[t] = {}
        for oge in oge_listesi:
            if slug == "gizlilik" and t == "kod":
                continue
            model = ("gorsel" if t == "gorsel" else "ses") if slug == "gorsel-ve-ses" else "buyuk"
            is_ = isler_[(model, t, ao.is_ogesi(slug, t, oge))]
            istenen = []

            def cevap_al(ist, istenen=istenen):
                istenen.append(ist)
                k = kayit.get(ist.model, {}).get(ist.anahtar)
                if k is None:
                    raise ap.Eksik(ist.model)
                return k

            try:
                is_.calistir(cevap_al)
            except ap.Eksik:
                pass
            # Notlu sohbette önce not istenir; asıl soru son istektir.
            ist = istenen[-1] if slug == "bellek" else istenen[0]
            govde = json.loads(ist.govde_metni)
            if t == "ses":
                yol = govde["dosya"].removeprefix("ses:").split("#")[0]
                sonuc[t][oge["id"]] = SITE + yol.removeprefix("public")
                continue
            mesajlar = govde["messages"]
            for m in mesajlar:
                if isinstance(m["content"], list):
                    for p in m["content"]:
                        if p.get("type") == "image_url":
                            yol = p["image_url"]["url"].removeprefix("gorsel:").split("#")[0]
                            p["image_url"]["url"] = SITE + yol.removeprefix("public")
            sonuc[t][oge["id"]] = mesajlar
    return sonuc


def _mesaj_kodu(slug: str, g: dict, ogeler: list, kayitli: dict) -> str:
    """Modele giden mesajlar. Uzun belge ve makaleler her istekte tekrarlandığı için bu konularda mesajlar küçük
    bir veriden kurulur; kurulan mesajlar kayıttakilerle aynı olmak zorundadır."""
    konu = next(k for k in g["konular"] if k["slug"] == slug)
    if slug == "baglam-penceresi":
        s = ap.set_oku("uzun_belge")
        kod = f'''SABLON = {_python(konu["mesajlar"]["tr"])}

PARAGRAFLAR = {_python(s["paragraflar"]["tr"])}

# Bilgi cümlesinin belgedeki yeri: kaçıncı paragraftan önce.
YERLER = {_python(ap.YERLER)}

SORULAR = {_python({b["id"]: b["soru"] for b in s["bilgiler"]["tr"]})}


def doldur(metin, alanlar):
    for ad, deger in alanlar.items():
        metin = metin.replace("{{" + ad + "}}", str(deger))
    return metin


def mesajlar(tur, oge):
    p = list(PARAGRAFLAR)
    p.insert(YERLER[tur], oge["cumle"])
    alanlar = {{"belge": "\\n\\n".join(p), "soru": SORULAR[oge["id"]]}}
    return [{{"role": m["rol"], "content": doldur(m["metin"], alanlar)}} for m in SABLON]


MESAJLAR = {{t: {{o["id"]: mesajlar(t, o) for o in OGELER}} for t in TURLER}}'''
    elif slug in ("belgeyle-calismak", "ciktiyi-dogrulamak"):
        s = ap.set_oku("yardim")
        rag = next(k for k in g["konular"] if k["slug"] == "belgeyle-calismak")
        ek = konu.get("alinti_eki", {}).get("tr", "")
        kod = f'''SABLON = {_python(rag["mesajlar"]["tr"])}

MAKALELER = {_python({m["id"]: [m["baslik"], m["metin"]] for m in s["makaleler"]["tr"]})}

SORULAR = {_python({q["id"]: q["soru"] for q in s["sorular"]["tr"]})}

# Alıntılı türde son mesajın sonuna eklenen istek.
EK = {json.dumps(ek, ensure_ascii=False)}


def doldur(metin, alanlar):
    for ad, deger in alanlar.items():
        metin = metin.replace("{{" + ad + "}}", str(deger))
    return metin


def mesajlar(tur, oge):
    # Kelime ya da gömme aramasının bulduğu ilk üç makale; çıktıyı doğrulamak konusu gömme aramasını kullanır.
    arama = tur if tur in oge["bulunan"] else "gomme"
    makaleler = "\\n\\n".join(f"[{{k}}] {{MAKALELER[k][0]}}\\n{{MAKALELER[k][1]}}" for k in oge["bulunan"][arama])
    m = [{{"role": x["rol"], "content": doldur(x["metin"], {{"makaleler": makaleler, "soru": SORULAR[oge["id"]]}})}}
         for x in SABLON]
    if tur == "alintili":
        m[-1]["content"] += EK
    return m


MESAJLAR = {{t: {{o["id"]: mesajlar(t, o) for o in OGELER}} for t in TURLER}}'''
        if slug == "ciktiyi-dogrulamak":
            kod += '''

# Alıntının arandığı metin: gömme aramasının bulduğu makalelerin metinleri.
for o in OGELER:
    o["_kaynak"] = "\\n\\n".join(MAKALELER[k][1] for k in o["bulunan"]["gomme"])'''
    else:
        return f"MESAJLAR = {_python(kayitli)}"
    kopya = [{k: v for k, v in o.items() if k != "_kaynak"} for o in ogeler]
    ortam = {"OGELER": kopya, "TURLER": [t for t, _, _ in ao.TURLER[slug]]}
    exec(kod, ortam)  # noqa: S102 bu betiğin kendi ürettiği kod, dışarıdan gelmiyor
    if ortam["MESAJLAR"] != kayitli or any(a.get("_kaynak") != b.get("_kaynak") for a, b in zip(kopya, ogeler, strict=True)):
        raise SystemExit(f"{slug}: defterde kurulan mesajlar kayıttakilerle aynı değil")
    return kod


def _ag_kodu(slug: str, g: dict) -> str:
    konu = next(k for k in g["konular"] if k["slug"] == slug)
    ilk = next(t for t, _, _ in ao.TURLER[slug] if not (slug == "gizlilik" and t == "kod"))
    if slug in ("arac-kullanimi", "ajanlar"):
        return (DONGU + "\n\n\n" + sinif_kaynagi("araclar_dukkan", ("UCRETSIZ_KARGO", "KARGO", "IADE_KARGO", "IADE_GUN", "Dukkan"))
                + f'\n\n\nfrom datetime import date\n\ndukkan = Dukkan(DUKKAN, "tr")\nprint(dongu(MESAJLAR["dongu"][OGELER[0]["id"]], ARACLAR,\n'
                f'            dukkan.cagir, {konu["adim_siniri"]}))\nprint(dukkan.iadeler)')
        # Dükkanın verisi ve araç tanımları veri hücresindedir.
    if slug == "kod-asistanlari":
        return (DONGU + "\n\n\n" + KOD_ARACLARI + '\n\n\ngorev = GOREVLER[0]\narac = KodAraclari(gorev)\n'
                f'print(dongu(MESAJLAR["dongu"][gorev["id"]], ARACLAR, arac, {konu["adim_siniri"]}))\n'
                'print(testleri_calistir(arac.kod, gorev["testler"]))')
    if slug == "gorsel-ve-ses":
        return '''import uuid


def form(adres, alanlar):
    """Ses dosyasını indirip çok parçalı form gövdesine koyar."""
    with urllib.request.urlopen(adres) as y:
        ses = y.read()
    sinir = uuid.uuid4().hex
    parca = b""
    for ad, deger in alanlar.items():
        parca += f'--{sinir}\\r\\nContent-Disposition: form-data; name="{ad}"\\r\\n\\r\\n{deger}\\r\\n'.encode()
    parca += (f'--{sinir}\\r\\nContent-Disposition: form-data; name="file"; filename="ses.mp3"\\r\\n'
              "Content-Type: audio/mpeg\\r\\n\\r\\n").encode() + ses + f"\\r\\n--{sinir}--\\r\\n".encode()
    return parca, "multipart/form-data; boundary=" + sinir


oge = OGELER[0]
print(cagir(MESAJLAR["gorsel"][oge["id"]], model=GORSEL_MODEL)["content"])
govde, tur = form(MESAJLAR["ses"][oge["id"]], {"model": "whisper-large-v3", "language": "tr"})
print(istek("/audio/transcriptions", govde, tur)["text"])'''
    return f'print(cagir(MESAJLAR["{ilk}"][OGELER[0]["id"]])["content"])'


def _sdk_kodu(slug: str) -> str:
    ilk = next(t for t, _, _ in ao.TURLER[slug] if not (slug == "gizlilik" and t == "kod"))
    if slug == "gorsel-ve-ses":
        return SDK + '''

import urllib.request

oge = OGELER[0]
with urllib.request.urlopen(MESAJLAR["ses"][oge["id"]]) as y:
    ses = y.read()
yazi = istemci.audio.transcriptions.create(model="whisper-large-v3", file=("ses.mp3", ses), language="tr")
print(yazi.text)'''
    if slug in DONGU_KONULARI:
        return SDK + '''

c = istemci.chat.completions.create(
    model="openai/gpt-oss-120b", messages=MESAJLAR["dongu"][OGELER[0]["id"]], tools=ARACLAR,
    temperature=0, reasoning_effort="low")
# Modelin ilk adımı: araç çağrısı ya da metin.
print(c.choices[0].message.tool_calls or c.choices[0].message.content)'''
    return SDK + f'''

c = istemci.chat.completions.create(
    model="openai/gpt-oss-120b", messages=MESAJLAR["{ilk}"][OGELER[0]["id"]],
    temperature=0, reasoning_effort="low")
print(c.choices[0].message.content)'''


def _veri_kodu(slug: str, g: dict, ogeler: list) -> str:
    konu = next(k for k in g["konular"] if k["slug"] == slug)
    # Sesin dalga tepeleri yalnızca sahne için; alıntı kaynağı mesaj hücresinde makalelerden kurulur.
    o = [{k: v for k, v in x.items() if k not in ("tepeler", "_kaynak")} for x in ogeler]
    if slug == "gorsel-ve-ses":
        o = [{**x, "ses": {k: v for k, v in x["ses"].items() if k != "tepeler"}} for x in o]
    veri = f"OGELER = {_python(o)}\n"
    if slug in ("arac-kullanimi", "ajanlar"):
        v = ap.set_oku("dukkan")
        from araclar_dukkan import arac_tanimlari
        veri += f"\nDUKKAN = {_python({k: v[k] for k in ('bugun', 'urunler', 'siparisler')})}\n"
        veri += f"\nARACLAR = {_python(arac_tanimlari(v, 'tr'))}\n"
    if slug == "kod-asistanlari":
        from araclar_dukkan import arac_tanimlari
        veri += f"\nGOREVLER = {_python(ap.set_oku('kod')['gorevler'])}\n"
        veri += f"\nARACLAR = {_python(arac_tanimlari(konu, 'tr'))}\n"
    if slug == "gizlilik":
        veri += f"\nMETINLER = {_python({x['id']: x['metin'] for x in ap.set_oku('kisisel')['ogeler']['tr']})}\n"
    if slug == "gorsel-ve-ses":
        veri += f"\nGORSEL_MODEL = {json.dumps(g['modeller']['gorsel'])}\n"
    return veri


def _metin(slug: str) -> dict:
    return json.loads((KLASOR / slug / "defter.json").read_text(encoding="utf-8"))


def olculen_defter(slug: str, g: dict, kayit: dict, isler: list) -> list:
    metin = _metin(slug)
    site = json.loads((ao.CIKTI / f"araclar-{slug}.json").read_text(encoding="utf-8"))
    ogeler = ao.ogeler(slug)["tr"]
    turler = [t for t, _, _ in ao.TURLER[slug]]
    cevaplar = {t: {o["id"]: (site["cevaplar"]["buyuk"][t]["tr"][o["id"]][0] or {}).get("c") for o in ogeler} for t in turler}
    izler = {k: ao._iz_olcuye(v) for k, v in site.get("izler", {}).get("buyuk", {}).get("tr", {}).items()}
    mesajlar = _ilk_istekler(slug, kayit, isler, ogeler)
    olcu = olcu_kaynagi(slug)

    hucreler = [
        _md(metin["giris"]),
        _md("## Örnekler\n\n" + metin["ornekler"]),
        _kod(f"TURLER = {_python(turler)}\n\n" + _veri_kodu(slug, g, ogeler)),
        _md("## Modele giden mesajlar\n\nHer tür ve örnek için modele giden ilk isteğin mesajları, kayıttaki haliyle. "
            "Görseller ve sesler sitenin adresinden okunur."),
        _kod(_mesaj_kodu(slug, g, ogeler, mesajlar)),
        _md("## Kayıtlı cevaplar\n\nBüyük modelin Türkçe cevapları, türe ve örneğe göre. Sitedeki sahne bu cevapları "
            "gösterir; istek atan hücreler aşağıda ama bu defterin geri kalanı onlarsız da çalışır. Kaydı olmayan "
            "istekler None'dır ve oranlara girmez."
            + (" Araç döngülerinde her adımın çağrıları IZLER'de durur." if izler else "")),
        _kod(f"CEVAPLAR = {_python(cevaplar)}" + (f"\n\nIZLER = {_python(izler)}" if izler else "\n\nIZLER = {}")),
        _md("## Sıfırdan: HTTP isteği\n\nGroq'un ücretsiz katmanı için bir anahtar gerekir: console.groq.com'dan alınıp "
            "GROQ_API_KEY ortam değişkenine konur. İstek yalnızca Python'un standart kütüphanesiyle atılır. Kayıtlar "
            "sıcaklık 0 ile alındı, ama sunucudaki küçük farklar yüzünden aynı istek bugün biraz farklı bir cevap "
            "verebilir."),
        _kod(ISTEK + "\n\n\n" + _ag_kodu(slug, g), ("ag",)),
        _md("## Kütüphaneyle: OpenAI SDK\n\nAynı istek OpenAI'nin Python kütüphanesiyle. Kurulum: pip install openai."),
        _kod(_sdk_kodu(slug), ("kutuphane", "ag")),
        _md("## Puanlama\n\n" + metin["puanlama"]),
        _kod(puanlama_kaynagi(olcu + "\n" + PUANLAMA_EKI.get(slug, "")) + "\n\n\n" + olcu + PUANLAMA_EKI.get(slug, "")),
        _md("## Kendin dene\n\n" + metin["dene"]),
        _md("## Beklenen sayılar\n\nSitenin testleri bu hücrenin çıktısını sitedeki hesapla karşılaştırır: her türün "
            "oranı ve seçilen cevabın ölçüsü. Kayıt yoksa -1 yazılır."),
        _kod(
            f'''import json

ANA = {json.dumps(ANA[slug])}


def oran(tur):
    v = [olcu(tur, CEVAPLAR[tur][o["id"]], o, IZLER.get(o["id"]))[ANA] for o in OGELER
         if CEVAPLAR[tur][o["id"]] is not None]
    return sum(float(x) for x in v) / len(v) if v else -1


def hesapla(t, i):
    o = OGELER[i]
    c = CEVAPLAR[TURLER[t]][o["id"]]
    secilen = -1 if c is None else float(olcu(TURLER[t], c, o, IZLER.get(o["id"]))[ANA])
    return [oran(x) for x in TURLER] + [secilen]


sonuc = []
for t in range(len(TURLER)):
    for i in (0, len(OGELER) - 1):
        sonuc.append({{"girdi": {{"tur": t, "oge": i}}, "sonuc": hesapla(t, i)}})
print(json.dumps(sonuc))''',
            ("beklenen",),
        ),
    ]
    return hucreler


# --- Model çağırmayan konular -----------------------------------------------------------------------------


def sohbet_defteri() -> list:
    metin = _metin("sohbet-asistani")
    v = json.loads((ao.CIKTI / "araclar-sohbet-asistani.json").read_text(encoding="utf-8"))
    sohbetler = [{"id": s["id"], "mesajlar": s["mesajlar"], "tokenlar": s["tokenlar"]} for s in v["sohbetler"]["tr"]]
    sablon = sinif_kaynagi("sohbet_sablonu", ("TARIH", "SISTEM", "sablon"))
    return [
        _md(metin["giris"]),
        _md("## Örnekler\n\n" + metin["ornekler"]),
        _kod(f"SISTEM_MESAJI = {json.dumps(v['sistem']['tr'], ensure_ascii=False)}\n\nSOHBETLER = {_python(sohbetler)}"),
        _md("## Her turda giden geçmiş\n\nModel durumsuzdur: her turda sistem mesajı ve o ana kadarki bütün mesajlar "
            "yeniden gönderilir."),
        _kod('''def gecmis(sohbet, tur):
    """tur. kullanıcı mesajında modele giden mesajlar."""
    mesajlar = [["system", SISTEM_MESAJI]]
    n = 0
    for rol, metin in sohbet["mesajlar"]:
        mesajlar.append([rol, metin])
        if rol == "user":
            n += 1
            if n == tur:
                return mesajlar
    raise ValueError(tur)


for m in gecmis(SOHBETLER[0], 2):
    print(m[0], ":", m[1][:60])'''),
        _md("## Sıfırdan: sohbet şablonu\n\n" + metin["puanlama"]),
        _kod(sablon + '\n\n\nprint(sablon(gecmis(SOHBETLER[0], 1))[-300:])'),
        _md("## Kütüphaneyle: tiktoken\n\ngpt-oss'un tokenlayıcısı açıktır; tiktoken'da o200k_harmony adıyla durur. "
            "Kurulum: pip install tiktoken. Sayılar SOHBETLER'deki kayıtlı tokenlarla aynı çıkar."),
        _kod('''import tiktoken

e = tiktoken.get_encoding("o200k_harmony")
s = SOHBETLER[0]
for tur in range(1, len(s["tokenlar"]) + 1):
    print(tur, len(e.encode(sablon(gecmis(s, tur)), allowed_special="all")))''', ("kutuphane",)),
        _md("## Kendin dene\n\n" + metin["dene"]),
        _md("## Beklenen sayılar\n\nSitenin testleri bu hücrenin çıktısını sitedeki hesapla karşılaştırır: seçilen "
            "sohbetin her turunda modele giden token sayısı."),
        _kod('''import json

print(json.dumps([{"girdi": {"oge": i}, "sonuc": SOHBETLER[i]["tokenlar"]} for i in (0, len(SOHBETLER) - 1)]))''',
             ("beklenen",)),
    ]


def api_defteri() -> list:
    metin = _metin("api")
    v = json.loads((ao.CIKTI / "araclar-api.json").read_text(encoding="utf-8"))
    konu = (KLASOR / "api" / "konu.ts").read_text(encoding="utf-8")
    fiyatlar = []
    for satir in konu.splitlines():
        satir = satir.strip()
        if satir.startswith("{ ad: { tr: '"):
            ad = satir.split("tr: '")[1].split("'")[0]
            g, c = satir.split("fiyat: [")[1].split("]")[0].split(",")
            fiyatlar.append([ad, float(g), float(c)])
    tarih = konu.split("FIYAT_TARIHI = '")[1].split("'")[0]
    return [
        _md(metin["giris"]),
        _md("## İş\n\n" + metin["ornekler"]),
        _kod(f"# İki ünitenin kayıtlarında büyük modele giden istekler.\nUNITELER = {_python(v['uniteler'])}\n\n"
             'IS = {k: sum(u["buyuk"][k] for u in UNITELER.values() if "buyuk" in u) for k in ("istek", "giris", "cikis")}\n'
             "print(IS)"),
        _md(f"## Fiyatlar\n\nDolar, milyon token başına giriş ve çıkış. {tarih} tarihinde sağlayıcıların fiyat "
            "sayfalarından alındı; fiyatlar değişir, kullanmadan önce güncelini kontrol et.\n\n" + metin["puanlama"]),
        _kod(f"FIYATLAR = {_python(fiyatlar)}\n\n\n"
             "def maliyet(giris, cikis, fiyat_giris, fiyat_cikis):\n"
             "    return (giris * fiyat_giris + cikis * fiyat_cikis) / 1e6\n\n\n"
             'for ad, g, c in FIYATLAR:\n    print(ad, round(maliyet(IS["giris"], IS["cikis"], g, c), 4))'),
        _md("## Sıfırdan: hız sınırında yeniden denemek\n\nÜcretsiz katmanın dakikalık ve günlük sınırları var. Sınır "
            "aşılınca sunucu 429 döner ve yanıtın retry-after başlığında ne kadar bekleneceğini yazar. sor bu süre kadar "
            "bekleyip yeniden dener; başlık yoksa bekleme her denemede ikiye katlanır. Cevapla birlikte gelen usage "
            "alanı isteğin gerçek token sayılarını verir; maliyet bu sayılarla hesaplanır."),
        _kod('''import json, os, time
import urllib.error
import urllib.request

URL = "https://api.groq.com/openai/v1/chat/completions"


def sor(mesajlar, deneme=5):
    govde = json.dumps({"model": "openai/gpt-oss-120b", "messages": mesajlar, "reasoning_effort": "low"}).encode()
    for i in range(deneme):
        istek = urllib.request.Request(URL, govde, {
            "Authorization": "Bearer " + os.environ["GROQ_API_KEY"],
            "Content-Type": "application/json", "User-Agent": "neuron101"})
        try:
            with urllib.request.urlopen(istek) as y:
                c = json.load(y)
            return c["choices"][0]["message"]["content"], c["usage"]
        except urllib.error.HTTPError as h:
            if h.code != 429:
                raise
            # Hız sınırı: cevap ne kadar bekleneceğini söyler; söylemezse bekleme her denemede ikiye katlanır.
            time.sleep(float(h.headers.get("retry-after", 2 ** i)))
    raise RuntimeError("hız sınırı aşılamadı")


cevap, kullanim = sor([{"role": "user", "content": "Merhaba"}])
print(cevap, kullanim["prompt_tokens"], kullanim["completion_tokens"])''', ("ag",)),
        _md("## Kütüphaneyle: Anthropic SDK\n\nAnthropic'in Python kütüphanesi geçici hatalarda kendisi yeniden dener; "
            "anahtar ANTHROPIC_API_KEY ortam değişkeninden okunur. Kurulum: pip install anthropic."),
        _kod('''import anthropic

istemci = anthropic.Anthropic(max_retries=5)
c = istemci.messages.create(model="claude-opus-5-5", max_tokens=1024,
                            messages=[{"role": "user", "content": "Merhaba"}])
print(c.content[0].text)
print(c.usage.input_tokens, c.usage.output_tokens)''', ("kutuphane", "ag")),
        _md("## Kendin dene\n\n" + metin["dene"]),
        _md("## Beklenen sayılar\n\nSitenin testleri bu hücrenin çıktısını sitedeki hesapla karşılaştırır: her modelde "
            "işin maliyeti ve seçilen modelde kat ile çarpılmış maliyet."),
        _kod('''import json


def hesapla(m, kat):
    hepsi = [maliyet(IS["giris"], IS["cikis"], g, c) for _, g, c in FIYATLAR]
    return hepsi + [hepsi[m] * kat]


print(json.dumps([{"girdi": {"model": m, "kat": k}, "sonuc": hesapla(m, k)}
                  for m, k in ((0, 1), (1, 30), (len(FIYATLAR) - 1, 1000))]))''', ("beklenen",)),
    ]


def defter(hucreler: list) -> dict:
    for i, h in enumerate(hucreler):
        h["id"] = f"d{i:02d}"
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
    g = ap.gorevler()
    kayit = ao.kayitlar()
    isler = ap.isler(g)
    sluglar = sys.argv[1:] or sorted(p.parent.name for p in KLASOR.glob("*/defter.json"))
    uret(sluglar, g, kayit, isler)


def uret(sluglar: list, g: dict, kayit: dict, isler: list) -> None:
    for slug in sluglar:
        if slug == "sohbet-asistani":
            h = sohbet_defteri()
        elif slug == "api":
            h = api_defteri()
        else:
            h = olculen_defter(slug, g, kayit, isler)
        dosya = KLASOR / slug / "defter.ipynb"
        dosya.write_text(json.dumps(defter(h), ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(f"{slug}/defter.ipynb: {dosya.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
