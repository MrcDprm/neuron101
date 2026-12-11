# 009: Üretici modeller ünitesinin yapısı

Durum: onaylandı, 2026-12-11.

## Sorun

13. ünitede 7 konu var: autoencoder, gürültü giderici autoencoder, varyasyonel autoencoder, kısıtlı Boltzmann makinesi, derin inanç ağları, GAN, GAN eğitim sorunları. Adresleri ve adları `src/lib/yol.ts`'te zaten var. 2026-12-07 kararıyla ünite tek PR'da gelir. Bu yolun son ünitesidir; bitince 130 konu tamamlanır. Önceki ünitelerdeki modeller bir girdiye bir cevap veriyordu, bu ünitedekiler yeni veri üretir. Kod yazmadan altı şeyin kararlaştırılması gerekiyor:

1. Modellerin hangi veriyle öğreneceği.
2. Hangi modellerin betikte eğitileceği, hangi hesapların tarayıcıda yapılacağı.
3. Her konunun sahnesi ve girdileri.
4. GAN eğitim sorunlarının nasıl gösterileceği.
5. Kütüphane paneli ve testlerin neyle karşılaştırılacağı.
6. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Veri

**Seçenekler:**
1. MNIST. Üretici modellerin klasik örneği budur ve VAE ile GAN makalelerindeki şekiller onunla çizildi. Ama indirilmesi gerekir; 28 × 28'lik 70 bin görüntü defterlere ve siteye gömülemez.
2. 10. ünitenin 16 × 16 gri rakamları, ızgarada rastgele yerde.
3. Aynı şablonlardan 16 × 16 gri rakamlar, ortalanmış.

**Seçilen yol:** 3. Veri `scripts/evrisimli_egit.py`'nin kalem çizgisi şablonlarıyla üretilir; rakamlar 5. ünitedeki gibi ortalanır. Rakam ızgaranın herhangi bir yerine düşerse küçük bir üretici modelin kapasitesinin çoğu konumu öğrenmeye gider, şekil bulanık çıkar. MNIST de ortalanmıştır. Kısıtlı Boltzmann makinesi ve derin inanç ağları ikili birimlerle çalıştığı için bu iki konuda pikseller 0,5 eşiğiyle siyah beyaza çevrilir.

GAN eğitim sorunları için ikinci bir veri gerekir: düzlemde bir çember üstüne dizilmiş 8 Gauss kümesi. Metz ve diğerlerinin 2017'de mod çöküşünü gösterdiği örnektir. Rakamlarda bir modun kaybolduğunu görmek için üretilen yüzlerce rakamı saymak gerekir; düzlemde boş kalan küme bir bakışta görünür.

Kendin dene bölümlerinde kullanıcı 10. ünitenin çizim aracıyla 16 × 16 ızgaraya kendi rakamını çizer. Autoencoder onu yeniden kurar, gürültü giderici temizler, VAE gizli uzaydaki yerini gösterir, ayırıcı ne kadar gerçek bulduğunu söyler.

**Bedeli:** üretilmiş rakamlar gerçek el yazısı kadar çeşitli değildir; bu yüzden modellerin ürettikleri de gerçek modellerinkinden sade görünür. Metin bunu söyler ve gerçek modellerin boyutlarını yazar.

## 2. Eğitim ve hesap

**Seçilen yol:** önceki ünitelerdeki gibi öğrenen modeller `scripts/uretici_egit.py`'de PyTorch'la, float64'te ve sabit tohumla eğitilir. Ağırlıklar 4 basamağa yuvarlanır ve modele geri yazılır; ölçümler yuvarlanmış ağırlıklarla yapılır, site de aynı sayıları görür. Her model ayrı JSON dosyasındadır ve 150 kilobaytı geçmez. Eğitilenler:
- **Autoencoder:** 256 piksel, 32 birimlik ReLU katmanı, darboğaz, 32 birim, 256 sigmoid çıktı; ikili çapraz entropiyle. Darboğazı 2 ve 16 olan iki model. Yaklaşık 17 bin parametre. Kıyas için ilk 16 PCA bileşeni de betikte hesaplanır.
- **Gürültü giderici autoencoder:** aynı yapı, darboğaz 16. Her örneğe eğitimde ya sigma 0,4 Gauss gürültüsü eklenir ya da piksellerin yüzde 30'u sıfırlanır; hedef temiz rakamdır.
- **Varyasyonel autoencoder:** aynı yapı, kodlayıcı ortalama ve log varyans verir, gizli uzay 2 boyutlu. Kayıp yeniden kurma ile KL ıraksamasının toplamıdır.
- **Kısıtlı Boltzmann makinesi:** 256 görünür ve 64 gizli ikili birim. Torch'ta hazır bir RBM olmadığı ve gradyanı autograd'dan gelmediği için NumPy'da CD-1 ile eğitilir.
- **Derin inanç ağı:** ilk katman yukarıdaki RBM'dir. Onun 64 gizli birimine 10 etiket birimi eklenir ve üstüne 64 gizli birimli ikinci bir RBM yine CD-1 ile eğitilir. Hinton ve diğerlerinin 2006 düzenidir: etiket sabitlenince ağ o rakamı üretir.
- **GAN:** üretici 8 boyutlu gürültüden 64 birimlik ReLU katmanıyla 256 piksel üretir; ayırıcı 256 pikselden 64 birimlik LeakyReLU katmanıyla tek bir olasılık verir. Doymayan üretici kaybı ve Adam'la eğitilir. Eğitimin belli epoklarında sabit 16 gürültü vektörünün ürettiği rakamlar ve iki ağın kayıp eğrileri kaydedilir.
- **Düzlem GAN'ları:** 2 boyutlu gürültüden 2 boyutlu noktaya iki gizli katmanlı küçük üretici ve ayırıcı, üç yöntemle; ayrıntısı 4. bölümde. Her yöntemin belli epoklarındaki iki ağın ağırlıkları kaydedilir; ağlar küçük olduğu için bu birkaç bin sayıdır.

Tarayıcıda TypeScript ile yapılanlar, girdiler değişince anında yenilenir:
- autoencoder'ların, VAE'nin, GAN'ın ve düzlem GAN'larının ileri yayılımı;
- PCA ile yeniden kurma, bileşenler betikten gelir;
- gürültü ekleme, yeniden parametreleme ve KL terimi, tohumlu rastgele sayılarla;
- RBM'nin enerjisi, koşullu olasılıkları, Gibbs örneklemesi ve tek örnek için CD-1 güncellemesi;
- derin inanç ağında etiket sabitlenmiş Gibbs zinciri ve aşağı geçiş;
- iki gizli nokta arasında ara değerleme;
- doyan ve doymayan üretici kaybının gradyanı, formülden.

**Bedeli:** eğitim sahnede görünmez, yalnızca sonucu ve eğrileri görünür. Tek istisna RBM'dir: CD-1'in bir güncellemesi tek örnekte tarayıcıda hesaplanır. Derin inanç ağı yalnızca katman katman eğitilir; Hinton'un sonradan yaptığı uyanma ve uyku ince ayarı yapılmaz, metin bunu söyler.

## 3. Sahneler

Yeni sahne türü yok. Rakamlar piksel tahtasında, gizli uzaylar ve düzlem GAN'ları nokta düzleminde, mimariler ağ sahnesinde, kayıp eğrileri grafik tahtasında çizilir. VAE'nin gizli uzay ızgarası 8 × 8 küçük rakamdan oluşan tek bir 128 × 128 görüntü olarak piksel tahtasına konur; ayrı bir varlık gerekmez.

Var olan sahnelere eklenenler:
- **Nokta düzlemi:** boyama. Düzlem bir ızgaraya bölünür, her hücre bir sayıya göre toprak tonlarıyla boyanır. Ayırıcının o noktayı gerçek bulma olasılığı ve VAE'de gizli uzayın yoğunluğu bununla çizilir.
- **Ağ sahnesi:** 12. ünitenin blok ve vektör şeridi varlıkları yeterli: kodlayıcı, darboğaz ve çözücü blok, gizli kod vektör şerididir. RBM'nin iki katmanlı, katman içi bağlantısız grafiği var olan düğüm ve kenarlarla çizilir.

Hepsi çakışma testine girer. Varsayılan değerler uygulamada denenerek seçilir ve bu kayda Uygulamada başlığıyla yazılır.

- **Autoencoder, piksel tahtası ve ağ.** Rakam kodlayıcıdan geçip darboğaza sıkışır, çözücü onu yeniden kurar; girdi, kod ve çıktı yan yana. Darboğaz 2 iken rakamlar bulanık ve birbirine benzer, 16 iken keskin. Aynı sayıda PCA bileşeniyle yeniden kurma yan yanadır; 7. ünitenin PCA'sı doğrusaldır, autoencoder doğrusal değildir ve aynı boyutta daha az hata yapar. Hesap kutusunda iki yöntemin hatası yazar. Son adımda darboğazı 2 olan modelin kodları düzlemde rakamlarına göre renklenir; kümelerin arasında boşluklar vardır ve bir boşluktan alınan nokta anlamsız bir şekle dönüşür. Bu, VAE'ye geçişin sebebidir. Girdiler: rakam, darboğaz, düzlemde nokta.
- **Gürültü giderici autoencoder, piksel tahtası.** Rakama gürültü eklenir; düz autoencoder gürültüyü de kopyalamaya çalışır, gürültü giderici rakamı temiz kurar. 9. ünitenin Gauss yumuşatması da yanında durur: gürültüyü azaltır ama kenarları da bulanıklaştırır. Model rakamın neye benzediğini öğrendiği için silinmiş parçaları tamamlar. Hesap kutusunda üç yöntemin temiz rakama uzaklığı yazar. Girdiler: rakam, gürültü türü, gürültü düzeyi, tohum.
- **Varyasyonel autoencoder, nokta düzlemi ve piksel tahtası.** Kodlayıcı bir nokta değil, bir ortalama ve bir varyans verir. Yeniden parametreleme adım adım gösterilir: z eşittir mu artı sigma çarpı epsilon; rastgelelik epsilonda olduğu için gradyan mu ve sigmadan geçebilir. KL terimi kodları standart normale çeker; gizli uzayda boşluk kalmaz. Düzlemde sürüklenen nokta çözücüden rakam olarak çıkar; iki rakam arasında ara değerleme bir rakamın diğerine dönüştüğünü gösterir. Son adımda 8 × 8 ızgara bütün gizli uzayı rakam olarak gösterir. Hesap kutusunda yeniden kurma ve KL terimleri ayrı yazar. Girdiler: rakam, tohum, düzlemde nokta.
- **Kısıtlı Boltzmann makinesi, ağ ve piksel tahtası.** Görünür ve gizli katman arasında bağlantı var, katman içinde yok; bu yüzden bir katman verilince öbürünün birimleri birbirinden bağımsızdır. Enerji formülü ve ondan çıkan sigmoid koşullu olasılıklar gösterilir. Bir CD-1 adımı: rakamdan gizli birimler örneklenir, onlardan rakam yeniden kurulur, ağırlık farkı iki çarpımın farkıdır. 16 gizli birimin ağırlıkları 16 × 16 haritalar olarak çizilir; her biri bir kalem parçasına benzer. Son adımda gürültüden başlayan Gibbs zinciri 1, 10, 100 ve 1000 adımda bir rakama yaklaşır. Girdiler: rakam, gizli birim, Gibbs adımı, tohum.
- **Derin inanç ağları, ağ ve piksel tahtası.** İkinci RBM birincinin gizli birimlerini veri sayar ve onların üstünde eğitilir; ağ katman katman büyür. Kullanıcı bir rakam seçer, etiket birimi sabitlenir, üst RBM'de Gibbs zinciri döner, sonuç ilk katmanın ağırlıklarıyla aşağı iner ve o rakam çizilir. Metin tarihi anlatır: 2006'da bu katman katman ön eğitim derin ağları yeniden eğitilebilir yaptı; bugün ReLU, 8. ünitenin başlangıç ağırlıkları ve batch normalization bunu gereksiz kıldı. Hesap kutusunda ilk RBM'nin 64 özelliği üstünde eğitilen lojistik regresyonun doğruluğu ham piksellerdekiyle yan yana yazar. Girdiler: rakam, Gibbs adımı, tohum.
- **GAN, ağ, piksel tahtası ve grafik tahtası.** Üretici gürültüden rakam üretir, ayırıcı gerçek ve üretilmiş rakamları ayırmaya çalışır; ikisi birbirine karşı eğitilir. Kayıp formülü ve iki ağın sırayla güncellenmesi gösterilir. Kaydedilen epoklarda sabit 16 gürültünün ürettiği rakamlar lekeden şekle geçer; iki kayıp eğrisi grafik tahtasında. İki gürültü vektörü arasında ara değerleme. Ayırıcının skoru her rakamın altında yazar. Girdiler: epok, tohum, ara değerleme oranı.
- **GAN eğitim sorunları, nokta düzlemi ve grafik tahtası.** 4. bölümde.

## 4. GAN eğitim sorunları

**Seçenekler:**
1. Sorunları rakam GAN'ında göstermek: aynı ağ farklı ayarlarla eğitilir, üretilen rakamlar karşılaştırılır.
2. Düzlemdeki 8 kümede göstermek: gerçek noktalar, üretilen noktalar ve ayırıcının boyaması aynı düzlemde.

**Seçilen yol:** 2. Üç yöntem aynı veride, aynı ağlarla ve aynı tohumla eğitilir:
- **Doyan kayıp:** Goodfellow ve diğerlerinin makaledeki asıl minimax kaybı. Ayırıcı başta kolayca kazanır, log 1 eksi D'nin gradyanı sıfıra yaklaşır, üretici öğrenemez. Grafik tahtasında doyan ve doymayan kaybın gradyanı D'ye göre yan yana çizilir.
- **Doymayan kayıp:** aynı makalenin önerdiği eksi log D. Üretici öğrenir ama noktalar bir iki kümeye toplanır ve kümeden kümeye atlar; bu mod çöküşüdür.
- **WGAN-GP:** Gulrajani ve diğerlerinin 2017 yöntemi. Ayırıcı olasılık yerine bir puan verir, gradyan cezası onu düzgün tutar; üretilen noktalar 8 kümenin hepsine yayılır.

Epok çubuğu ilerledikçe üretilen noktalar düzlemde hareket eder, ayırıcının boyaması değişir. Hesap kutusunda üretilen noktaların kaç kümeye düştüğü ve kümelere uzaklığı yazar. Metin değerlendirme ölçütünü, FID'yi, yalnızca anlatır.

**Bedeli:** üç yöntemin beklenen davranışı küçük ağlarda her tohumda çıkmayabilir. Betik birkaç tohum dener; sahne seçilen tohumu, Uygulamada bölümü ölçülen sonuçları yazar. Sonuç beklenenden farklıysa metin ölçülen hali anlatır.

## 5. Kütüphane ve testler

**Seçilen yol:** sıfırdan paneli NumPy'dır. Kütüphane paneli konuya göre değişir:
- autoencoder, gürültü giderici ve VAE: PyTorch'un `nn.Module`'ü; autoencoder konusunda PCA için scikit-learn'ün `PCA`'sı;
- RBM: scikit-learn'ün `BernoulliRBM`'i; sitenin ağırlıkları `components_`, `intercept_hidden_` ve `intercept_visible_` alanlarına yüklenerek `transform` ve `gibbs` gösterilir. `BernoulliRBM` CD-1 değil kalıcı contrastive divergence ile öğrenir; panel bunu söyler;
- derin inanç ağı: güncel bir kütüphanesi yok; scikit-learn'ün iki `BernoulliRBM` ve `LogisticRegression`'dan kurulan `Pipeline`'ı beklenen çıktısız gösterilir;
- GAN ve düzlem GAN'ları: PyTorch; WGAN-GP'nin gradyan cezası `torch.autograd.grad` ile.

Testler:
- autoencoder'ların, VAE'nin, GAN'ın ve düzlem GAN'larının ileri yayılımı PyTorch'un float64 sonucuyla 1e-9 içinde aynı;
- PCA ile yeniden kurma scikit-learn'le 1e-9 içinde aynı;
- VAE'nin KL terimi ve yeniden parametrelemesi verilen epsilon için PyTorch'la aynı;
- RBM'nin koşullu olasılıkları `BernoulliRBM.transform` ve NumPy ile, serbest enerjisi NumPy ile 1e-9 içinde aynı; CD-1 güncellemesi ve Gibbs zinciri verilen rastgele sayılarla NumPy eşiyle birebir aynı;
- derin inanç ağının etiket sabitlenmiş zinciri aynı rastgele sayılarla NumPy eşiyle birebir aynı;
- doyan ve doymayan kaybın gradyanı autograd ile 1e-9 içinde aynı.

**Bedeli:** referans dosyası yerelde PyTorch ve scikit-learn kurulu olarak üretilir; ikisi de bu bilgisayarda kurulu. CI yalnızca JSON'u okur.

## 6. Dosyalar ve adlar

- `scripts/uretici_egit.py`: rakamların ve 8 kümenin üretimi, modellerin eğitimi.
- `scripts/uretici_referans.py`: testlerin referans sayıları, `tests/veri/uretici-referans.json`.
- `src/lib/uretici-*.json`: her model ayrı dosyada; her konu yalnızca kendi modelini yükler. Örnek rakamlar, PCA bileşenleri ve 8 kümenin noktaları `src/lib/uretici-veri.json`'da.
- `src/lib/autoencoder.ts`: autoencoder, gürültü, PCA ile yeniden kurma, VAE, KL, ara değerleme.
- `src/lib/boltzmann.ts`: RBM'nin enerjisi, koşullu olasılıkları, Gibbs örneklemesi, CD-1, derin inanç ağı.
- `src/lib/gan.ts`: üretici ve ayırıcının ileri yayılımı, kayıplar ve gradyanları, düzlem GAN'larının ölçümleri.
- `icerik/13-uretici-modeller/<slug>/`: `yol.ts`'teki 7 slug.

Varlık adları: nokta düzleminde boyama `boyama-<ad>`; düzlemde etiket yerleşiminin kullandığı zeminlerle karışmasın diye bu ad seçildi. Ağ sahnesinde 12. ünitenin `vektor-<ad>` ve `blok-<ad>` adları kullanılır.

Defterler ağırlıkları ilk kod hücresinde sayı listesi olarak taşır, önceki ünitelerdeki gibi.

Kaynaklar: Goodfellow, Bengio ve Courville, Deep Learning, 14. ve 20. bölümler; Prince, Understanding Deep Learning, 15. ve 17. bölümler; Smolensky 1986; Hinton 2002, contrastive divergence; Hinton ve Salakhutdinov 2006; Hinton, Osindero ve Teh 2006, derin inanç ağları; Vincent ve diğerleri 2008; Kingma ve Welling 2014; Goodfellow ve diğerleri 2014; Arjovsky ve diğerleri 2017; Gulrajani ve diğerleri 2017; Metz ve diğerleri 2017; Heusel ve diğerleri 2017, FID.

## PR

Tek branch, `feat/generative-models`. İçinde tek konulu commit'ler:
- karar kaydı;
- nokta düzleminin boyaması;
- eğitim betiği, veri ve hesap kütüphaneleri;
- konular, iki üç konuluk gruplar halinde;
- testler;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır.

## Uygulamada

**Sahneler hepsi piksel tahtasında.** Planda nokta düzlemi, ağ sahnesi ve grafik tahtası da vardı. Uygulamada yedi konunun hepsi piksel tahtasında kaldı:
- gizli uzaylar, 8 kümenin noktaları ve ayırıcının düzlemdeki puanı `sacilimAdres` ile tek bir raster görüntü olarak çizilir; ayırıcının puanı görüntünün zeminine boyanır;
- planlanan `boyama-` varlığı bu yüzden yazılmadı, nokta düzlemine dokunulmadı; PR'daki boyama commit'i de yok;
- GAN'ın kayıp eğrileri piksel tahtasının histogram varlığındaki iki eğriyle çizilir;
- dört görüntüyü yan yana koyan konular `uretici-sahnesi.ts`'teki ortak `DORTLU` düzenini kullanır.

Bedeli: düzlemdeki noktalar sürüklenemez; VAE ve autoencoder'da nokta girdi çubuklarıyla seçilir.

**Veri.** Rakamlar 10. ünitenin kalem şablonlarından çizildi. `scripts/evrisimli_egit.py`'deki `ciz`'e `ortala` seçeneği eklendi: şekil ızgaranın ortasına konur. Seçenek kapalıyken eski davranış ve rastgele sayı sırası aynı kalır, 10. ünitenin verisi değişmez.

**Ölçülen sonuçlar,** deneme rakamlarında, piksel başına ortalama kare hatayla:
- **Autoencoder:** darboğaz 2'de hata 0,023, aynı boyutta PCA 0,031; darboğaz 16'da 0,0054 ve 0,0095.
- **Gürültü giderici:** eğitimde her örneğin gürültü düzeyi 0 ile 0,5 arasında rastgele çekildi; planlanan sabit düzeyler yerine bu, sahnedeki üç düzeyin hepsinde iyi sonuç verdi. Gauss gürültüsü 0,5'te gürültülü rakamın hatası 0,115, düz autoencoder 0,062, gürültü giderici 0,017. Maske gürültüsü 0,5'te 0,045, 0,043 ve 0,018.
- **VAE:** deneme ortalaması yeniden kurma 39,3, KL 3,84, hata 0,021.
- **RBM:** yeniden kurma hatası 0,014. 64 gizli birimin olasılıkları üstünde eğitilen lojistik regresyon deneme rakamlarında 0,997 doğruluk, ham piksellerde 0,999; bu karşılaştırma planda DBN'deydi, RBM konusuna taşındı.
- **GAN:** 200 tur. Deneme rakamlarında ayırıcının ortalaması 0,64, üretilenlerde 0,30; son turun kayıpları 1,02 ve 1,05. Sahnedeki üretici, ağırlıkların 0,999 katsayılı hareketli ortalamasıdır; tek adımlık ağırlıklarla üretilen rakamlar belirgin biçimde kirliydi. Turlara göre örnekler ortalamasız üreticiden alındı, metin bunu söyler.
- **Düzlem GAN'ları:** 1000 gürültüden en az 10'u bir kümenin merkezine 0,2'den yakın düşerse küme yakalanmış sayılır. 8000. adımda dengeli eğitim 6 ya da 7, dengesiz eğitim 0, WGAN 8 küme yakalar. Sitedeki sayılar sitenin tohumlu gürültüsüyle ölçülür, betiğinkinden bir iki küme farklı olabilir.

**GAN eğitim sorunları planlanandan farklı kuruldu.** Üç kayıp yerine üç eğitim düzeni karşılaştırılır; doyan kayıp ayrı bir ölçümle gösterilir. Böylece mod çöküşü, dengeli bir eğitimle aynı kayıp kullanılırken görülür:
- **dengeli:** her turda bir ayırıcı, bir üretici adımı, doymayan kayıp;
- **dengesiz:** bir ayırıcı adımına beş üretici adımı; mod çöküşü bunda açıkça görünür, noktalar topluca yer değiştirir;
- **WGAN-GP:** bir üretici adımına beş eleştirmen adımı.

Sönen gradyan ayrı bir ölçümle gösterilir: üretici hiç eğitilmeden ayırıcı 2000 adım eğitildi, ayırıcının üretilenlere verdiği ortalama olasılık 0,00007. O anda doyan kaybın üreticiye gönderdiği gradyanın boyu 0,0010, doymayanınki 4,29. Planda anlar epoklarla sayılıyordu; düzlemde 0, 500, 1000, 2000, 4000 ve 8000. adım kaydedildi. FID anlatılmadı; küme sayısı aynı işi bu veride doğrudan görür.

**Girdiler planlanandan sade.** Ara değerleme ne VAE'de ne GAN'da girdi oldu; VAE'de düzlemde nokta seçmek, GAN'da tohum aynı şeyi gösteriyor. RBM'de Gibbs zinciri 50 adıma kadar 16 anda gösterilir, 1000 adım yerine; zincir bu sürede rakamdan rakama geçebildiği için yeterli. RBM'de 16 yerine 64 gizli birimin hepsinin ağırlığı çizilir.

**Plandan çıkarılanlar.** Şunlar yapılmadı:
- **Kendi rakamını çizmek:** Kendin dene bölümlerinde 10. ünitenin çizim aracı kullanılmadı. Her konunun sahnesi zaten birkaç girdiyle dolu; çizim aracı her konuda ayrı bir yerleşim ve test gerektirecekti. Kullanıcı rakamı girdi çubuğuyla seçer.
- **Gauss yumuşatma karşılaştırması:** gürültü giderici konusunda 9. ünitenin yumuşatması yanına konmadı; sahnede düz model ile gidericinin karşılaştırması tek başına yeterli oldu.
- **RBM'nin gizli birim ve Gibbs adımı girdileri:** gizli birimlerin hepsi ve zincirin 16 anı aynı anda çizildiği için ayrı girdiye gerek kalmadı; girdiler rakam ve tohum.
- **GAN'ın epok girdisi:** turlara göre örnekler tek bir görüntüde yan yana durduğu için girdi olmadı; girdiler tohum ve gerçek rakam.
- **DBN'de Pipeline ve LogisticRegression:** kütüphane paneli iki BernoulliRBM ile etiketi sabitlenmiş zinciri ve elle yazılan aşağı geçişi gösterir. Lojistik regresyon karşılaştırması RBM konusuna taşındığı için DBN panelinde yer almadı.
- **Uyanma ve uyku ince ayarı:** yapılmadı; DBN'in eğitim adımı bunu söyler.

RBM'nin kütüphane panelinde `partial_fit`'in üstündeki yorum, BernoulliRBM'in CD-1 değil kalıcı CD kullandığını söyler.

**Defterler.** Sitenin tohumlu üreteci, mulberry32 ve Box-Muller, defterlerin ilk hücresinde saf Python olarak yeniden yazıldı; aynı tohum defterde de aynı gürültüyü verir ve beklenen hücresi sitedeki sayılarla karşılaştırılabilir. Kütüphane hücreleri PyTorch ve scikit-learn kullanır: PCA ve BernoulliRBM'in eğitilmiş öznitelikleri elle doldurulur. scikit-learn'ün RBM'sinde görünür birimlerin ortalamasını veren hazır bir yöntem olmadığı için DBN'nin aşağı geçişi defterde elle yazıldı.
