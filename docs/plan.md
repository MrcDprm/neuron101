# Neuron 101: plan

Yapay zekayı en temelden adım adım animasyonla anlatan açık kaynak site. Konular ders ders değil, yapay zekanın en iyi öğrenildiği sırayla tek bir yol olarak dizilir. Adım motoru Root 101 ile ortaktır ve `@root101/cekirdek` paketinden gelir; çizim, renkler ve içerik bu repoya aittir.

## Yol: 15 ünite, 153 konu

| # | Ünite | Konular |
|---|---|---|
| 1 | Matematik temelleri | Vektör, vektör toplama ve ölçekleme, nokta çarpım, matris çarpımı, matris dönüşümü, özdeğer ve özvektör, türev, zincir kuralı, kısmi türev ve gradyan, olasılık ve Bayes, dağılımlar ve entropi |
| 2 | Arama ile çözmek | Ajan ve ortam, problemi arama olarak kurmak, BFS, DFS, uniform cost search, sezgisel fonksiyon, A*, minimax, alfa-beta budama, kısıt sağlama |
| 3 | Örnekten öğrenmek | Kural yazmak ve örnekten öğrenmek, veri, özellik ve etiket, doğrusal regresyon, kayıp fonksiyonu, en küçük kareler, gradyan inişi, öğrenme oranı, çok değişkenli regresyon, eğitim, doğrulama ve test, aşırı ve eksik öğrenme, regresyon ölçütleri |
| 4 | Sınıflandırma | Lojistik regresyon, ikili çapraz entropi, kNN, Naive Bayes, karar ağacı, topluluk yöntemleri, SVM, kernel hilesi, karışıklık matrisi ve ölçütler, ROC eğrisi |
| 5 | Sıfırdan sinir ağı | Nöron, aktivasyon fonksiyonları, perceptron öğrenme kuralı, tek doğrunun sınırı, gizli katman, ileri yayılım, hesaplama grafiği, geri yayılım, softmax ve çapraz entropi, eğitim döngüsü, rakam tanıyan ağ, kendin çiz |
| 6 | Doğadan ilham alan optimizasyon | Optimizasyon arazisi, tepe tırmanma, tavlama benzetimi, genetik algoritma, seçim yöntemleri, gezgin satıcı, ağı genetik algoritmayla eğitmek, parçacık sürüsü, karınca kolonisi, yapay arı kolonisi, gri kurt |
| 7 | Etiketsiz öğrenmek | Etiketsiz veri, k-means, k'yı seçmek, hiyerarşik kümeleme, DBSCAN, PCA |
| 8 | Derin ağları eğitmek | Kaybolan ve patlayan gradyan, başlangıç ağırlıkları, momentum, RMSProp ve Adam, öğrenme oranı planı, L1 ve L2 düzenlileştirme, dropout, batch normalization, erken durdurma |
| 9 | Görüntü işleme | Dijital görüntü, örnekleme ve niceleme, renk uzayları, geometrik dönüşümler, nokta işlemleri, histogram ve eşitleme, evrişim, yumuşatma filtreleri, kenar bulma, Canny, Fourier dönüşümü, eşikleme ve Otsu, morfoloji, bölge tabanlı segmentasyon |
| 10 | Evrişimli ağlar | Evrişim katmanı, stride ve padding, pooling, kanallar, ağ katman katman ne görür, LeNet ve AlexNet, VGG ve Inception, ResNet, transfer öğrenme, veri artırma |
| 11 | Bilgisayarlı görü | Arka plan çıkarma, HOG ile klasik tanıma, sınırlayıcı kutu ve IoU, non-maximum suppression, iki aşamalı tespit, tek aşamalı tespit, anlamsal segmentasyon, nesne takibi |
| 12 | Diziler | Dizi verisi, tokenizasyon, kelime gömmeleri, RNN, zamanda geri yayılım, LSTM ve GRU, kodlayıcı ve çözücü, dikkat mekanizması, self-attention, transformer bloğu, dil modeli metni nasıl üretir |
| 13 | Üretici modeller | Autoencoder, gürültü giderici autoencoder, varyasyonel autoencoder, kısıtlı Boltzmann makinesi, derin inanç ağları, GAN, GAN eğitim sorunları |
| 14 | Prompt mühendisliği | Sohbet şablonu, açık talimat, bağlam vermek, rol ve sistem promptu, örneklerle anlatmak, çıktı biçimi, adım adım düşünme, görevi bölmek, örnekleme, halüsinasyonu azaltmak, prompt injection, promptu ölçmek |
| 15 | Yapay zeka araçlarıyla çalışmak | Sohbet asistanı, bağlam penceresi, belgeyle çalışmak ve RAG, projeler, talimatlar ve bellek, araç kullanımı, ajanlar, kod asistanları, görsel ve ses girdisi, çıktıyı doğrulamak, gizlilik ve güvenlik, API ile kendi uygulaman |

Karşılaştırma sayfaları: BFS ve DFS, A* ve uniform cost, regresyon ve sınıflandırma, gradyan inişi ve genetik algoritma, sigmoid ve ReLU, k-means ve hiyerarşik kümeleme, elle yazılan filtre ve öğrenilen filtre, iki aşamalı ve tek aşamalı tespit, RNN ve transformer, autoencoder ve GAN.

Kaynak kitaplar: Deisenroth, Faisal ve Ong, Mathematics for Machine Learning; Russell ve Norvig, Artificial Intelligence: A Modern Approach; Karaboğa, Yapay Zeka Optimizasyon Algoritmaları; James, Witten, Hastie, Tibshirani ve Taylor, ISLP; Goodfellow, Bengio ve Courville, Deep Learning; Prince, Understanding Deep Learning; Gonzalez ve Woods, Digital Image Processing.

## Konu sayfası

1. Başlık: İngilizce terim, Türkçe karşılığı, ünite, levha numarası, zorluk, süre, adım sayısı
2. Önce bunları bil
3. Tek cümlelik tanım
4. Sahne: en üstte, tam genişlikte, çizimli; 6-12 adım, oynat, duraklat, adım çubuğu
5. Kod paneli: sıfırdan ve kütüphaneyle sekmeleri, adımda yanan satırlar, değişkenlerin o anki değerleri, Colab'da aç bağlantısı
6. Hesap kutusu
7. Kendin dene
8. Çözümlü sınav sorusu
9. Kendini sına
10. Kitapta nerede
11. İlgili konular

## Sahne türleri

Piksel tablası, ağ, nokta düzlemi, arazi, harita ve ağaç, matris tezgahı, grafik tahtası, gündelik nesneler, dizi bandı. Her türün bir kez çizilen nesne kütüphanesi `packages/cizim` içindedir.

## Görsel kimlik: Atlas kesiti

Her konu bir atlas levhasıdır. Çizimler mürekkeple çizilmiş harita ve jeoloji kesiti gibidir.

| Ad | Hex | Görevi |
|---|---|---|
| Adaçayı kağıt | #EAEEE6 | Sayfa zemini |
| Levha kağıdı | #F4F6F1 | Sahne içi yüzey |
| Mürekkep | #22302B | Çizgiler ve metin |
| Toprak tonları | #EDE6CF, #D8C9A1, #C5AE80, #AE9268, #957A5B, #7E6550 | Değer ve yükseklik |
| Göl mavisi | #4F7FA0 | İkinci sınıf, negatif değer |
| Rota kırmızısı | #B5452F | Anlatılan ve hareket eden şey |
| Pirinç | #D3A62A | Arazide gezen top ve ajanlar |

Yazı: Schibsted Grotesk; kod ve sayılarda Martian Mono; sahne etiketleri italik. Hiçbir şey üst üste binmez, bunu otomatik çakışma testi denetler.

## Teknoloji

Astro, React, TypeScript, `@root101/cekirdek`, Zod, Pagefind, KaTeX, Shiki, d3-contour, Vitest, Playwright, Vercel. Site statiktir, hesap ve veritabanı yoktur. Küçük algoritmalar tarayıcıda TypeScript ile çalışır; büyük modellerin değerleri defterlerde bir kez üretilip JSON olarak konur. Her konunun `defter.ipynb` dosyası GitHub Actions'ta çalıştırılır ve sitedeki sayılarla karşılaştırılır.

Çekirdek npm'de yayınlanana kadar `vendor/` klasöründeki paketten kurulur; yayınlanınca bağımlılık `^0.1.0` olur.

## İş planı

1. Repo kurulumu
2. Site iskeleti ve atlas çizim kütüphanesinin ilk parçaları
3. Ünite 1-13, ünite ünite; her ünite kendi branch'inde
4. Son tarama
5. Yayın: 13 ünite bitince site bir kerede açılır
6. SEO
7. README tamamlama
8. v1.0.0
9. Ünite 14 ve 15; model cevapları kayıtlıdır, kararlar 010 ve 011'de
10. README ve SEO güncellemesi, sonra v1.1.0
