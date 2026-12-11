# SEO

Amaç: yapay zekayı, makine öğrenmesini ya da tek bir kavramı öğrenmek için arama yapan biri Neuron 101'i bulsun. Site iki dilli olduğu için kelimeler iki dilde seçildi. Genel kelimelerde rekabet yüksek; asıl trafik her konunun kendi sorusundan, örneğin gradyan inişi nedir, beklenir.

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

Uzun ve belirli, konu sayfaları için. Her konu sayfasının başlığı bu kalıpta bir sorudur:
- gradyan inişi nedir
- geri yayılım nasıl çalışır
- sinir ağı nasıl öğrenir
- A* algoritması nedir
- k-means nedir
- karar ağacı nasıl çalışır
- evrişimli sinir ağı nedir
- transformer nedir
- attention mekanizması nedir
- GAN nedir
- autoencoder nedir
- genetik algoritma nedir
- Canny kenar bulma nasıl çalışır
- yapay zeka animasyonla
- makine öğrenmesi Python kodu

### English

General, for the home page:
- learn artificial intelligence from scratch
- interactive machine learning tutorial
- deep learning course free
- neural network visualization
- machine learning explained visually

Long and specific, for topic pages. Every topic title is a question of this kind:
- what is gradient descent
- how backpropagation works
- A* search algorithm explained
- k-means clustering interactive
- how a convolutional neural network works
- what is a transformer
- attention mechanism explained
- what is a GAN
- autoencoder explained
- genetic algorithm explained
- Canny edge detection step by step

## Sayfalarda nasıl kullanıldı

- **Başlık:** Ana sayfada yapay zekayı en temelden adım adım öğrenmek. Konu sayfalarında konunun sorusu, örneğin A* algoritması nedir, en kısa yol nasıl hızlı bulunur. Kelime başta durur; uzun başlıkları Google kısaltsa da soru görünür kalır.
- **Açıklama:** Konunun tanımı. Tanımın ilk cümlesi kavramı adıyla tanımlar; Google uzun açıklamayı kısaltınca da kelime ilk cümlede kalır. Bu yüzden ayrı bir kısa açıklama yazılmadı.
- **Tek h1:** Her sayfada bir tane; konu sayfasında konunun adı.
- **Canonical ve hreflang:** Her sayfa kendi adresini, iki dildeki karşılığını ve varsayılan olarak Türkçeyi gösterir.
- **Yapılandırılmış veri:**
  - Ana sayfada WebSite ve Course.
  - Konu sayfalarında LearningResource ve BreadcrumbList: Neuron 101, ünite, konu.
- **Paylaşım kartı:** Open Graph ve Twitter kartı, her dilde ayrı paylaşım görseli.
- **sitemap.xml ve robots.txt:** Site haritası bütün sayfaları iki dildeki karşılıklarıyla listeler. 404 sayfası haritada yoktur ve noindex taşır.
- **Kelime doldurma yok:** Metinler okuyan için yazıldı; anahtar kelime yalnızca doğal geçtiği yerde var.

## Search Console

Bu adımları kullanıcı yapar:
1. https://search.google.com/search-console adresinde Mülk ekle, Alan adı yerine URL öneki seç ve `https://neuron101.miracdeprem.com` yaz.
2. Doğrulamada DNS yöntemi kullanılır: Vercel DNS'e verilen TXT kaydı eklenir. Ana alan adı zaten doğrulanmışsa alt alan adı kendiliğinden doğrulanır.
3. Site haritaları bölümüne `sitemap.xml` yazılıp gönderilir.
4. URL denetimi ile ana sayfa ve bir konu sayfası için dizine eklenme istenir.
