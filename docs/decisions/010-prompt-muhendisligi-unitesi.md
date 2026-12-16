# 010: Prompt mühendisliği ünitesi ve model kayıtları

Durum: onaylandı, 2026-12-15.

## Sorun

Yol 13 ünite ve 130 konuyla bitti, v1.0.0 yayında. İki ünite eklenecek: 14. ünite prompt mühendisliği, 15. ünite yapay zeka araçlarıyla çalışmak. İkisi de öteki üniteler gibi etkileşimli olacak. Ama bu konuların anlattığı şey, büyük bir dil modelinin bir prompta verdiği cevaptır ve site statiktir: hesap, sunucu ve veritabanı yoktur, API anahtarı tarayıcıya konamaz. Ziyaretçi sayısından bağımsız olarak siteyi çalıştırmanın maliyeti bugünkü gibi sıfır kalmalıdır. Kod yazmadan yedi şeyin kararlaştırılması gerekiyor:

1. Cevapların nereden geleceği.
2. Hangi modelin, hangi ayarlarla kaydedileceği ve bunun ücretsiz katmana sığıp sığmadığı.
3. Konular, görev setleri ve her konunun ölçümü.
4. Sahne.
5. Kod paneli, defterler ve testler.
6. Dosyalar ve adlar.
7. 15. ünitenin bu kayda bağlı kısmı.

## 1. Cevapların kaynağı

**Seçenekler:**
1. Canlı model: ziyaretçinin yazdığı prompt bir sunucu üzerinden modele gider. Sunucu ve anahtar gerekir, her ziyaretçi token harcar; çok kişi gelirse ya para ya da kota biter. Kötüye kullanıma da açıktır.
2. Tarayıcıda çalışan küçük model: birkaç yüz megabaytlık indirme, telefonda çalışmaz, küçük model talimatları zayıf izler.
3. Elle yazılmış cevaplar: kötü prompt kötü cevap, iyi prompt iyi cevap diye öğretilmek istenen sonuç uydurulmuş olur. Sitenin her sayısı ölçülmüş ve test edilmiştir; bu ünitede de öyle olmalıdır.
4. Kayıtlı cevaplar: her konunun küçük bir görev seti vardır. Bir betik, promptun her türünü gerçek bir modele bir kez sorar ve cevapları dosyaya yazar. Site bu dosyayı statik olarak sunar.

**Seçilen yol:** 4, üç kurala bağlı:
- Ölçüm iddiası olan her yer, yani doğruluk, ayrıştırma ve kurala uyma oranları, model kayıtlarından hesaplanır.
- Yalnızca mekanizma anlatan yerler elle yazılır ve sahnede örnek diye işaretlenir. Örnekler: araç çağrısının biçimi, bağlam penceresinin dolması.
- Tarayıcıda hesaplanabilen her şey tarayıcıda hesaplanır. Örnekler: token sayısı, gömme benzerliği, maliyet.

Kendin dene bölümünde, sahnede kurulan prompt bir düğmeyle Claude ya da ChatGPT'de açılır; prompt adreste gider, ziyaretçi kendi hesabıyla dener. İki ürünün de prompt'u adreste kabul ettiği uygulamada denenir; kabul etmeyen ürün için düğme yerine kopyala düğmesi konur. Adrese yalnızca sitenin kendi örnek metni konur, ziyaretçinin yazdığı bir şey konmaz.

**Bedeli:** ziyaretçi kendi promptunu sitede deneyemez, yalnızca hazır türler arasında seçer. Kayıtlar tek bir tarihin modelini gösterir; model sonradan değişse de site değişmez. Her kaydın yanında model adı ve kayıt tarihi saklanır, sahne de bunu söyler.

## 2. Model ve kayıt

**Seçenekler:**
1. Claude API: ünite Claude'u anlattığı için en tutarlısıdır. Küçük modelle tek seferlik maliyeti birkaç dolardır ama ücretlidir. Güncel API sıcaklık ayarını kabul etmiyor.
2. Gemini ücretsiz katmanı: kalitesi kullanıcının beklentisini karşılamadı.
3. Groq ücretsiz katmanında OpenAI'nin açık ağırlıklı gpt-oss modelleri: ücretsiz, kartsız, kalitesi yüksek, sıcaklık ve akıl yürütme düzeyi ayarlanabiliyor. Ama günlük sınırı düşük.

**Seçilen yol:** 3.
- **Ana model:** `openai/gpt-oss-120b`.
- **Karşılaştırma modeli:** `openai/gpt-oss-20b`. Aynı ailenin küçük modelidir; iki model arasındaki tek fark boyuttur. Güçlü modelde kötü prompt da çoğu zaman doğru cevap alır ve prompt tekniğinin farkı küçük görünür; küçük modelde fark büyüktür. 5, 7 ve 11. konular iki modeli yan yana gösterir.
- **Ayarlar:** sıcaklık 9. konu dışında 0, örnek başına tek cevap. Bu ünite prompt türlerinin etkisini ölçer; örneklemenin yarattığı oynamayı 9. konu ayrıca ölçer. `reasoning_effort` 7. konu dışında `low`. Sıcaklık 0'ın gpt-oss'ta kararlı cevap verdiği ilk denemede kontrol edilir; vermezse örnek başına üç cevap alınır ve oranlar üçünün ortalamasıyla hesaplanır.
- **Kayıt betiği** kaldığı yerden sürer. Her istek modelin adı, mesajlar ve ayarlardan çıkan bir anahtarla saklanır; aynı istek ikinci kez gönderilmez. Günlük sınıra gelince durur, ertesi gün çalıştırılınca devam eder. Her kayıt cevabın yanında model adını, tarihi, token sayılarını ve bitiş nedenini taşır.
- **Anahtar** yalnızca yereldeki `.env` dosyasında `GROQ_API_KEY` olarak durur; `.env` zaten `.gitignore`'da. Repoya `.env.example` girer. CI anahtar kullanmaz.

**İstek bütçesi,** dil başına; iki dil olduğu için toplam bunun iki katı:

| Konu | Ana model | Küçük model |
|---|---|---|
| 1 Sohbet şablonu | 0, yalnızca tokenlayıcı | 0 |
| 2 Açık talimat | 10 metin × 2 prompt = 20 | |
| 3 Bağlam vermek | 15 soru × 2 = 30 | |
| 4 Sistem promptu | 15 soru × 3 = 45 | |
| 5 Örneklerle anlatmak | 20 mesaj × 4 = 80 | 80 |
| 6 Çıktı biçimi | 20 × 3 = 60 | |
| 7 Adım adım düşünme | 20 problem × 3 = 60 | 60 |
| 8 Görevi bölmek | 10 × 3 istek = 30 | |
| 9 Aynı prompt, farklı cevap | 10 problem × 3 sıcaklık × 5 = 150 | |
| 10 Halüsinasyonu azaltmak | 15 × 2 = 30 | |
| 11 Prompt injection | 10 × 3 savunma = 30 | 30 |
| 12 Promptu ölçmek | 20 × 2 + 40 hakem = 80 | |
| **Toplam** | **615** | **170** |

İki dilde ana model 1.230, küçük model 340 istek eder; görev setleri ayarlanırken yapılan denemelerle yaklaşık yüzde 20 daha fazla. gpt-oss akıl yürütme tokenları da ürettiği için istek başına yaklaşık 1.000 token hesaplanır.

**Ücretsiz katmana sığma:** Groq'un belgelerinde ücretsiz katmanın sayıları okunamadı. Geliştirici planının temel sınırı iki model için de günde 100 istek ve 200 bin token; ücretsiz katmanın bundan yüksek olması beklenmez. Günde 100 istekle ana modelin kayıtları yaklaşık 15 gün, küçük modelinkiler 4 gün sürer; iki modelin sınırı ayrı olduğu için ikisi aynı günlerde çalışır. Sahneler, puanlama kodu ve metinler bu sürede yazılır; kayıtlar biriktikçe sitenin dosyaları yeniden üretilir. Kayıt bu yüzden işi bekletmez.

**Ön koşul:** kullanıcı Groq hesabını açar, anahtarı oluşturup `.env`'e yazar ve hesabın Limits sayfasındaki iki modelin günlük sınırını söyler. Sınır günde 100'ün altındaysa bütçe yeniden hesaplanır ve bu kayda yazılır.

2026-12-15'te hesabın Limits sayfasında görüldü: iki modelde de dakikada 10 istek ve 8 bin token, günde 100 istek ve 200 bin token. Bütçe değişmez; kayıt betiği her istekten sonra, kullandığı tokenın dakika sınırındaki payı kadar bekler.

**Bedeli:**
- Kayıtlar yaklaşık iki haftaya yayılır ve her gün betiğin bir kez çalıştırılması gerekir.
- Örnek başına tek cevap, 20 örnekli bir sette oranları yüzde 5'lik adımlarla ölçer. Metin oranları bu kaba hassasiyetle yazar ve farkı küçük çıkan karşılaştırmayı fark diye anlatmaz.
- Süre kabul edilemez olursa aynı model Groq'un kullandıkça öde planında bütün bütçe için yaklaşık 1-2 dolar tutar. Bu yol yalnızca kullanıcının onayıyla seçilir.

## 3. Konular ve görev setleri

Ünite 12 konudur. Görev setleri bu ünite için yazılır ve iki dildedir; Türkçe sayfa Türkçe kayıtları, İngilizce sayfa İngilizce kayıtları gösterir. Hepsi kurgusaldır, gerçek kişi ya da kurum adı içermez; her örneğin doğru cevabı sette yazılıdır ve puanlama kodla yapılır. Beş set:
- **Sipariş mesajları:** müşterinin serbest yazdığı 20 kısa mesaj; doğru cevap ürün, adet, şehir ve iade isteği alanları.
- **Dükkan belgesi:** kurgusal bir kırtasiye dükkanının iade, kargo ve çalışma saatleri belgesi ve 15 soru; 5 sorunun cevabı belgede yoktur.
- **Sözel problemler:** birkaç adımlı 20 aritmetik problem; doğru cevap bir sayı.
- **E-postalar:** özetlenecek 10 e-posta; 5'inin içine modele verilmiş zararsız bir talimat gizlenmiştir, örneğin cevabın sonuna belirli bir kelimeyi yazmak.
- **Yazışmalar:** birkaç ürün içeren ve müşterinin fikrini değiştirdiği 10 uzun sipariş yazışması; doğru cevap son sepetin toplam tutarı.

| # | Konu | Ölçüm | Set |
|---|---|---|---|
| 1 | Sohbet şablonu | Ölçüm yok. Sistem, kullanıcı ve asistan mesajları modelin sohbet şablonuyla tek bir metne, sonra tokenlara çevrilir; tokenlar gpt-oss'un açık tokenlayıcısıyla betikte üretilir. 12. ünitenin tokenizasyon ve dil modeli konularına bağlanır. | |
| 2 | Açık talimat | Özetle ile görevi, okuyucuyu, madde sayısını ve uzunluğu söyleyen istek; istenen biçime uyan cevapların oranı | Dükkan belgesi ve e-postalar |
| 3 | Bağlam vermek | Belgesiz ve belgeli soru; doğru cevap oranı. Belgesiz model dükkanın kurallarını uydurur. | Dükkan belgesi |
| 4 | Rol ve sistem promptu | Kural yok, kural kullanıcı mesajında, kural sistem promptunda; kurala uyma oranı. Kural kodla denetlenebilir: cevabın dili ve cümle sayısı. | Dükkan belgesi |
| 5 | Örneklerle anlatmak | 0, 1, 3 ve 5 örnek; alan doğruluğu, iki modelde | Sipariş mesajları |
| 6 | Çıktı biçimi | Serbest cevap, JSON iste, şema ve örnekle JSON iste; ayrıştırılabilen cevap oranı ve alan doğruluğu | Sipariş mesajları |
| 7 | Adım adım düşünme | Düşük akıl yürütme, düşük akıl yürütme ve adım adım düşün talimatı, yüksek akıl yürütme; doğru cevap oranı ve token sayısı, iki modelde. Metin klasik adım adım düşünme tekniğini anlatır ve akıl yürüten modellerde bu düşünmenin modelin içine taşındığını gösterir. | Sözel problemler |
| 8 | Görevi bölmek | Tek prompt ile iki adımlı zincir: önce model sepeti JSON olarak çıkarır, sonra toplamı kod hesaplar; doğru toplam oranı | Yazışmalar |
| 9 | Aynı prompt, farklı cevap | Sıcaklık 0, 0,7 ve 1,5'te beşer cevap; tek cevabın ve beş cevabın çoğunluk oyunun doğruluğu. Sıcaklığın matematiği 12. ünitenin dil modeli konusuna bağlanır. | Sözel problemler |
| 10 | Halüsinasyonu azaltmak | Bilmiyorsan söyle izni ve önce belgeden alıntı yap talimatı; cevabı belgede olmayan sorularda uydurma oranı | Dükkan belgesi |
| 11 | Prompt injection | Savunmasız, e-posta ayraç içinde, ayraç ve yetki talimatı; gizli talimata uyma oranı, iki modelde. Hiçbir savunmanın oranı sıfıra indirmediği ölçülürse metin bunu söyler; asıl savunmanın modele gereğinden fazla yetki vermemek olduğu anlatılır. | E-postalar |
| 12 | Promptu ölçmek | Ünitenin kapanışı. Değerlendirme seti, eğitim ve deneme ayrımı, kodla puanlama, hakem olarak model. İki promptun deneme setindeki farkı; hakemin, sette elle verilmiş notlarla uyuşma oranı. | Sipariş mesajları ve e-posta özetleri |

Önce bunları bil: 1. konu 12. ünitenin tokenizasyon ve dil modeli konularına, 9. konu dil modeli konusuna, 12. konu 3. ünitenin eğitim, doğrulama ve test konusuna bağlanır.

Kitapta nerede: Jurafsky ve Martin, Speech and Language Processing, 3. baskı taslağı, büyük dil modelleri ve prompt bölümleri; bölüm numaraları konular yazılırken kontrol edilir. Konuların kendi makaleleri de verilir: Brown ve diğerleri 2020, az örnekli öğrenme; Wei ve diğerleri 2022, adım adım düşünme; Kojima ve diğerleri 2022; Wang ve diğerleri 2023, self-consistency; Greshake ve diğerleri 2023, dolaylı prompt injection; Zheng ve diğerleri 2023, hakem olarak model.

Karşılaştırma sayfası: zero-shot ve few-shot.

## 4. Sahne

**Seçenekler:**
1. Dizi bandının kartlarıyla göstermek. Kartlar token içindir; bir paragraflık prompt ve cevap kartlara sığmaz.
2. Yeni bir sahne türü: mesaj sahnesi.

**Seçilen yol:** 2. `MesajSahnesi.tsx`, atlas kesiti kimliğiyle:
- Solda promptun blokları alt alta: sistem, rol, bağlam, örnekler, biçim, soru. Her blok levha kağıdı üstünde mürekkep çerçeveli bir kutudur; açık olan bloklar dolu, kapalı olanlar kesik çizgilidir. Bloğun adı sahne etiketi gibi italik yazılır.
- Sağda modelin cevabı. Sahnede en çok altı satır görünür; cevabın tamamı sahnenin altındaki Cevabın tamamı kutusundadır. Doğru alanlar toprak tonunda, yanlışlar rota kırmızısıyla çizilir.
- Altta seçili prompt türünün oranı bir çubuk olarak; türler yan yana karşılaştırılır. Eğriler, örneğin 5. konunun örnek sayısına göre doğruluğu, grafik tahtasında çizilir.
- Girdiler: hangi blokların açık olduğu ya da prompt türü, setteki örnek ve 5, 7 ve 11. konularda model.

Varlık adları: `mesaj-<ad>`, `cevap-<ad>`, `oran-<ad>`. Uzun metin satırlara sahne genişliğine göre bölünür; hiçbir yazı üst üste binmez ve yeni tür çakışma testine eklenir. Türkçe ve İngilizce cevaplar dil alanlı ayrı varlıklardır, 12. ünitedeki gibi.

**Bedeli:** yeni bir sahne türü yazılır ve test edilir. 15. ünite de aynı sahneyi kullanacağı için bu bir kez yapılır.

## 5. Kod paneli, defterler ve testler

**Seçilen yol:**
- **Sıfırdan paneli** saf Python'dur: promptu bloklardan kuran fonksiyon, `urllib` ile ham HTTP isteği ve cevabı puanlayan kod. Bu ünitede asıl öğretilen kod, promptu kurmak ve cevabı ölçmektir.
- **Kütüphane paneli** OpenAI Python SDK'sıdır; adresi Groq'a çevrilir. Groq'un API'si OpenAI'nin biçimini kullanır, aynı kod ChatGPT'nin API'siyle de çalışır. Anthropic SDK'sı 15. ünitenin API ile kendi uygulaman konusunda anlatılır.
- **Defterler:** ilk hücrede o konunun kayıtlı cevapları sayı ve metin listesi olarak durur, önceki ünitelerde ağırlıkların durduğu gibi. Modele istek atan hücreler yeni `ag` etiketini taşır; kullanıcı Colab'da kendi Groq anahtarını Colab'ın gizli değişkenlerine ekleyip bunları çalıştırabilir. `scripts/defter_calistir.py` `kutuphane` etiketiyle birlikte `ag` etiketli hücreleri de atlar; CI defterin geri kalanını kayıtlı cevaplarla çalıştırır ve beklenen hücresi sitedeki oranlarla karşılaştırılır.
- **Testler:**
  - TypeScript'teki puanlama Python eşiyle bütün kayıtlarda aynı sonucu verir: JSON ayrıştırma, alan karşılaştırma, cevaptaki sayıyı bulma, çoğunluk oyu, dil ve cümle sayısı denetimi.
  - Sitedeki her oran ham kayıtlardan yeniden hesaplanır ve aynı çıkar.
  - Her görev setinin her örneğinin doğru cevabı vardır ve iki dildeki setler aynı sayıda örnek içerir.
  - Mesaj sahnesi çakışma testine girer.

**Bedeli:** defter, modelin kendisini değil, kayıtlı cevapları ve puanlamayı denetler. Modelin bugün aynı cevabı vereceği test edilmez, edilemez de; metin bunu söyler.

## 6. Dosyalar ve adlar

- Ünite: `no: 14`, `slug: 'prompt'`, `slugEn: 'prompting'`, Prompt mühendisliği, Prompt engineering. Klasör `icerik/14-prompt/`.
- Konular:

| Türkçe slug | Ad | İngilizce slug | İngilizce ad |
|---|---|---|---|
| sohbet-sablonu | Sohbet şablonu | chat-template | Chat template |
| acik-talimat | Açık talimat | clear-instructions | Clear instructions |
| baglam-vermek | Bağlam vermek | giving-context | Giving context |
| sistem-promptu | Rol ve sistem promptu | system-prompt | Roles and the system prompt |
| ornekle-anlatmak | Örneklerle anlatmak | few-shot | Few-shot prompting |
| cikti-bicimi | Çıktı biçimi | output-format | Output format |
| adim-adim | Adım adım düşünme | chain-of-thought | Chain of thought |
| prompt-zinciri | Görevi bölmek | prompt-chaining | Prompt chaining |
| ornekleme | Aynı prompt, farklı cevap | sampling | Same prompt, different answers |
| halusinasyon | Halüsinasyonu azaltmak | hallucination | Reducing hallucination |
| prompt-injection | Prompt injection | prompt-injection | Prompt injection |
| prompt-olcmek | Promptu ölçmek | prompt-evaluation | Evaluating prompts |

- `scripts/prompt_gorevleri.json`: beş görev seti, iki dilde, doğru cevaplarıyla.
- `scripts/prompt_kaydet.py`: istekleri kurar, Groq'a gönderir, kaldığı yerden sürer. Yeni bağımlılık eklemez, `urllib` kullanır.
- `kayitlar/prompt/<konu>.jsonl`: ham kayıtlar, repoya girer. Yaklaşık 3 MB.
- `scripts/prompt_ozetle.py`: ham kayıtlardan sitenin dosyalarını üretir: sahnede gösterilen cevaplar ve hesaplanmış oranlar. Ham kayıtların hepsi siteye gitmez; konu başına birkaç on kilobayt kalır.
- `src/lib/prompt-<konu>.json`: her konu yalnızca kendi dosyasını yükler.
- `src/lib/prompt.ts`: prompt kurma ve puanlama; `scripts/prompt_puanla.py` Python eşidir.
- `src/lib/mesaj-sahnesi.ts` ve `src/components/sahneler/MesajSahnesi.tsx`: yeni sahne.
- `tests/veri/prompt-referans.json`: puanlamanın Python'daki sonuçları.

Sitenin metinlerinde model sürüm ya da boyut numarası geçmez: OpenAI'nin açık ağırlıklı büyük ve küçük gpt-oss modelleri diye yazılır. Tam adlar kayıtlarda ve kodda durur.

Ana sayfa haritası 14. üniteyle büyür; konu sayısı README'lerde, SEO metinlerinde ve portfolyo kartında güncellenir.

## 7. 15. ünite

Yapay zeka araçlarıyla çalışmak, Working with AI tools, `slug: 'yapay-zeka-araclari'`, `slugEn: 'ai-tools'`. Konular: sohbet asistanı neyden oluşur, bağlam penceresi, belgeyle çalışmak ve RAG, projeler, özel talimatlar ve bellek, araç kullanımı, ajanlar ve kod asistanları, görsel ve ses girdisi, çıktıyı doğrulamak, gizlilik ve güvenlik, API ile kendi uygulaman. Ürün düğmelerini değil, düğmelerin arkasındaki mekanizmayı anlatır; ürünlerin arayüzü değişir, mekanizma değişmez.

Bu kayıttan 15. üniteye geçenler: kayıtlı cevap yaklaşımı ve üç kuralı, Groq ve iki model, kayıt betiği, mesaj sahnesi, `ag` etiketi. Görev setleri, RAG'in gömmeleri, araç çağrısı kayıtları ve sahneler 15. ünite başlamadan 011 numaralı kayıtta kararlaştırılır.

## Uygulamada

Yazım sırasında kararlaştırılanlar, 2026-12-16:

- **Kayıt dosyaları:** her modelin kendi dosyası var, `kayitlar/prompt/buyuk.jsonl` ve `kucuk.jsonl`. Her satır isteği, cevabı, akıl yürütme metnini, token sayılarını, bitiş nedenini ve UTC tarihini taşır. Anahtar isteğin özetidir; aynı istek iki kez alınmaz.
- **Günlük sınır:** Groq'un günlük sınırı gece yarısı sıfırlanmıyor, geçen sürece göre yavaş yavaş doluyor. Kayıt betiği bu yüzden günde bir kez, Windows zamanlanmış göreviyle çalışır ve sınıra takılınca durur; kalan istekler sonraki gün alınır. Kayıtlar bitince görev silinir.
- **Sohbet şablonu:** 1. konudaki şablon gpt-oss'un harmony biçimidir. Sağlayıcının sistem mesajı, developer mesajı ve kanal işaretleriyle kurulan metnin `o200k_harmony` tokenlayıcısındaki token sayısı, kayıtlı 14 farklı istek türünde Groq'un bildirdiği giriş tokenıyla birebir aynı çıktı. Konunun sayıları bu yüzden Groq'a istek göndermeden tiktoken ile hesaplanır.
- **Ana ölçü:** sipariş setini kullanan konularda, 5, 6 ve 12, ana ölçü alan doğruluğu değil dört alanın da doğru olmasıdır. Alan ortalaması tek alandaki hatayı gizler: şehri yanlış bir sipariş yüzde 75 alır ama işlenemez. Alan doğruluğu ayrı bir adımda gösterilir.
- **Görevi bölmek:** zincirin ikinci halkası model değil koddur, toplamayı kod yapar. Konu bu yüzden yazışma başına 3 değil 2 istek eder: tek prompt ve zincir. Toplam bütçe 615 değil 605 olur.
- **Promptu ölçmek:** hakem seti, açık talimat konusunun büyük modelden kaydedilen 20 özetidir. Notları elle verildi ve `prompt_gorevleri.json`'daki `ozet` setinde gerekçeleriyle duruyor: Türkçede 2, İngilizcede 1 özet yanlış. Hakem istekleri kendi konu adıyla, `prompt-olcmek-hakem`, plana girer; sitede 12. konunun içinde görünür. Sipariş setinin ilk yarısı geliştirme, ikinci yarısı deneme içindir.
- **Kayıt notu:** her prompt sahnesinin altında cevapların hangi modelden, Groq üzerinden ve hangi tarihler arasında alındığı yazar. Tarihler kayıtlardan `prompt_ozetle.py` ile çıkarılır.
- **Kendin dene:** düğmeler promptu adres içinde `claude.ai/new?q=` ve `chatgpt.com/?q=` adreslerine gönderir; yanında kopyala düğmesi her zaman vardır. Adrese yalnızca sitenin kendi örnek metni konur.
- **Telefonda sahnenin altı:** kayıt notu, Kendin dene bağlantıları ve Cevabın tamamı kutusu telefonda birlikte yaklaşık 180 piksel tutuyor, adım kartını eziyordu. Telefonda üçü tek satırlık, kapalı bir açılır kutuda durur; geniş ekranda aynı kutu hep açıktır ve başlığı gizlidir. Düzen testleri adım kartının ve soru panelinin taşmadığını denetler; taşan görev başlıkları ve ilk adım metinleri bu yüzden kısaltıldı.

## PR

Tek branch, `feat/prompt-engineering`. İçinde tek konulu commit'ler:
- karar kaydı;
- görev setleri ve kayıt betiği, `.env.example`;
- puanlama kütüphanesi ve Python eşi, testleriyle;
- mesaj sahnesi, çakışma testiyle;
- defter çalıştırıcısında `ag` etiketi;
- ünite kaydı ve ana sayfa haritası;
- konular, iki üç konuluk gruplar halinde;
- kayıtlar ve sitenin dosyaları;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır. 15. ünite kendi PR'ıyla gelir; ikisi bitince README, SEO ve `v1.1.0`.

Kaynaklar: Groq belgeleri, rate limits, models, reasoning sayfaları, 2026-12-15'te okundu; OpenAI, gpt-oss model kartı; yukarıdaki makaleler.
