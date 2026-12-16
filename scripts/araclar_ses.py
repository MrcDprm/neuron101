"""Görsel ve ses girdisi konusunun konuşma kayıtları: metni bilinen kısa cümleler, Piper ses sentezleyicisiyle
bu bilgisayarda seslendirilir. Karar kaydı 011, bölüm 2 ve 5.

Piper kurulu olmalı, pip install piper-tts; sesler ~/.cache/piper-sesler altında durur ve projeye girmez.
Türkçe ses dfki'dir, CC BY-NC-SA 4.0: ticari olmayan kullanıma izin verir, kaynak gösterilir ve üretilen sesler
aynı lisansla paylaşılır. Dosyalar public/araclar/ses/ altına mp3 olarak, set scripts/araclar_setleri/ses.json'a
yazılır. mp3'e çevirmek için ffmpeg gerekir. Metinlerde rakam yoktur: Whisper sayıyı rakamla yazınca kelime hata
oranı yazım farkını hata sayardı.

  python -I scripts/araclar_ses.py
"""

import json
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from araclar_plan import KOK, SETLER

KLASOR = KOK / "public" / "araclar" / "ses"
SESLER = Path.home() / ".cache" / "piper-sesler"
SES_MODELLERI = {
    "tr": {"dosya": "tr/tr_TR/dfki/medium/tr_TR-dfki-medium.onnx", "ad": "dfki",
           "lisans": "CC BY-NC-SA 4.0", "kaynak": "https://github.com/marytts/dfki-ot-data"},
    "en": {"dosya": "en/en_US/joe/medium/en_US-joe-medium.onnx", "ad": "joe",
           "lisans": "CC0", "kaynak": "https://github.com/OHF-Voice/voice-datasets"},
}

CUMLELER = {
    "tr": [
        ("s01", "Siparişim hala kargoya verilmedi, ne zaman yola çıkacağını öğrenebilir miyim?"),
        ("s02", "Yarın sabah dokuzda toplantı odasında bütçe konusunu konuşacağız."),
        ("s03", "Kırmızı kapaklı defterden iki tane, mavi kalemden de bir kutu istiyorum."),
        ("s04", "Şifremi unuttum ve hesabıma giremiyorum, yardım eder misiniz?"),
        ("s05", "Eskişehir'deki şubeniz cumartesi günleri kaçta kapanıyor?"),
        ("s06", "Fatura adresimi değiştirmem gerekiyor çünkü geçen ay taşındım."),
        ("s07", "Çocuğum için resim yapabileceği kalın kağıtlı bir blok arıyorum."),
        ("s08", "Ürün kırık geldi, kutunun fotoğrafını e-postayla gönderdim."),
        ("s09", "Öğrenci indirimi internet siparişlerinde de geçerli mi?"),
        ("s10", "Lütfen beni öğleden sonra arayın, sabahları derste oluyorum."),
    ],
    "en": [
        ("s01", "My order still has not been shipped, can you tell me when it will leave?"),
        ("s02", "Tomorrow morning at nine we will discuss the budget in the meeting room."),
        ("s03", "I would like two of the red notebooks and a box of blue pens."),
        ("s04", "I forgot my password and cannot get into my account, can you help me?"),
        ("s05", "What time does your Eskisehir branch close on Saturdays?"),
        ("s06", "I need to change my billing address because I moved last month."),
        ("s07", "I am looking for a sketch pad with thick paper for my child."),
        ("s08", "The product arrived broken and I sent a photo of the box by email."),
        ("s09", "Does the student discount also apply to online orders?"),
        ("s10", "Please call me in the afternoon, I am usually in class in the mornings."),
    ],
}


def mp3e_cevir(wav: Path, mp3: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise SystemExit("ffmpeg bulunamadı")
    subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "48k",
                    "-map_metadata", "-1", "-fflags", "+bitexact", str(mp3)], check=True)


def main() -> None:
    from piper_tts import PiperVoice

    KLASOR.mkdir(parents=True, exist_ok=True)
    # Piper her çalıştırmada birebir aynı sesi üretmeyebilir. Ses değişirse kaydın anahtarı da değişir ve istek
    # yeniden gider; bu yüzden dosyası olan dil yeniden üretilmez, yalnızca eksik dil eklenir.
    eski_dosya = SETLER / "ses.json"
    eski = json.loads(eski_dosya.read_text(encoding="utf-8"))["ogeler"] if eski_dosya.exists() else {}
    ogeler = {}
    for dil, model in SES_MODELLERI.items():
        if dil in eski and all((KOK / o["dosya"]).exists() for o in eski[dil]):
            ogeler[dil] = eski[dil]
            continue
        ses = PiperVoice.load(str(SESLER / model["dosya"]))
        ogeler[dil] = []
        for kimlik, metin in CUMLELER[dil]:
            mp3 = KLASOR / f"{dil}-{kimlik}.mp3"
            with tempfile.TemporaryDirectory() as klasor:
                wav = Path(klasor) / "ses.wav"
                with wave.open(str(wav), "wb") as w:
                    ses.synthesize_wav(metin, w)
                with wave.open(str(wav), "rb") as w:
                    sure = round(w.getnframes() / w.getframerate(), 2)
                mp3e_cevir(wav, mp3)
            ogeler[dil].append({"id": kimlik, "metin": metin, "dosya": mp3.relative_to(KOK).as_posix(), "sure": sure})
    cikti = {
        "_not": "Görsel ve ses girdisi konusunun konuşma kayıtları; scripts/araclar_ses.py üretir, elle düzenlenmez.",
        "sesler": {dil: {k: v for k, v in m.items() if k != "dosya"} for dil, m in SES_MODELLERI.items()},
        "ogeler": ogeler,
    }
    (SETLER / "ses.json").write_text(json.dumps(cikti, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    boyut = sum(p.stat().st_size for p in KLASOR.glob("*.mp3"))
    print(f"{sum(len(v) for v in ogeler.values())} ses, {boyut // 1024} KB")


if __name__ == "__main__":
    main()
