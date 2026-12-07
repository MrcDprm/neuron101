# 005: Görüntü işleme ünitesinin yapısı

Durum: onaylandı, 2026-12-07.

## Sorun

9. ünitede 14 konu var: dijital görüntü, örnekleme ve niceleme, renk uzayları, geometrik dönüşümler, nokta işlemleri, histogram ve eşitleme, evrişim, yumuşatma filtreleri, kenar bulma, Canny, Fourier dönüşümü, eşikleme ve Otsu, morfoloji, bölge tabanlı segmentasyon. Adresleri ve adları `src/lib/yol.ts`'te zaten var. 2026-12-07 kararıyla ünite tek PR'da gelir. Kod yazmadan altı şeyin kararlaştırılması gerekiyor:

1. Görüntünün sahnede nasıl çizileceği. Piksel tahtası bugün 12 × 12 ızgarayı her hücre için ayrı bir dikdörtgenle çiziyor.
2. Hangi görüntünün kullanılacağı.
3. Her konunun sahnesi ve girdileri.
4. Kütüphane paneli ve testlerin neyle karşılaştırılacağı.
5. Defterlerin görüntüyü nereden alacağı.
6. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Görüntüyü çizmek

Görüntü 64 × 64 pikseldir, sahnede yaklaşık 3,5 katı büyüklükte, 224 pikselde çizilir. Yan yana iki görüntü ve bir büyüteç sahneye sığar.

**Seçenekler:**
1. Her piksel için bir dikdörtgen, bugünkü ızgara gibi. İki görüntü 8192 dikdörtgen eder; adımlar arasında geçişte sahne ağırlaşır.
2. Canvas'a çizip SVG'ye resim olarak koymak. Canvas sunucuda yoktur; Astro'nun ürettiği sayfada görüntü ancak tarayıcıda belirir.
3. Pikselleri saf TypeScript'le BMP dosyasına çevirip SVG'ye veri adresiyle resim olarak koymak. BMP sıkıştırmasızdır, kodlaması birkaç satırdır; sunucuda da tarayıcıda da aynı çalışır. Resim `image-rendering: pixelated` ile bulanıklaşmadan büyütülür.

**Seçilen yol:** 3. Yakından bakılan yerler için büyüteç vardır: görüntünün üstünde küçük bir kare ve yanında o bölgenin 7 × 7 pikseli, her hücrede 0 ile 255 arası değeriyle. Büyüteç bugünkü ızgara varlığına hücreye sayı yazma seçeneği eklenerek yapılır.

**Bedeli:** piksel tahtasına dört varlık eklenir:
- resim: veri adresli görüntü;
- büyüteç: görüntüdeki kare ve büyütülmüş komşuluk;
- histogram: dikey çubuklar ve eşik ya da birikimli dağılım çizgisi;
- küçük eğri: nokta işlemlerinin 0-255'ten 0-255'e aktarım eğrisi.

Hepsi çakışma testine girer. Safari `pixelated` değerini eskiden desteklemiyordu; bugünkü sürümlerde destekliyor, önizlemede telefon boyunda bakılır.

Gri görüntüler gerçek siyah beyazla değil, mürekkepten levha kağıdına giden tonlarla çizilir ki levhanın görsel dili bozulmasın. Sayılar yine 0 ile 255 arasıdır, metin bunu söyler. Renk uzayları konusunda görüntü gerçek renkleriyle çizilir.

## 2. Görüntü

**Seçenekler:**
1. Tanınmış bir test fotoğrafı. Lisansı fotoğraftan fotoğrafa değişir ve her birinin ayrıca doğrulanması gerekir.
2. Kullanıcının kendi çektiği bir fotoğraf. Hak sorunu yoktur, gerçek doku ve gürültü taşır; ama fotoğrafın seçilip küçültülmesi kullanıcıdan iş ister.
3. Kodla çizilen bir görüntü. 3. ve 8. ünitelerin dondurmacısıyla aynı dünyada: gökyüzü, bir külah ve iki top dondurma. Külahın ızgara deseni kenar ve Fourier konuları için düzenli bir doku verir, topların gölgesi yumuşak geçiş verir. Üstüne tohumlu Gauss gürültüsü eklenir ki yumuşatma ve histogram anlamlı olsun.

**Seçilen yol:** 3. Rakam tanıyan ağ da indirilen veri kullanmıyor, rakamları betikle üretiyordu; aynı yol izlenir. `scripts/goruntu_uret.py` görüntüyü bir kez üretir. Renkli hali ve OpenCV'nin formülüyle gri hali JSON olarak `src/lib/` altına yazılır. Site de defterler de bu baytları okur; görüntüyü iki dilde ayrı ayrı yeniden üretmek gerekmez.

Morfoloji ve bölge tabanlı segmentasyon ikili ya da düz bölgeli görüntüde daha iyi okunur. Bu iki konu aynı görüntünün eşiklenmiş halini ya da betiğin ürettiği basit bir şekil levhasını kullanır.

**Bedeli:** kodla çizilmiş görüntü fotoğraf kadar zengin değildir. Gürültü ve desen bunu kısmen kapatır. Testler doğru kenarların nerede olduğunu bilir, çünkü şekiller koddan gelir.

## 3. Sahneler

Bütün konular piksel tahtasındadır; yeni sahne türü yok. Varsayılan değerler uygulamada denenerek seçilir ve bu kayda Uygulamada başlığıyla yazılır.

- **Dijital görüntü.** Görüntü bir sayı tablosudur. Adımlar:
  - görüntü;
  - büyüteç ve sayılar;
  - satır ve sütun sırası, satır yukarıdan aşağı artar;
  - 8 bit ve 0-255 aralığı;
  - renkli görüntünün üç kanalı.

  Girdiler: büyütecin satırı ve sütunu.
- **Örnekleme ve niceleme.** Pikselleri seyreltmek görüntüyü bloklaştırır, bit sayısını azaltmak yumuşak geçişlerde basamaklar ve yalancı kontur çıkarır. Girdiler: örnekleme adımı 1, 2, 4 ya da 8; bit sayısı 1 ile 8 arası.
- **Renk uzayları.** RGB'nin üç kanalı, gri dönüşümün ağırlıkları 0,299, 0,587 ve 0,114, HSV'de ton, doygunluk ve değer. Tonu döndürünce renk değişir, parlaklık değişmez. Girdiler: gösterilen uzay, ton kaydırma.
- **Geometrik dönüşümler.** Döndürme ve ölçekleme. 3 × 3 dönüşüm matrisi ve ters eşleme: çıktıdaki her piksel için girdide nereye bakılacağı hesaplanır. En yakın komşu ile çift doğrusal ara değer yan yana. Girdiler: açı, ölçek, ara değer yöntemi.
- **Nokta işlemleri.** Her piksel yalnızca kendi değerine göre değişir: negatif, gama, kontrast germe. Küçük eğri aktarım fonksiyonunu çizer. Girdiler: işlem, gama.
- **Histogram ve eşitleme.** Histogram, birikimli dağılım ve eşitlemenin dağılımı düzleştirmesi. Görüntünün kontrastı önce kasten düşürülür. Girdiler: kontrast düşürme oranı.
- **Evrişim.** 3 × 3 çekirdek büyüteçte bir komşuluk üzerinde gezer, çarpımlar toplanır ve tek çıktı pikseli doğar. Kenar pikselinde dolgu kuralı. Girdiler: çekirdek, kutu, keskinleştirme ya da kabartma; konum.
- **Yumuşatma filtreleri.** Kutu, Gauss ve medyan. Tuz biber gürültüsünde medyanın kenarı koruduğu, Gauss'un yaydığı görülür. Girdiler: filtre, çekirdek boyu, gürültü türü.
- **Kenar bulma.** Sobel'le yatay ve dikey türevler, büyüklük ve yön. Girdiler: gösterilen türev, eşik.
- **Canny.** Dört aşama: yumuşatma, gradyan, en büyük olmayanları bastırma ve iki eşikli histerezis. Zayıf kenarın ancak güçlü kenara bağlıysa kaldığı büyüteçte görülür. Girdiler: alt eşik, üst eşik, σ.
- **Fourier dönüşümü.** Önce tek yönlü dalgalı desenler ve spektrumdaki iki nokta, sonra görüntünün logaritmik genlik spektrumu. Alçak ve yüksek geçiren maskeyle ters dönüşüm. Girdiler: filtre türü, yarıçap.
- **Eşikleme ve Otsu.** Histogramda eşik çizgisi ve ikili çıktı. Otsu, sınıflar arası varyansı en büyük yapan eşiği seçer; varyans eğrisi histogramın üstünde çizilir. Girdiler: eşik, yöntem, elle ya da Otsu.
- **Morfoloji.** Yapı elemanı büyüteçte gezer. Aşındırma, genişletme, açma ve kapama. Açma küçük lekeleri siler, kapama küçük delikleri doldurur. Girdiler: işlem, eleman biçimi ve boyu.
- **Bölge tabanlı segmentasyon.** Bölge büyütme: bir tohum piksel, değeri tohumunkine yeterince yakın komşular kuyruğa girer. 2. ünitedeki BFS'nin görüntü üstündeki hali; ön koşulu odur. Girdiler: tohumun satırı ve sütunu, tolerans.

## 4. Kütüphane ve testler

**Seçenekler:** OpenCV ya da scikit-image. İkisi de yaygın; OpenCV endüstride standarttır ve 11. ünitedeki bilgisayarlı görü konuları da onu kullanacak.

**Seçilen yol:** kütüphane paneli OpenCV'dir. Sıfırdan paneli NumPy'dır, Fourier konusunda `np.fft` kütüphane tarafında kalır. Testler sitenin hesabını yerelde OpenCV'den alınan sayılarla karşılaştırır, 8. ünitede scikit-learn ve PyTorch'la yapıldığı gibi. Bunun için OpenCV yerelde kurulur.

**Bedeli:** OpenCV bazı işlemlerde sabit noktalı aritmetik kullanır: gri dönüşüm, Gauss yumuşatma ve çift doğrusal ara değer. Gri dönüşüm aynı tamsayı formülüyle yazılır ve birebir tutar. Diğerlerinde test 1 gri düzey tolerans tanır ve metin bunu söyler.

Canny, Otsu, eşitleme, medyan ve morfolojide hedef birebir aynı çıktıdır. Birebir tutmayan bir yer çıkarsa farkın nedeni bu kayda yazılır. OpenCV'nin 8 bitlik HSV'sinde ton 0 ile 180 arasıdır, bir bayta sığsın diye; metin ve kod paneli bunu açıkça söyler.

## 5. Defterler

**Seçilen yol:** görüntünün baytları defterin ilk kod hücresinde sayı listesi olarak durur, rakam tanıyan ağın ağırlıkları gibi. Colab'da ek dosya ya da indirme gerekmez. Beklenen hücresi saf Python'la çalışır; NumPy ve OpenCV hücreleri kütüphane etiketlidir.

**Bedeli:** her defter 4096 sayılık bir hücre taşır, renk konusunda 12 288. Defterin başındaki açıklama bu hücrenin neden uzun olduğunu söyler.

## 6. Dosyalar ve adlar

- `scripts/goruntu_uret.py`: görüntüyü üreten betik.
- `src/lib/goruntu-veri.json`: renkli ve gri baytlar.
- `src/lib/goruntu.ts`: hesaplar. Gri dönüşüm, ölçekleme, renk uzayları, dönüşüm matrisi, evrişim, filtreler, Sobel, Canny, FFT, Otsu, morfoloji, bölge büyütme.
- `src/lib/goruntu-sahnesi.ts`: sahne parçaları, `rakam-sahnesi.ts` gibi. Resim, büyüteç ve histogram yamaları.
- `src/lib/bmp.ts`: piksellerden veri adresi.
- `icerik/09-goruntu-isleme/<slug>/`: `yol.ts`'teki 14 slug.

Varlık adları: `resim-<ad>`, `buyutec`, `histogram-<ad>`, `aktarim`. Izgara varlığına `sayi` alanı eklenir.

## Uygulamada

**OpenCV ile karşılaştırma.** Testler yerelde OpenCV 5.1'den alınan sonuçlarla karşılaştırır. Kayıtta 1 gri düzey tolerans beklenen Gauss yumuşatma ve çift doğrusal ara değer birebir tuttu: filtreler float64 görüntüde çalışır, warpAffine'in sabit noktalı eşlemesi de aynı yazıldı. Üç yerde OpenCV'nin bilinmesi gereken bir ayrıntısı çıktı:
- Gri dönüşüm: OpenCV 5 8 bitlik RGB'den griye 15 bitlik tamsayı katsayılarla geçer: 9798, 19235 ve 3735, toplamları 2^15. Site ve betik bunu kullanır, birebir tutar.
- Gauss çekirdeği: σ verilmezse 9'a kadar olan boylarda çekirdek formülden değil OpenCV'nin sabit tablosundan gelir, örneğin 3'lük çekirdek 0,25, 0,5 ve 0,25'tir. 9'luk tablo OpenCV 5'te eklendi; OpenCV 4 bu boyda σ'yı boydan türetir. Site OpenCV 5'i izler. Yumuşatma konusu sürüme göre değişen sonuç vermesin diye 3, 5 ve 7 boyla sınırlıdır.
- HSV'den RGB'ye: OpenCV 8 bitlik sonucu yuvarlamaz, kırpar; hesap float32'dir. Site bunu birebir yazar. OpenCV 5 burada vektör komutlarıyla çarpıp toplamayı tek adımda, tek yuvarlamayla yapar; bu yüzden on binde birkaç kanal bir düzey farklı çıkar. Test en çok 1 düzey farka ve binde birden az farklı kanala izin verir. Renk uzayları defterinin beklenen hücresi sitenin float32 hesabını yazar, OpenCV'yi değil.

Canny'de OpenCV'nin varsayılanı L1 büyüklüktür, |gx| + |gy|; site de bunu kullanır ve kenar haritası birebir tutar.

**İkili levha.** Betik siluetin dışına 40 leke, içine 40 delik koyar. Bazı lekeler siluete bitişik düşer, bazı delikler siluetin kenarında açık kalır; ayrı bileşen olarak sayınca 39 leke ve 28 delik çıkar. Morfoloji metni sayıyı koddan alır.

**Varsayılan girdiler.** Sahnede denenerek seçildi:
- Dijital görüntü: büyüteç 27. satır, 20. sütun; gökyüzünden fıstıklı topa geçilen yer.
- Örnekleme ve niceleme: örnekleme adımı 4, 3 bit. Bloklar ve toplardaki yalancı kontur açıkça görünür. Adım 2'nin kuvveti olarak seçilir: 1, 2, 4 ya da 8; 64'ü bölmeyen adımlar OpenCV'nin küçültmesiyle tutmaz.
- Renk uzayları: HSV, ton kaydırma 90, yani 180 derece.
- Geometrik dönüşümler: 30 derece, ölçek 1,25, en yakın komşu. İleri eşlemede 1444 delik çıkar.
- Nokta işlemleri: gama 2; görüntünün açık tonları 40 ile 224 arasına yayılır.
- Histogram ve eşitleme: kontrast 0,4 oranında düşürülür, tonlar 54 düzeye sıkışır.
- Evrişim: keskinleştirme, 21. satır 43. sütun; toplam 400 çıkar ve 255'e kırpılır, taşma ilk denemede görülür.
- Yumuşatma filtreleri: tuz biber gürültüsü, Gauss, 5 × 5.
- Kenar bulma: x türevi, eşik 100.
- Canny: alt eşik 40, üst eşik 100, σ 1.
- Fourier dönüşümü: alçak geçiren, yarıçap 8.
- Eşikleme ve Otsu: elle, eşik 140; Otsu 180 seçer ve iki sonuç yan yana görülür.
- Morfoloji: açma, kare, 3 × 3; lekeler silinir, karşıtı kapamada delikler dolar.
- Bölge tabanlı segmentasyon: tohum 32. satır 8. sütun, gökyüzü; tolerans 20.

## PR

Tek branch, `feat/image-processing`. İçinde tek konulu commit'ler:
- piksel tahtasının yeni varlıkları;
- görüntü ve hesap kütüphanesi;
- konular, üç dört konuluk gruplar halinde;
- testler;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır.
