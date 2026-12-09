# 007: Bilgisayarlı görü ünitesinin yapısı

Durum: onaylandı, 2026-12-09.

## Sorun

11. ünitede 8 konu var: arka plan çıkarma, HOG ile klasik tanıma, sınırlayıcı kutu ve IoU, non-maximum suppression, iki aşamalı tespit, tek aşamalı tespit, anlamsal segmentasyon, nesne takibi. Adresleri ve adları `src/lib/yol.ts`'te zaten var. 2026-12-07 kararıyla ünite tek PR'da gelir. Bu ünitede 9. ünitenin görüntü işlemesi ile 10. ünitenin evrişimli ağları birleşir. Kod yazmadan altı şeyin kararlaştırılması gerekiyor:

1. Tespit, segmentasyon ve takip için hangi görüntülerin ve etiketlerin kullanılacağı.
2. Hangi modellerin betikte eğitileceği, hangi hesapların tarayıcıda yapılacağı.
3. Her konunun sahnesi, girdileri ve piksel tahtasına eklenecek varlıklar.
4. İki aşamalı tespitte bölge önerilerinin nereden geleceği.
5. Kütüphane paneli ve testlerin neyle karşılaştırılacağı.
6. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Veri

**Seçenekler:**
1. Gerçek veri kümeleri: tespit için Pascal VOC ya da COCO, segmentasyon için CamVid, takip için MOT. Gerçek fotoğraflar ikna edicidir; ama yüzlerce megabayttır, lisansları farklıdır, siteye ve defterlere gömülemez. Küçük bir ağ bu verilerde tarayıcıda gösterilecek bir sonuç vermez.
2. 9. ünitenin dondurma görüntüsü gibi tek bir çizilmiş sahne. Görüntü güzeldir ama tek görüntüyle model eğitilmez, etiket de yoktur.
3. 10. ünitenin rakam ve harf şablonlarından kurulan sahneler. Etiketleri üretirken kendiliğinden bilinir.

**Seçilen yol:** 3. Üç tür sahne üretilir:
- **Tuval:** 48 × 48 gri bir kağıt. Üstüne 1 ile 3 arasında rakam 12 ile 20 piksel boyunda, rastgele yere konur. Kağıtta hafif doku ve gürültü vardır. Her rakamın sınırlayıcı kutusu kalem çizgisinin kapladığı alandan çıkar. Tespit konuları tuvalde çalışır.
- **Segmentasyon tuvali:** aynı tuvalde rakamlarla birlikte harfler de vardır. Her pikselin etiketi kağıt, rakam ya da harftir.
- **Video:** sabit bir kameranın 48 × 32 piksellik 24 karesi. Arka planda duran çizgiler ve harfler vardır. Önünden iki üç rakam sabit hızla geçer, biri bir süre durur, ışık yavaşça değişir. Her karede her nesnenin gerçek kutusu bilinir. Arka plan çıkarma ve nesne takibi bu videoda çalışır.

Ünite, 10. ünitede rakamı tanıyan ağın sorusunu bir adım ileri taşır: rakam nerede, kaç tane, hangi piksel kime ait, karede karede nereye gidiyor.

**Bedeli:** gerçek fotoğraf yoktur. Metin, gerçek sistemlerin COCO gibi verilerde eğitildiğini ve buradaki ağların küçültülmüş örnekler olduğunu söyler. Sahneleri betik ürettiği için herkes yeniden üretebilir.

## 2. Eğitim ve hesap

**Seçilen yol:** 10. ünitedeki gibi öğrenen modeller `scripts/goru_egit.py`'de PyTorch'la, float64'te ve sabit tohumla eğitilir, ağırlıklar JSON'a yazılır. Site yalnızca ileri yayılımı yapar. Eğitilen dört şey:
- **HOG sınıflayıcısı:** 16 × 16 rakamların HOG özellikleri üstünde doğrusal bir sınıflayıcı. Karşılaştırma için aynı sınıflayıcı ham piksellerde de eğitilir.
- **Öneri sınıflayıcısı:** 10. ünitenin küçük evrişimli ağının 11 sınıflı hali, 10 rakam artı arka plan. Yanında öneri kutusunu düzelten dört çıktılı küçük bir kutu başı vardır. İki aşamalı tespitin ikinci aşamasıdır.
- **Tek aşamalı tespit ağı:** 48 × 48 tuvali dört evrişim ve pooling katmanıyla 3 × 3'lük bir ızgaraya indirir. Her hücre 15 sayı verir: nesne var mı, kutunun merkezi, eni ve boyu, 10 sınıf. YOLO'nun ilk sürümündeki fikrin küçük halidir. Parametre sayısı 4 bin civarında olur.
- **Küçük U-Net:** 48 × 48 tuvali iki kez daraltıp iki kez genişletir, her piksel için üç sınıf verir. Aynı ağ atlama bağlantıları olmadan da eğitilir; iki ağın sınırları yan yana gösterilir. Parametre sayısı 6 bin civarında olur.

Öğrenmeyen hesaplar tarayıcıda TypeScript ile yapılır ve kullanıcı girdileri değiştirince anında yenilenir: kare farkı ve koşan ortalama, eşik, HOG, IoU, NMS, bölge önerileri, Kalman filtresi ve kimlik eşleme.

**Bedeli:** eğitim sahnede görünmez, yalnızca sonucu ve eğrileri görünür. Bu ünitenin konusu ağın çıktısının nasıl okunduğudur; eğitim önceki ünitelerde anlatıldı.

## 3. Sahneler

Bütün konular piksel tahtasındadır. Plan arka plan çıkarma ile nesne takibini gündelik nesneler sahnesine koymuştu; o sahne türü yazılmadı ve iki konu da kareler, kutular ve pikseller üstünde anlatılır. Piksel tahtasına şu varlıklar eklenir:
- **Kutu türleri:** var olan kesikli kutuya tür, etiket ve saydamlık eklenir. Türler: gerçek kutu mürekkep, tahmin rota kırmızısı, öneri pirinç, elenen kutu soluk. Etikette sınıf ve güven yazar.
- **Kesişim alanı:** iki kutunun ortak alanı dolu olarak boyanır.
- **HOG çiçeği:** her hücrede dokuz yönde çizgi; çizginin uzunluğu o yönün histogram değeridir.
- **İz:** bir nesnenin kareler boyunca noktaları, Kalman'ın tahmin noktası ve belirsizlik elipsi.
- **Sınıf ızgarası:** ızgaraya yeni bir boyama biçimi; her hücre sınıfının rengiyle boyanır. Kağıt levha kağıdı, rakam rota kırmızısı, harf göl mavisidir.

Hepsi çakışma testine girer. Varsayılan değerler uygulamada denenerek seçilir ve bu kayda Uygulamada başlığıyla yazılır.

- **Arka plan çıkarma.** Videonun kareleri bir şerit halinde. İlk yöntem iki ardışık karenin farkıdır: hareket eden rakamın yalnızca kenarları çıkar, duran rakam kaybolur. İkinci yöntem koşan ortalamadır: arka plan her karede biraz güncellenir, fark eşiklenir, 9. ünitenin açma işlemiyle gürültü temizlenir. Uzun süre duran rakam yavaş yavaş arka plana karışır; ışık değişimi ise yavaş olduğu için arka plana katılır. Girdiler: yöntem, öğrenme hızı, eşik, kare.
- **HOG ile klasik tanıma.** Rakamın gradyanı 9. ünitedeki gibi alınır; görüntü 4 × 4 piksellik hücrelere bölünür, her hücrede 0 ile 180 derece arası 9 yönlü bir histogram çıkar. 2 × 2 hücrelik bloklar normalleştirilir; 324 sayılık özellik vektörü doğrusal sınıflayıcıya girer. Karşılaştırma: aynı sınıflayıcı ham piksellerde ve 10. ünitenin evrişimli ağı, ışığı değiştirilmiş rakamlarda. HOG'un elle tasarlanmış bir özellik, evrişimli ağın öğrenilmiş bir özellik olduğu söylenir. Girdiler: rakam, hücre, parlaklık değişimi.
- **Sınırlayıcı kutu ve IoU.** Gerçek kutu ve tahmin kutusu; kesişim alanı boyanır, hesap kutusunda kesişim, birleşim ve oranları yazar. IoU 0,5'in üstündeyse tespit doğru sayılır. Kutunun köşe ve merkez gösterimleri arasındaki dönüşüm de burada. Girdiler: tahmin kutusunun yeri ve boyu.
- **Non-maximum suppression.** Tek aşamalı ağın bir tuvalde ham olarak verdiği bütün kutular, güvenleriyle. Kutular güvene göre sıralanır; en güvenilir kutu tutulur, onunla IoU'su eşikten büyük olanlar elenir, sonraki kutuyla sürer. Eşik çok küçükse yan yana duran iki rakamdan biri silinir, çok büyükse aynı rakama iki kutu kalır. Girdiler: tuval, IoU eşiği, güven eşiği.
- **İki aşamalı tespit.** R-CNN'in yolu: önce bölge önerileri, sonra her öneri 16 × 16'ya ölçeklenip öneri sınıflayıcısına girer; arka plan olmayanların kutusu düzeltilir ve NMS'ten geçer. Sonra Fast ve Faster R-CNN'in farkı mimari şeridiyle anlatılır: ağ görüntüye bir kez bakar, öneriler haritadan kesilir, sonunda önerileri de bir ağ verir. Girdiler: tuval, öneri.
- **Tek aşamalı tespit.** Tek aşamalı ağın 3 × 3 ızgarası tuvalin üstüne çizilir. Bir hücre seçilince 15 çıktısı ve çizdiği kutu görünür. Güven eşiği ve NMS ile sonuç çıkar. İki aşamalı yoldaki onlarca ileri yayılıma karşı bir ileri yayılım. Kendin dene bölümünde kullanıcı tuvale kendi rakamlarını çizer. Girdiler: tuval ya da kullanıcının çizimi, hücre, güven eşiği.
- **Anlamsal segmentasyon.** U-Net'in daralan ve genişleyen yolu mimari şeridiyle, her katmanın haritasıyla. Sonuç her pikselin sınıfıyla boyanır. Atlama bağlantısı kapatılınca sınırlar bulanıklaşır. Ölçüt olarak piksel doğruluğu ve sınıf başına IoU; IoU konusuna bağlantı. Anlamsal ve örnek segmentasyonu arasındaki fark tek adımda söylenir. Girdiler: tuval, atlama bağlantısı açık ya da kapalı, katman.
- **Nesne takibi.** Her karede tespitler gelir; ölçümler gürültülüdür, bir rakam bazı karelerde başka bir rakamın arkasında kaybolur. Kalman filtresi sabit hız varsayımıyla bir sonraki konumu tahmin eder, belirsizlik elipsi büyür; ölçüm gelince düzeltir ve elips küçülür. Tahminlerle yeni tespitler IoU maliyetiyle eşlenir; kimlikler kareden kareye taşınır. SORT'un küçük halidir. Girdiler: ölçüm gürültüsü, süreç gürültüsü, kayıp kareler, kare.

## 4. Bölge önerileri

**Seçenekler:**
1. Seçici arama, R-CNN makalesindeki gibi. Renk, doku ve boyut benzerliğiyle bölgeleri hiyerarşik birleştirir; tarayıcıda yazılması ve test edilmesi uzun bir iştir, 48 × 48 tuvalde fazlasıdır.
2. Kayan pencere: her konumda ve birkaç boyda pencere. Basittir ama yüzlerce öneri verir, sahnede okunmaz.
3. Seçici aramanın sade hali: tuval eşiklenir, bağlantılı bileşenler bulunur, birbirine yakın bileşenler birleştirilerek farklı ölçeklerde öneri kutuları çıkar.

**Seçilen yol:** 3. 9. ünitenin eşikleme ve bölge tabanlı segmentasyon konularına bağlanır, 20 ile 40 arası öneri verir. Metin, gerçek seçici aramanın ne yaptığını ve Faster R-CNN'de önerileri bir ağın verdiğini söyler.

**Bedeli:** öneriler gerçek seçici aramayla aynı değildir; testleri OpenCV'nin bağlantılı bileşenleriyle karşılaştırılır, seçici aramayla değil.

## 5. Kütüphane ve testler

**Seçilen yol:** sıfırdan paneli NumPy'dır. Kütüphane paneli konuya göre değişir:
- arka plan çıkarma: OpenCV, `cv2.absdiff`, `cv2.accumulateWeighted`, `cv2.threshold`, `cv2.morphologyEx`; gerçek hayattaki kullanım için `cv2.createBackgroundSubtractorMOG2` beklenen çıktısız gösterilir;
- HOG: scikit-image, `skimage.feature.hog`;
- IoU ve NMS: `torchvision.ops.box_iou` ve `torchvision.ops.nms`;
- iki ve tek aşamalı tespit, segmentasyon: PyTorch; torchvision'ın `fasterrcnn_resnet50_fpn` modeli `weights=None` ile yalnızca yapısı için;
- nesne takibi: `cv2.KalmanFilter` ve `scipy.optimize.linear_sum_assignment`.

Testler:
- kare farkı, koşan ortalama, eşik ve açma OpenCV ile birebir aynı;
- HOG scikit-image ile 1e-9 içinde aynı. OpenCV'nin `HOGDescriptor`'ı yön ve konum aralarında ağırlıklı dağıtım ve Gauss penceresi kullandığı için farklı sayılar verir; metin bunu söyler;
- IoU ve NMS torchvision ile aynı, rastgele kutu kümelerinde ve kenar durumlarında: sıfır alanlı kutu, aynı kutu, eşit güven;
- bağlantılı bileşenler OpenCV ile aynı;
- üç ağın ileri yayılımı PyTorch'un float64 sonucuyla 1e-9 içinde aynı; U-Net'in genişleyen yolundaki ters evrişim de buna dahil;
- Kalman filtresinin tahmin ve düzeltme adımları `cv2.KalmanFilter`'ın float64 haliyle, kimlik eşleme SciPy ile aynı.

**Bedeli:** referans dosyası yerelde OpenCV, scikit-image, PyTorch, torchvision ve SciPy kurulu olarak üretilir; scikit-image yalnızca bunun için kurulur. CI yalnızca JSON'u okur. Colab'da bu kütüphanelerin hepsi hazır gelir.

## 6. Dosyalar ve adlar

- `scripts/goru_egit.py`: tuval, segmentasyon tuvali ve video üretimi, dört modelin eğitimi. Rakam ve harf şablonlarını `evrisimli_egit.py`'den alır.
- `scripts/goru_referans.py`: testlerin referans sayıları, `tests/veri/goru-referans.json`.
- `src/lib/goru-veri.json`: ağırlıklar, tuvaller, gerçek kutular, eğitim sonuçları. `src/lib/goru-video.json`: videonun kareleri ve nesne yolları.
- `src/lib/goru.ts`: arka plan çıkarma, HOG, IoU, NMS, bölge önerileri, Kalman filtresi, kimlik eşleme.
- `src/lib/tespit.ts`: öneri sınıflayıcısı, tek aşamalı ağ ve U-Net'in ileri yayılımı; evrişim ve pooling `evrisimli.ts`'ten gelir, ters evrişim burada eklenir.
- `src/lib/goru-sahnesi.ts`: kutu, HOG çiçeği, iz ve sınıf ızgarası yamaları.
- `icerik/11-bilgisayarli-goru/<slug>/`: `yol.ts`'teki 8 slug.

Varlık adları: `kutu-<ad>`, `kesisim-<ad>`, `hog-<ad>`, `iz-<ad>`; sınıf ızgarası var olan `izgara-` varlığının `sinif` biçimidir.

Defterler ağırlıkları ilk kod hücresinde sayı listesi olarak taşır, 10. ünitedeki gibi. Faster R-CNN hücresi ağırlık indirmeden yalnızca modelin yapısını yazdırır.

Kaynaklar: Prince, Understanding Deep Learning, tespit ve segmentasyon bölümleri; Gonzalez ve Woods, arka plan ve bölge konuları; Dalal ve Triggs 2005, HOG; Girshick ve diğerleri 2014, R-CNN; Ren ve diğerleri 2015, Faster R-CNN; Redmon ve diğerleri 2016, YOLO; Ronneberger ve diğerleri 2015, U-Net; Kalman 1960; Bewley ve diğerleri 2016, SORT.

## PR

Tek branch, `feat/computer-vision`. İçinde tek konulu commit'ler:
- karar kaydı;
- piksel tahtasının yeni varlıkları;
- eğitim betiği, veri ve hesap kütüphanesi;
- konular, üç dört konuluk gruplar halinde;
- testler;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır.

## Uygulamada

Eğitim betiğinin sonuçları:
- **Tek aşamalı tespit ağı:** Planlanan 3 × 3 ızgara bir hücreye birden çok rakam düşürüyordu. Izgara 6 × 6 oldu, her hücre 8 × 8 piksel; parametre sayısı 6143. 500 deneme tuvalindeki 1004 rakamın 924'ü doğru kutu ve sınıfla bulundu, 80'i kaçtı, 75 yanlış kutu çıktı. Bu sayılar NMS'siz hesaplandı.
- **U-Net:** 7275 parametre, atlamasız hali 5547. Atlamalı ağ pikselleri yüzde 99,53 doğru sınıfladı; kağıt, rakam ve harf IoU'su 0,996, 0,934 ve 0,930. Atlamasız ağ yüzde 97,94 doğru sınıfladı; IoU'lar 0,980, 0,776 ve 0,774. Piksel doğruluğu iki ağ arasında küçük bir fark gösterirken IoU büyük bir fark gösteriyor; segmentasyon konusu bunu anlatır.
- **HOG sınıflayıcısı:** Beş ışık düzeyinde doğruluğu 0,82'den 0,816'ya iniyor, neredeyse değişmiyor. Aynı sınıflayıcı ham piksellerde 0,423'ten 0,165'e düşüyor. 10. ünitenin evrişimli ağı ise ışığı değişmemiş rakamda 0,995 doğru okurken ilk değişimde 0,159'a iniyor.
- **Öneri sınıflayıcısı:** İlk eğitimde kutu düzeltmesi neredeyse her öneriyi kötüleştirdi. Bunun iki nedeni vardı:
  - Ağ yalnızca kutunun içini görüyordu, rakamın kutudan taşıp taşmadığını bilemiyordu.
  - Kutu hedefleri 0,05 civarındaydı. Kayıpta sınıflama ağır basıyordu.

  R-CNN'deki gibi öneri her kenarda eninin ve boyunun dörtte biri kadar çevre payıyla kırpılıyor, `baglamli` ve `baglamliKirp`. Hedefler Faster R-CNN'deki gibi 10, 10, 5 ve 5 ile ölçekleniyor. Ölçek eğitimden sonra son katmana bölünerek geri alındığı için çıkarım kodu ham düzeltmeyi okur. Deneme doğruluğu yüzde 99,51.

  200 rastgele tuvalde, gerçek kutuya tam oturmayan önerilerde IoU 0,853'ten 0,871'e çıkıyor. Bu tuvallerde önerilerin yarısı kalem piksellerinden çıktığı için gerçek kutunun aynısıdır; onlara düzeltme küçük bir sapma ekler. Metin bunu açıkça söyler. `tests/tespit.test.ts` düzeltmenin tam oturmayan önerilerde IoU ortalamasını düşürmediğini denetler.

Plandan farklar:
- **Arka plan maskesi:** Maske açma yerine 3 × 3 medyan filtreyle temizlenir.
  - Açma bu videodaki 2 piksellik rakam çizgilerini siliyordu. Hız 0,2 ve eşik 50'de 2459 maske pikselinin 49'u kaldı.
  - Medyan filtre aynı ayarda 1823 pikseli tuttu. Kutuların dışındaki gürültü 429'dan 155'e indi.
  - Kütüphane paneli ve test `cv2.medianBlur` kullanır.
- **Kare farkı:** Plan, kare farkında hareket eden rakamın yalnızca kenarlarının çıkacağını söylüyordu. Bu videoda rakamlar karede 2 ile 2,6 piksel yürüyor ve çizgileri 2 piksel kalın; bu yüzden kare farkı rakamın neredeyse tamamını ve önceki karede kaldığı yeri verir. Metin bunu söyler, yalnızca kenarların kalmasını yavaş ya da kalın çizgili nesnenin durumu olarak anlatır.
- **Bağlantılı bileşenlerin sırası:** OpenCV bileşenleri iki satırlık bloklarla taradığı için satır satır tarama sırasıyla numaralamaz. Site ilk pikselin satır satır sırasını kullanır. Eğitim betiği, referans betiği ve kütüphane paneli OpenCV'nin sonucunu bu sıraya göre yeniden dizer. Bu değişiklik eğitim verisindeki öneri sırasını değiştirdiği için öneri ağı yeniden eğitildi.
- **Kutu düzeltmesinin sınırı:** En ve boy düzeltmesi torchvision'ın BoxCoder'ı gibi log(1000 / 16)'da kırpılır. Test torchvision ile karşılaştırır.
- **Model verileri:** Modeller tek bir `goru-veri.json` yerine ayrı dosyalarda durur: `goru-hog.json`, `goru-oneri.json`, `goru-tek.json`, `goru-unet.json`. Tuvaller `goru-tuval.json`'da durur. Bir konu yalnızca kendi modelini yükler.
- **Bölge önerileri:** Tuval başına 2 ile 10 öneri çıkar, planlanan 20 ile 40 değil. Tuvalde 1 ile 3 rakam var, iki eşik ve en yakın iki bileşenin birleştirilmesi bu kadar öneri verir.
- **HOG testi:** scikit-image HOG'u float32'de hesaplar. Site bu yuvarlamayı `Math.fround` ile taklit eder, ilk vektör 1e-12 içinde aynı.
- **Kalman ve takip:** Kalman'ın kovaryansı köşegen ve eşit başladığı için belirsizlik elipsi her zaman bir çemberdir. Metin bunu elips diye anlatır, sahne çember çizer.
- **Tek aşamalı tespitte kullanıcı çizimi:** Çizim 48 × 48 değil 24 × 24'lük kaba bir ızgaradır, her hücre tuvalde 2 × 2 piksel.
  - Çizim, gizli girdilerde satır başına bir bit maskesi olarak tutulur.
  - Hücre başına girdi olsaydı konular testindeki uç girdi döngüsü zaman aşımına düşüyordu.
  - Kalem kalınlaştıkça ağ rakamları kaçırır; metin bunu söyler.
- **Kutu etiketleri:** Etiketler bütün kutulardan sonra, zemin renkli bir dolgunun üstünde çizilir. Komşu kutunun çizgisi altından geçse de yazı okunur.
- **NMS'te küçük eşik:** Bu tuvallerde gerçek kutular hiç örtüşmüyor. Küçük eşiğin komşu nesneyi silme riski sahnede gösterilemedi, metinde kalabalık bir fotoğraf örneğiyle anlatılır.
- **Çarpma sayısı:** Tek aşamalı ağ bir tuvalde 1.252.800 çarpma yapar. Öneri sınıflayıcısı öneri başına 48.912 çarpma yapar, varsayılan tuvalde toplam 440.208. Bu küçük örnekte iki aşamalı yol daha az çarpma yapar. Metin farkın ileri yayılım sayısında ve hesabın paylaşılmasında olduğunu söyler, R-CNN'in yaklaşık 2000 önerisini anar.

Varsayılan girdiler sahnede bir şey açıkça görünsün diye seçildi:
- **Arka plan çıkarma:** koşan ortalama, hız 0,25, eşik 20, kare 14.
  - Eşik 20 zemine 26 gürültü pikseli geçirir, medyan filtre bunları 1'e indirir; temizliğin işi görünür.
  - Maske 222 pikselden 164'e iner, yürüyen rakamlar maskede kalır.
  - Duran 4 arka plana karışmıştır, maskede ondan piksel yoktur.
- **HOG:** rakam 7, hücre 4, ışık 2. HOG 7'yi yüzde 91 olasılıkla buluyor. Aynı rakamda ham pikselli sınıflayıcı 2, evrişimli ağ 8 diyor.
- **IoU:** tuval 5'teki 7, tahmin kutusu 2 sağa 1 aşağı kaymış ve aynı boyda; IoU 0,596, eşiğin hemen üstünde. Kenar adımında 2 piksellik kaymanın küçük kutuda IoU'yu büyük kutudakinden çok düşürdüğü görünür.
- **NMS:** tuval 6, güven eşiği 0,04, IoU eşiği 0,3. Ham 7 kutudan 3'ü kalır, üçü de doğru. Güven eşiği 0,5 olsaydı 8 kaçardı; bu ayarda o da bulunur.
- **İki aşamalı tespit:** tuval 1, öneri 6. Tuvalde 9 öneri ve 3 rakam var.
  - 3 öneri arka plan çıkar. İki rakamın ikişer önerisi vardır, NMS fazlasını eler.
  - Öneri 6, 9'un 0,6 eşiğindeki bileşenidir ve gerçek kutuya tam oturmaz. Düzeltme IoU'yu 0,90'dan 0,93'e çıkarır ve NMS 9 için bu kutuyu tutar.
  - Tuvaller nms ve tek aşamalı tespitteki gibi 1'den numaralanır.
- **Tek aşamalı tespit:** tuval 1, hücre 28, güven 0,5. Alttaki 7'nin merkezi iki hücrenin sınırındadır. İki hücre de kutu verir, NMS birini eler. Kaçan iki tespit, tuval 3'teki 4 ve tuval 6'daki 8, sonuç adımında açıkça gösterilir.
- **Anlamsal segmentasyon:** tuval 0, atlama açık, katman d2. Segmentasyonun dört tuvali tespit tuvallerinden ayrıdır ve kod panelindeki `TUVAL[i]` gibi 0'dan numaralanır. Bu tuvalde atlamasız ağ 8'in deliklerini doldurur ve A'yı kalınlaştırır. Yanlış piksel 13'ten 61'e çıkar, rakam IoU'su 0,96'dan 0,77'ye düşer; dört tuvalin en belirgin farkı budur.
- **Nesne takibi:** ölçüm gürültüsü 0,5, süreç gürültüsü 0,5, örtme açık, kare 14. 13. ve 14. karelerde 2 rakamı 7'nin arkasında kalır. Kalman'lı takip kimlik değiştirmez, Kalman'sız takip iki kez değiştirir.
