# SEO

Amaç: yapay zekayı, makine öğrenmesini ya da tek bir kavramı öğrenmek için arama yapan biri Neuron 101'i bulsun. Site iki dilli olduğu için kelimeler iki dilde seçildi. Genel kelimelerde rekabet yüksek; asıl trafik her konunun kendi adından ve sorusundan, örneğin gradyan inişi nedir, beklenir.

## Anahtar kelimeler

### Türkçe

Genel, ana sayfa için:
- yapay zeka öğren
- yapay zeka dersleri
- makine öğrenmesi dersleri
- derin öğrenme dersleri
- yapay zeka sıfırdan
- interaktif yapay zeka eğitimi
- ücretsiz yapay zeka kursu
- yapay zeka animasyonla öğren
- prompt mühendisliği dersleri
- yapay zeka araçları nasıl çalışır

Uzun ve belirli, konu sayfaları için. Her biri bir konunun başlığında geçer:
- gradyan inişi nedir
- geri yayılım nedir
- eğitim döngüsü nedir, sinir ağı nasıl öğrenir
- A* algoritması nedir
- k-means algoritması nedir
- karar ağacı nedir
- evrişim nedir
- evrişim katmanı nedir
- LSTM ve GRU nedir
- self-attention
- transformer bloğu
- GAN
- autoencoder
- genetik algoritma nedir
- Canny kenar bulma nedir
- iyi bir prompt nasıl yazılır
- sistem promptu nedir
- few-shot prompting nedir
- chain of thought nedir
- yapay zeka halüsinasyonu nedir
- prompt injection nedir
- ChatGPT gibi sohbet asistanları nasıl çalışır
- bağlam penceresi nedir
- RAG nedir
- yapay zeka ajanı nedir
- yapay zeka API maliyeti

### English

General, for the home page:
- learn artificial intelligence from scratch
- interactive machine learning tutorial
- deep learning course free
- neural network visualization
- machine learning explained visually
- prompt engineering course
- how AI tools work

Long and specific, for topic pages. Each one appears in a topic title:
- what gradient descent is
- what backpropagation is
- what a training loop is, how a neural network learns
- what the A* algorithm is
- what the k-means algorithm is
- what a decision tree is
- what is convolution
- what is a convolutional layer
- what LSTM and GRU are
- self-attention
- transformer block
- GAN generator and discriminator
- autoencoder
- what a genetic algorithm is
- Canny edge detector
- how to write a good prompt
- what a system prompt is
- few-shot prompting
- chain of thought prompting
- what AI hallucination is
- what prompt injection is
- how chat assistants like ChatGPT work
- what a context window is
- what RAG is
- what an AI agent is
- AI API cost

## Sayfalarda nasıl kullanıldı

- **Başlık:** Ana sayfada yapay zekayı en temelden adım adım öğrenmek. Konu sayfalarında başlıkların çoğu konunun sorusudur, örneğin A* algoritması nedir, en kısa yol nasıl hızlı bulunur. Soru biçiminde olmayanlar konunun adıyla başlar, örneğin GAN: birbirine karşı eğitilen üretici ve ayırıcı. Konunun adı ya da aranan kelime başta durur; uzun başlıkları Google kısaltsa da o kısım görünür kalır. Bazı başlıklarda aranan soru iki noktadan sonra gelir, örneğin Açık talimat: iyi bir prompt nasıl yazılır.
- **Açıklama:** Meta açıklama, Open Graph açıklaması ve yapılandırılmış verideki açıklama aynı metindir. Konunun tanımının ilk cümlesi konunun adını taşıyorsa tanım kullanılır. Taşımıyorsa konunun metin dosyasına adla başlayan, 160 karakteri geçmeyen bir `aciklama` yazılır ve o kullanılır. Bir test her konuda açıklamanın ilk cümlesinde adın geçtiğini denetler.
- **Tek h1:** Her sayfada bir tane; konu sayfasında konunun adı.
- **Canonical ve hreflang:** Her sayfa kendi adresini, iki dildeki karşılığını ve varsayılan olarak Türkçeyi gösterir.
- **Site adresi:** Yalnızca `astro.config.mjs`'deki `site` ayarında yazılıdır. Canonical, site haritası, robots.txt ve yapılandırılmış veri adresi oradan alır.
- **Yapılandırılmış veri:**
  - Ana sayfada WebSite ve Course. WebSite iki dilde de alan adının kökünü gösterir.
  - Konu sayfalarında LearningResource ve BreadcrumbList: Neuron 101, ünite, konu. Ders, ana sayfadaki kursa aynı kimlikle bağlıdır.
  - Google kurs zengin sonucunu kaldırdı; Course verisi yine de sitenin bir kurs olduğunu anlatır.
- **Paylaşım kartı:** Open Graph ve X kartı, her dilde ayrı paylaşım görseli. Görseller `scripts/paylasim-gorseli.mjs` ile üretilir; ünite ve konu sayısını yol listesinden alır.
- **sitemap.xml ve robots.txt:** Site haritası bütün sayfaları iki dildeki karşılıklarıyla listeler. 404 sayfası haritada yoktur ve noindex taşır.
- **Kelime doldurma yok:** Metinler okuyan için yazıldı; anahtar kelime yalnızca doğal geçtiği yerde var.

## Search Console

Bu adımları kullanıcı yapar. Önce https://search.google.com/search-console adresinde miracdeprem.com için hangi mülk türünün eklendiğine bakılır.

**Ana alan adı Alan adı mülkü olarak, DNS ile eklendiyse:** Alt alan adı bu mülkün içindedir, ayrıca doğrulanmaz. Site haritası o mülkte gönderilir.

**Ana alan adı URL öneki mülkü olarak eklendiyse ya da hiç eklenmediyse:**
1. Mülk ekle, URL öneki seç ve `https://neuron101.miracdeprem.com` yaz.
2. Doğrulama için HTML etiketi yöntemi seçilir; verilen meta etiketi sitenin başlığına eklenir ve yayına alınır. Bir başka yol Alan adı mülkü seçip verilen TXT kaydını Vercel DNS'e eklemektir; bu yol bütün alt alan adlarını bir kerede kapsar.

**Sonra her iki durumda:**
1. Site haritaları bölümüne `https://neuron101.miracdeprem.com/sitemap.xml` gönderilir.
2. URL denetimi ile ana sayfa ve bir konu sayfası için dizine eklenme istenir.
