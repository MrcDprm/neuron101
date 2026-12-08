# 006: Evrişimli ağlar ünitesinin yapısı

Durum: onaylandı, 2026-12-07.

## Sorun

10. ünitede 10 konu var: evrişim katmanı, stride ve padding, pooling, kanallar, ağ katman katman ne görür, LeNet ve AlexNet, VGG ve Inception, ResNet, transfer öğrenme, veri artırma. Adresleri ve adları `src/lib/yol.ts`'te zaten var. 2026-12-07 kararıyla ünite tek PR'da gelir. Kod yazmadan altı şeyin kararlaştırılması gerekiyor:

1. Ağın hangi veriyle öğreneceği.
2. Eğitimin nerede yapılacağı: tarayıcıda mı, betikte mi.
3. AlexNet, VGG, Inception ve ResNet gibi eğitilemeyecek kadar büyük ağların nasıl gösterileceği.
4. Her konunun sahnesi ve girdileri.
5. Kütüphane paneli ve testlerin neyle karşılaştırılacağı.
6. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Veri

**Seçenekler:**
1. MNIST. Gerçek el yazısıdır ve herkes tanır; ama indirilmesi gerekir, 28 × 28'lik 70 bin görüntü defterlere ve siteye gömülemez.
2. 5. ünitenin rakamları olduğu gibi: 12 × 12, siyah beyaz, ortalanmış. Ağ katmanlarından geçince haritalar 10 × 10, sonra 5 × 5, sonra 3 × 3 olur; son katmanda görülecek bir şey kalmaz.
3. Aynı şablonlardan 16 × 16 gri rakamlar. `scripts/rakam_egit.py`'nin kalem çizgisi şablonları kullanılır, rakam ortalanmaz, ızgaranın herhangi bir yerine düşer. Haritalar 14 × 14, 7 × 7 ve 5 × 5 olur.

**Seçilen yol:** 3. Ortalanmamış rakam ünitenin ana hikayesine hizmet eder: 5. ünitedeki tam bağlı ağ rakamı ortalamadan tanıyamıyordu, evrişim ve pooling kaymaya dayanıklıdır. Kendin dene bölümlerinde kullanıcı 16 × 16 ızgaraya kendi rakamını çizebilir; 5. ünitenin çizim aracı kullanılır, ızgara boyu parametre olur.

Transfer öğrenme için ikinci bir görev gerekir. Aynı yolla altı büyük harf şablonu yazılır: A, E, H, L, T ve X. Rakamlarda öğrenilen çizgi ve köşe algılayıcılarının harflerde de işe yaradığı bu görevde gösterilir.

**Bedeli:** üretilmiş rakamlar gerçek el yazısı kadar çeşitli değildir; metin bunu söyler. Şablonlar betikte durduğu için veriyi herkes yeniden üretebilir.

## 2. Eğitim

**Seçenekler:**
1. Tarayıcıda eğitmek. Kullanıcı eğitimi canlı izler; ama küçük bir evrişimli ağın birkaç bin örnekte eğitimi telefonda saniyeler sürer, sahne adımlarının hızını bozar.
2. Betikte eğitmek, ağırlıkları JSON olarak saklamak. Site yalnızca ileri yayılımı yapar.

**Seçilen yol:** 2, bir istisnayla. `scripts/evrisimli_egit.py` PyTorch'la, float64'te ve sabit tohumla eğitir; her çalışmada aynı ağırlıklar çıkar. Ağ LeNet benzeridir:
- 3 × 3 evrişim, 8 kanal, ReLU, 2 × 2 max pooling;
- 3 × 3 evrişim, 16 kanal, ReLU;
- 5 × 5 × 16 = 400 özellikten 10 sınıfa tam bağlı katman.

Toplam 5258 parametredir: 80, 1168 ve 4010. JSON'u 40 kilobayt civarıdır. Betik aynı ağın üç çeşidini daha eğitir: veri artırmasız, az örnekle sıfırdan ve 20 katmanlı düz ile artık bağlantılı derin ağ. Sonuçları ve eğitim eğrileri de JSON'a yazılır.

İstisna transfer öğrenmedir. Donmuş evrişim katmanlarının harflerdeki 400 özelliği üstünde yalnızca son katman eğitilir. Bu küçük bir lojistik regresyondur ve tarayıcıda sabit adım sayısıyla tam toplu gradyan inişiyle anında biter; kullanıcı sınıf başına örnek sayısını değiştirince yeniden eğitilir.

**Bedeli:** eğitimin kendisi sahnede görünmez, yalnızca sonucu ve eğrileri görünür. Eğitim 5. ve 8. ünitelerde zaten adım adım anlatıldı; bu ünitenin konusu mimaridir.

## 3. Büyük ağlar

AlexNet 61 milyon, VGG-16 138 milyon parametredir; ne eğitilebilir ne siteye konabilir.

**Seçilen yol:** bu ağlar mimari şeridi olarak çizilir: her katman bir tensör bloğu, üstünde boyutu, altında parametre sayısı. Boyutlar ve parametre sayıları sitede katman tanımlarından hesaplanır. Testler bunları torchvision'ın `weights=None` ile kurulan modelleriyle karşılaştırır; ağırlık indirilmez. Her mimarinin fikri küçük ağda ya da küçük bir hesapla gösterilir:
- AlexNet: ReLU, dropout ve veri artırma, önceki ünitelerden bağlantıyla.
- VGG: iki 3 × 3 evrişim bir 5 × 5 ile aynı alanı görür ama daha az parametreyle; hesap kutusunda yan yana.
- Inception: modülün dört kolu ve 1 × 1 evrişimin parametreyi kaç kat düşürdüğü.
- ResNet: 20 katmanlı düz ağ ile artık bağlantılı ağın betikte eğitilmiş kayıp eğrileri ve ilk adımdaki katman başına gradyan büyüklükleri.

**Bedeli:** büyük ağların ne öğrendiği görüntüyle gösterilmez; o iş küçük ağın katman haritalarındadır.

## 4. Sahneler

Bütün konular piksel tahtasındadır; yeni sahne türü yok. Piksel tahtasına iki varlık eklenir:
- harita yığını: bir katmanın kanalları, üst üste kaydırılmış küçük görüntüler olarak;
- mimari şeridi: tensör blokları yan yana, genişlik kanal sayısının logaritmasıyla büyür.

İkisi de çakışma testine girer. Görüntüler 9. ünitedeki BMP veri adresiyle çizilir. Varsayılan değerler uygulamada denenerek seçilir ve bu kayda Uygulamada başlığıyla yazılır.

- **Evrişim katmanı.** Öğrenilmiş bir 3 × 3 filtre rakamın üstünde gezer; çarpımlar, bias ve ReLU ile bir harita pikseli doğar. Sekiz filtre sekiz harita verir. Parametre sayısı 3 × 3 × 1 × 8 + 8. Karşılaştırma: 9. ünitedeki elle yazılmış Sobel ile öğrenilmiş filtre. Girdiler: filtre, konum.
- **Stride ve padding.** Çıktı boyu formülü: girdi artı iki kat dolgu eksi çekirdek, stride'a bölünüp aşağı yuvarlanır, artı bir. Çekirdeğin girdi üstünde hangi konumlara uğradığı ızgarada görülür. Girdiler: girdi boyu, çekirdek, stride, padding.
- **Pooling.** 2 × 2 max ve ortalama pooling. Rakam bir piksel kaydırılınca evrişim haritası da kayar, pooling sonrası harita çoğunlukla aynı kalır. Girdiler: pooling türü, kaydırma.
- **Kanallar.** Renkli girdi: 9. ünitenin dondurma görüntüsünün küçültülmüş hali, üç kanal. 3 × 3 × 3 filtre her kanalla ayrı çarpılır, sonuçlar toplanır. 1 × 1 evrişim kanalları karıştırır. Girdiler: çıktı kanalı, konum.
- **Ağ katman katman ne görür.** Rakam katmanlardan geçer; her katmanın haritaları ve her filtrenin veri kümesinde en çok tepki verdiği parçalar. Alıcı alan katman katman büyür: 3, 4, 8. Girdiler: rakam ya da kullanıcının çizimi, katman, filtre.
- **LeNet ve AlexNet.** LeNet-5'in mimari şeridi ve bizim küçük ağımızın kaymış rakamlardaki doğruluğu, 5. ünitenin tam bağlı ağıyla yan yana. Sonra AlexNet'in şeridi ve parametrelerin yüzde kaçının tam bağlı katmanlarda olduğu. Girdiler: ağ, vurgulanan katman.
- **VGG ve Inception.** VGG-16 ve Inception modülü. Girdiler: ağ, yığılan 3 × 3 sayısı ya da 1 × 1 daraltma kanalı.
- **ResNet.** Artık blok: çıktı, bloğun hesabı artı girdisi. Derinleşen düz ağın eğitim kaybının yükselmesi ve artık bağlantının bunu düzeltmesi. 8. ünitedeki kaybolan gradyanla bağlantı. Girdiler: derinlik, artık bağlantı açık ya da kapalı.
- **Transfer öğrenme.** Rakamlarda eğitilmiş evrişim katmanları dondurulur, harflerde yalnızca son katman eğitilir. Az örnekle sıfırdan eğitilen ağla doğruluk karşılaştırılır. Girdiler: sınıf başına örnek sayısı.
- **Veri artırma.** Kaydırma, döndürme, ölçekleme ve gürültü aynı rakamda yan yana. Yatay çevirme rakamda yanlıştır, 2'yi başka bir şekle çevirir. Veri artırmalı ve artırmasız ağın döndürülmüş test rakamlarındaki doğruluğu. Girdiler: dönüşüm, şiddeti.

## 5. Kütüphane ve testler

**Seçenekler:** PyTorch ya da Keras. 8. ünite PyTorch'u kullandı, torchvision mimarileri hazır verir.

**Seçilen yol:** kütüphane paneli PyTorch'tur: `nn.Conv2d`, `nn.MaxPool2d`, torchvision modelleri. Sıfırdan paneli NumPy'dır. Testler:
- sitenin ileri yayılımı, saklanan ağırlıklarla PyTorch'un float64 sonucuyla 1e-9 içinde aynı;
- çıktı boyu formülü, çekirdek, stride ve padding'in bir ızgarasında PyTorch'un çıktı boyuyla aynı;
- LeNet-5, AlexNet, VGG-16, GoogLeNet ve ResNet-18'in katman boyutları ve parametre sayıları torchvision ile birebir aynı;
- tarayıcıdaki son katman eğitimi, aynı adım sayısıyla PyTorch'taki gradyan inişiyle aynı ağırlıklar.

**Bedeli:** testlerin referans dosyası yerelde PyTorch ve torchvision kurulu olarak üretilir, 9. ünitede OpenCV ile yapıldığı gibi. CI yalnızca JSON'u okur.

## 6. Dosyalar ve adlar

- `scripts/evrisimli_egit.py`: veri üretimi ve eğitim; rakam şablonlarını `rakam_egit.py`'den alır.
- `scripts/torch_referans.py`: testlerin referans sayıları.
- `src/lib/evrisimli-veri.json`: ağırlıklar, örnek rakamlar ve harfler, eğitim eğrileri.
- `src/lib/evrisimli.ts`: evrişim, pooling, ileri yayılım, çıktı boyu, alıcı alan, son katman eğitimi.
- `src/lib/mimari.ts`: LeNet-5, AlexNet, VGG-16, GoogLeNet ve ResNet-18'in katman tanımları, boyut ve parametre hesabı.
- `src/lib/evrisimli-sahnesi.ts`: harita yığını ve mimari şeridi yamaları.
- `icerik/10-evrisimli-aglar/<slug>/`: `yol.ts`'teki 10 slug.

Varlık adları: `haritalar-<ad>`, `mimari`, blok başına `tensor-<n>`.

Defterler ağırlıkları ilk kod hücresinde sayı listesi olarak taşır, 5. ünitedeki gibi. Beklenen hücresi saf Python'la çalışır; NumPy ve PyTorch hücreleri kütüphane etiketlidir. Transfer öğrenme defterinde gerçek hayattaki kullanım, ImageNet ağırlıklı ResNet'in son katmanını değiştirmek, kod olarak gösterilir ama beklenen çıktısı yoktur; o hücre ağırlık indirir.

## PR

Tek branch, `feat/cnn`. İçinde tek konulu commit'ler:
- karar kaydı;
- piksel tahtasının yeni varlıkları;
- eğitim betiği, veri ve hesap kütüphanesi;
- konular, üç dört konuluk gruplar halinde;
- testler;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır.

## Uygulamada

Eğitim betiğinin sonuçları:
- Küçük evrişimli ağ ortalanmamış deneme rakamlarının yüzde 99,45'ini doğru okudu. 256-32-10 tam bağlı ağ 8554 parametreyle yüzde 95,05'te kaldı. Üretilmiş rakamlar gerçek el yazısı kadar çeşitli olmadığı için iki sayı da yüksektir; metin bunu söyler.
- Veri artırma: eğitim rakamları en çok 5 derece eğik. Artırmasız ağ 30 derece döndürülmüş rakamlarda yüzde 56,2, artırmalı ağ yüzde 92,2 doğru.
- Harflerde sıfırdan eğitim sınıf başına 1, 2, 5, 10 ve 20 örnekle yüzde 25, 32,5, 43,3, 62,5 ve 82,5. Donmuş katmanlarla tarayıcıda eğitilen son katman aynı örneklerle yüzde 35, 47,5, 65, 72,5 ve 89,2.
- ResNet deneyi ilk ayarla net sonuç vermedi. Momentumlu SGD ve 0,02 öğrenme oranıyla 12 katmanda artık ağ düz ağın gerisinde kaldı, 20 katmanda artık ağın kaybı 1,80'de durdu. Son ayar Adam, öğrenme oranı 0,001, 32'lik yığın, 600 adım ve batch norm yok; artık blokta ikinci evrişim 0,1 ile küçültülerek başlar. Derinlik 6, 12, 20 ve 40 katman. Düz ağın son kaybı 1,83, 0,14, 1,35 ve 2,30; artık ağınki 1,08, 0,08, 0,14 ve 0,10. 40 katmanlı düz ağ hiç öğrenmez; ilk katmanına ulaşan gradyan 0,0007, artık ağda 0,0185.

Piksel tahtasına karar kaydındaki iki varlık yerine bir varlık ve bir alan eklendi. Harita yığını için yeni varlık gerekmedi; var olan resim ve kutu yeterli oldu. Mimari şeridi için `tensor-*` blokları eklendi. Histogram varlığına kesikli ikinci eğri `cizgi2` eklendi: düz ve artık ağın, artırmalı ve artırmasız ağın, transfer ve sıfırdan eğitimin eğrileri aynı grafikte durur. Metin biçimlerine `{ad:b}` eklendi: milyonluk parametre sayıları üslü değil 61.100.840 gibi yazılır.

Varsayılan girdiler sahnede bir şey açıkça görünsün diye seçildi:
- Evrişim katmanı: rakam 3, filtre 6, satır 12, sütun 3. 6. filtre üst sırası artı, alt sırası eksi olan yatay kenar filtresidir; seçili konumda ReLU sonrası değer artıdır. Filtre ağırlıkları hücreye tek ondalıkla yazılır, iki ondalıklı eksi sayı hücreye sığmadı.
- Stride ve padding: boy 7, çekirdek 3, stride 2, padding 1. Dolgu görünür, pencereler üst üste biner ve çıktı 4 × 4 olur.
- Pooling: 1 rakamının ikinci örneği, C1'in 1. filtresi, max pooling, 1 piksel kaydırma. Bütün rakam, örnek ve filtreler tarandı; bu ikilide harita yüzde 19, max pooling sonrası harita yüzde 95 aynı kalır. Aynı kalan hücre, farkı en büyük değerin onda birinden küçük olan hücredir; metin bu tanımı söyler.
- Kanallar: dondurma görüntüsü 4 × 4 blok ortalamasıyla 16 × 16 × 3'e küçültüldü. Dört filtre elle seçildi ve metin bunu söyler: kırmızı eksi yeşil, yeşil, mavi eksi kırmızı ve yatay kenar. 1 × 1 evrişim gri dönüşüm katsayılarını kullanır. Varsayılan pembe top konumunda kırmızı kanal 8,35, yeşil kanal −5,24 katkı verir; kanalların ayrı katkısı tek bakışta okunur.
- Ağ katman katman ne görür: rakam 4, c2 katmanı, 14. filtre. Bu filtrenin en güçlü altı parçası iki dikey çizginin altta birleştiği U biçimidir.
- LeNet ve AlexNet: LeNet, C5 katmanı. C5 tek başına 48.120 parametreyle ağın yüzde 78'idir ve AlexNet'te parametrenin tam bağlı katmanlara yığılmasına geçişi hazırlar.
- VGG ve Inception: VGG, üç 3 × 3 evrişim; Inception'da daraltma 96, GoogLeNet 3a'nın gerçek değeri. Daraltma girdisi yalnızca 3 × 3 kolunu değiştirir.
- ResNet: 40 katman, artık bağlantı kapalı. Kullanıcı önce düz ağın öğrenemediğini görür, sonra artık bağlantıyı açar.
- Transfer öğrenme: sınıf başına 5 örnek. Transfer ile sıfırdan eğitim arasındaki fark en çok buradadır, yüzde 65'e karşı 43,3.
- Veri artırma: döndürme, şiddet 3, yani 30 derece.

Testlerdeki fark: AlexNet, VGG-16 ve ResNet-18 torchvision'ın modelleriyle karşılaştırılır. LeNet-5 torchvision'da yoktur, makaledeki katmanlarla PyTorch'ta elle kurulan ağla karşılaştırılır. Inception modülü de makaledeki 3a kollarıyla elle kurulur; torchvision'daki GoogLeNet evrişimlerden sonra batch norm kullanır ve 5 × 5 kolunda 3 × 3 evrişim vardır, bu yüzden parametre sayısı makaleden farklıdır. AlexNet şeridi torchvision'ın tek GPU'luk halidir: ilk katmanda makaledeki 96 yerine 64 filtre vardır ve metin bunu söyler.

Defterlerdeki farklar: LeNet ve AlexNet ile VGG ve Inception defterleri ağırlık kullanmadığı için PyTorch'u float64'e almaz; VGG-16'yı float64'te kurmak 1 gigabayttan fazla bellek ister. Veri artırma defterinde torchvision'ın döndürmesi sitedekinden en çok 3 bayt farklıdır, ara değer hesabı farklıdır. ResNet defterinin PyTorch hücresi 4000 değil 100 rakamla eğitir; eğriler sitedekine benzer ama aynı değildir, defter bunu söyler.
