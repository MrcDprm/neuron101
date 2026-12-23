[English](README.md) | Türkçe

# Neuron 101

Neuron 101, yapay zekayı ve makine öğrenmesini en temelden adım adım animasyonla anlatan açık kaynak bir site. Matematikten başlayıp arama, makine öğrenmesi, sinir ağları, görüntü işleme, evrişimli ağlar, transformer ve üretici modeller üzerinden prompt mühendisliğine ve yapay zeka araçlarıyla çalışmaya kadar tek bir yol izler. Her konu bir sayfa: mekanizmayı adım adım izlersin, yanında o adımın kodu çalışır, sonra girdiyi değiştirip kendin denersin. Site Türkçe ve İngilizcedir.

Bir bilgisayar mühendisliği mezunu olarak, aldığım derslerden yola çıkarak yaptım: yapay zekaya giriş, olasılık ve istatistik, makine öğrenmesi, görüntü işleme ve derin öğrenme. Bu konuları izleyerek ve deneyerek öğrenmek isteyen öğrenciler için hazırlandı.

Canlı: [neuron101.miracdeprem.com](https://neuron101.miracdeprem.com)

## Özellikler

- 15 ünitede 153 konu, öğrenme sırasına göre tek bir yol, vektör ve türevden yapay zeka ajanlarına kadar
- Her konu için oynatılabilen, durdurulabilen, geri alınabilen ve adıma atlanabilen bir adım animasyonu
- Atlas levhası gibi çizilmiş sahneler: kayıp eğrisi bir vadi kesiti, sınıflar harita işaretleri, karar doğrusu bir sınır çizgisi
- Elle değiştirilen sahneler: labirente duvar çizmek, veri noktalarını taşımak, piksel boyamak, ağın okuması için rakam çizmek; adımlar senin girdinle yeniden hesaplanır
- Gerçek cevaplarla prompt mühendisliği: açık talimat, few-shot örnekler, sistem promptu, prompt injection ve halüsinasyon konuları, açık ağırlıklı modellerin kaydedilmiş cevaplarıyla ölçülür
- Yapay zeka araçlarının arkasındaki mekanizma: bağlam penceresi, RAG, bellek, araç kullanımı, ajanlar, kod asistanları ve API maliyeti
- Sahnenin yanında adımla birlikte yanan kod, iki biçimde: sıfırdan yazılmış hali ve scikit-learn, OpenCV, PyTorch, NetworkX ya da OpenAI istemcisi gibi bir kütüphaneyle yazılmış hali
- Her konunun Colab'da açılan bir Python defteri; sitedeki sayılar defterle aynı
- Matematik sekmesi, çözümlü bir sınav sorusu, açıklamalı kısa bir test ve konunun geçtiği kitap bölümleri
- Bütün ünite ve konuları tek ekranda gösteren harita biçiminde bir ana sayfa
- JavaScript olmadan da çalışır: her adım metin olarak yazılır, son adımın çizimiyle birlikte
- Klavye kontrolleri, ekran okuyucu desteği, hareketi azaltma desteği ve koyu tema
- Arama motoru için hazır sayfalar: iki dili kapsayan site haritası, yapılandırılmış veri ve paylaşım kartları

## Ekran Görüntüleri

| Ana sayfa | Bir konu sayfası |
|---|---|
| ![Bütün ünite ve konuların haritası](docs/ekran/anasayfa.png) | ![Gradyan inişi: top kayıp vadisinden inerken kod yanında çalışıyor](docs/ekran/gradyan-inisi.png) |

| Prompt mühendisliği | İngilizce sayfa |
|---|---|
| ![Açık talimat: prompt, modelin kaydedilmiş cevabı ve iki prompt türünün oranları](docs/ekran/acik-talimat.png) | ![İngilizce sürümde A* araması, f değerleriyle labirent](docs/ekran/a-star-en.png) |

| Telefon |
|---|
| <img src="docs/ekran/k-means-telefon.png" alt="Telefonda k-means, merkezler ortalamaya kayıyor" width="320"> |

## Kullanılan Teknolojiler

- Statik sayfalar için Astro, konu metinleri için MDX
- Oynatıcı ve sahneler için React ve TypeScript
- Root 101 ile ortak adım motoru ve bu proje için yazılmış SVG çizim katmanı
- Kayıp yüzeylerinin eş yükselti çizgileri için d3-contour
- İçerik doğrulama için Zod şemaları; her konu iki dilde aynı alanlara sahip olur
- NumPy, scikit-learn, OpenCV, PyTorch ve NetworkX ile Python defterleri
- Son iki ünitenin model cevapları için Groq üzerinden gpt-oss ve Whisper gibi açık ağırlıklı modeller; her cevap Python betikleriyle bir kez kaydedilir, site çalışırken hiçbir modeli çağırmaz
- Testler için Vitest, Playwright ve ESLint, CI için GitHub Actions
- Yayın için Vercel

## Kurulum ve Çalıştırma

Node.js 24 ve npm gerekir. Python 3 yalnızca `npm test` içindeki defter testleri için gerekir ve hiçbir Python paketi kurmak gerekmez. Testler onu `python` adıyla çağırır; adı `python3` olan sistemlerde `PYTHON=python3` ayarlanır.

```bash
git clone https://github.com/MrcDprm/neuron101.git
cd neuron101
npm ci
npm run dev
```

Site http://localhost:4321 adresinde açılır. API anahtarı gerekmez; `.env.example` içindeki anahtar yalnızca son iki ünitenin model cevaplarını yeniden kaydetmek içindir.

Kontroller:

```bash
npm run lint        # ESLint
npm run typecheck   # astro check
npm test            # birim testleri ve defter karşılaştırması
npx playwright install chromium
npm run test:e2e    # derleme, sonra masaüstü ve telefon boyutunda düzen testleri
```

Klasörler:

- `icerik/<ünite>/<konu>/`: her konu için bir klasör; `konu.ts` adımları hesaplar, `tr.mdx` ve `en.mdx` metinleri tutar, `defter.ipynb` defterdir
- `src/components/`: oynatıcı, sahneler ve sayfalar
- `packages/cizim/`: atlas çizim katmanı
- `kayitlar/`: son iki ünite için kaydedilmiş model cevapları; bunları kaydeden ve puanlayan betikler `scripts/` içindedir
- `docs/decisions/`: karar kayıtları

## Öğrendiklerim

- **Etkileşimli adacıklı statik site:** Astro ile her sayfa düz HTML, React yalnızca oynatıcı ve sahne için yükleniyor. 153 konuluk site bu sayede hafif kalıyor ve metin JavaScript yüklenmeden de okunuyor.
- **Veri olarak içerik:** Bir konu, adımlarını kendisi hesaplayan bir TypeScript dosyası ve onları anlatan iki metin dosyasından oluşuyor. Bir şema iki dilin de aynı alanlara sahip olduğunu denetliyor, ayrı bir test de Türkçe haliyle bırakılmış bir İngilizce başlığı yakalıyor. Eksik bir adım metni ya da çevrilmemiş bir başlık canlı siteye değil, testlere takılıyor.
- **Sayıları bir referansla karşılaştırmak:** Her konunun defteri CI'da çalışıyor ve sayıları sitedeki sayılarla karşılaştırılıyor. Görüntü işleme ve sinir ağlarında testler kendi yazdığım hesapları OpenCV ve PyTorch ile de karşılaştırıyor.
- **Prompt ölçmek:** Son iki ünitenin ölçüm yapılan konularında farklı prompt türleri aynı görev setiyle modele soruluyor ve her cevap bir kez kaydediliyor. Kayıt günlere yayılıyor; eksik cevap varsa sayfa bunu yazıyor. Cevapların neredeyse hepsini kod puanlıyor, sitedeki oranlar bu kayıtlardan hesaplanıyor. Böylece sitede API anahtarı ve sunucu yok, ziyaretçi sayısı maliyeti değiştirmiyor. Ücretsiz katmanın günlük sınırı yüzünden kayıt betiğini kaldığı yerden devam edecek biçimde yazdım.
- **Düzen testleri:** Playwright her sayfayı masaüstü ve telefon boyutunda açıyor; etiketler çakışıyor mu, başlıklar tek satıra sığıyor mu, alçak ekranda bir parça kırpılıyor mu ölçüyor. Düzen hatalarının birçoğunu göz değil bu testler buldu.
- **Erişilebilirlik:** Sahneleri klavyeyle kullanılır yaptım: ızgarada ok tuşlarıyla gezen ve hücresini ekran okuyucuya söyleyen bir imleç var, harita bölgeleri ve veri noktaları düğme gibi çalışıyor. Bir panel açılıp kapanınca odağın nereye gitmesi gerektiğini de öğrendim.
- **Sayfa ağırlığı:** JavaScript'i kapalı ziyaretçiler için yedek içerik her adımı çiziyordu ve bazı sayfalar 4 MB'ı geçiyordu. Yalnızca son adımı çizmek, hiçbir metni kaybetmeden en büyük sayfayı 1,2 MB civarına indirdi.
- **Statik sitede güvenlik başlıkları:** CSP script'lere yalnızca özetleriyle izin veriyor; bu yüzden satır içi stilleri kaldırdım ve yazı tiplerini ayrı dosya olarak bıraktım. CORS başlığını da sitenin kendi adresine sabitledim.
- **SEO:** İki dili kapsayan site haritası, canonical ve hreflang etiketleri, JSON-LD ve paylaşım görselleri. Site adresi tek bir ayardan geliyor; bütün tam adresler birlikte değişiyor.

## Katkıda Bulunma

Yeni bir konu, bir düzeltme ya da çeviri önerisi olan herkes katkıda bulunabilir. Bana mrcdprmm@hotmail.com adresinden ulaşabilir ya da bir pull request açabilirsin.

## Lisans

Kod ve defterler [MIT Lisansı](LICENSE) ile yayınlanır. Ders içeriği, yani metinler ve çizimler, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) ile yayınlanır.
