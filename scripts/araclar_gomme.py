"""Belgeyle çalışmak konusunun gömmeleri: yardım merkezinin makaleleri ve soruları için vektörler. Karar kaydı 011,
bölüm 3.

Groq gömme modeli sunmadığı için açık ağırlıklı intfloat/multilingual-e5-small, MIT lisanslı, bu bilgisayarda bir kez
çalıştırılır. Ağırlıklar ilk çalıştırmada Hugging Face'ten indirilir, yaklaşık 470 MB. Kurulu transformers ve torch
kullanılır, yeni bağımlılık yok. Vektörler normalleştirilir, dört ondalığa yuvarlanır ve
scripts/araclar_gomme.json'a yazılır. Benzerliği ve arama sonuçlarını araclar_ozetle.py önceden hesaplar; site
bu dosyayı okumaz.

  python -I scripts/araclar_gomme.py
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from araclar_plan import DILLER, GOMMELER, set_oku

MODEL = "intfloat/multilingual-e5-small"
# Modelin sürümü sabitlenir: aynı ağırlıklar her çalıştırmada aynı vektörleri verir.
SURUM = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
ONDALIK = 4


def gomme_uret(metinler: list) -> list:
    import torch
    from transformers import AutoModel, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(MODEL, revision=SURUM)
    model = AutoModel.from_pretrained(MODEL, revision=SURUM).eval()
    vektorler = []
    with torch.no_grad():
        for i in range(0, len(metinler), 16):
            girdi = tok(metinler[i : i + 16], padding=True, truncation=True, max_length=512, return_tensors="pt")
            cikti = model(**girdi).last_hidden_state
            # e5'in önerdiği gibi dikkat maskesiyle ortalama, sonra birim uzunluğa normalleştirme.
            maske = girdi["attention_mask"].unsqueeze(-1).float()
            ortalama = (cikti * maske).sum(1) / maske.sum(1)
            vektorler += torch.nn.functional.normalize(ortalama, dim=-1).tolist()
    return [[round(x, ONDALIK) for x in v] for v in vektorler]


def main() -> None:
    s = set_oku("yardim")
    if s is None:
        raise SystemExit("scripts/araclar_setleri/yardim.json yok")
    sonuc = {"model": MODEL, "surum": SURUM}
    for dil in DILLER:
        makaleler = s["makaleler"][dil]
        sorular = s["sorular"][dil]
        # e5 sorgu ve parçayı önekle ayırır; önek olmadan benzerlikler bozulur.
        metinler = [f"passage: {m['baslik']}\n{m['metin']}" for m in makaleler]
        metinler += [f"query: {q['soru']}" for q in sorular]
        v = gomme_uret(metinler)
        sonuc[dil] = {
            "makaleler": {m["id"]: v[i] for i, m in enumerate(makaleler)},
            "sorular": {q["id"]: v[len(makaleler) + i] for i, q in enumerate(sorular)},
        }
    GOMMELER.write_text(json.dumps(sonuc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{GOMMELER.relative_to(GOMMELER.parents[1])}: {GOMMELER.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
