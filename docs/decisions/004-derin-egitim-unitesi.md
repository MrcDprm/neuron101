# 004: Derin ağları eğitmek ünitesinin yapısı

Durum: onaylandı, 2026-12-06.

## Sorun

8. ünitede 9 konu var: kaybolan ve patlayan gradyan, başlangıç ağırlıkları, momentum, RMSProp ve Adam, öğrenme oranı planı, L1 ve L2 düzenlileştirme, dropout, batch normalization, erken durdurma. Adresleri ve adları `src/lib/yol.ts`'te zaten var. Kod yazmadan beş şeyin kararlaştırılması gerekiyor:

1. Her konunun hangi sahnede anlatılacağı.
2. Momentum, Adam ve öğrenme oranı planının kayıp yüzeyi. Yüzey sahnesi bugün yalnızca en yüksek noktayı arıyor.
3. Hangi veriyle anlatılacağı.
4. Rastgelelik.
5. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Sahneler

**Seçilen yol:** yeni sahne türü yok, her konu mevcut sahnelerden birini kullanır.

- **Kaybolan ve patlayan gradyan**, ağ tahtası. Her katmanında tek nöron olan bir zincir. İleri yayılımda düğümlerde aktivasyonlar, geri yayılımda her katmanın gradyanı yazar. Gradyan her katmanda w · f′(z) ile çarpılır: sigmoidde bu çarpan en çok 0,25 · w olduğu için gradyan katman katman küçülür; ReLU'da z pozitifken çarpan w'dir, w birden büyükse gradyan büyür. Gerçek ağlarda her katmanda çok nöron vardır; zincir aynı çarpımı tek sayıyla gösterir. Girdiler: aktivasyon, sigmoid, tanh ya da ReLU; ağırlık w; derinlik.
- **Başlangıç ağırlıkları**, grafik tahtası. Altı katmanlı, her katmanında 32 nöron olan bir ağa 64 rastgele örnek verilir. Her katman için bir çubuk: o katmandaki aktivasyonların standart sapması; sonraki adımda aynısı gradyanlar için. Küçük başlangıçta değerler katman katman söner; büyük başlangıçta tanh doyar, ReLU'da değerler büyür. He iki aktivasyonda da, Xavier yalnızca tanh'te sapmayı katmanlar boyunca korur; ReLU'da Xavier'le sapma katman katman söner. Girdiler: kural, küçük, büyük, Xavier ya da He; aktivasyon, tanh ya da ReLU.
- **Momentum**, yüzey sahnesi. Kayıp vadisinde iki iz: gradyan inişi dik yamaçlar arasında zikzak çizer, momentum hız biriktirip vadinin tabanı boyunca ilerler. Sağdaki grafik kaybı adım adım çizer. Girdiler: öğrenme oranı, β.
- **RMSProp ve Adam**, yüzey sahnesi. Aynı vadide dört iz: gradyan inişi, momentum, RMSProp, Adam. RMSProp her ağırlığın adımını, o ağırlığın gradyan karelerinin hareketli ortalamasının köküne böler; dik yönde adım küçülür, yatık yönde büyür. Adam buna momentumu ve başlangıç düzeltmesini ekler. Girdiler: öğrenme oranı, öne çıkan yöntem.
- **Öğrenme oranı planı**, yüzey sahnesi. Gerçek eğitimde mini-batch gradyanı gürültülüdür; sahnede bu, gradyana tohumlu gürültü eklenerek taklit edilir ve metin bunu söyler. Sabit oranla iz dibin çevresinde titrer; basamaklı ve kosinüs planında adımlar küçülür, iz dibe oturur. Girdiler: plan, sabit, basamaklı ya da kosinüs; başlangıç oranı; tohum.
- **L1 ve L2 düzenlileştirme**, veri tahtası, tablo açık. 3. ünitenin aşırı öğrenme konusundaki 7. dereceden polinom ve dondurma günleri. λ büyüdükçe eğri yumuşar. Soldaki tablo derece ve katsayı sütunlarıyla katsayıları gösterir: L2 hepsini küçültür, L1 bazılarını tam sıfıra indirir. Doğrulama hatası her λ için ölçülür. Girdiler: tür, L1 ya da L2; λ.
- **Dropout**, ağ tahtası. İki girdi, dörder nöronlu iki gizli katman, bir çıktı; ağırlıklar kodda sabit. Her eğitim adımında gizli nöronlar p olasılıkla düşer, düşenler soluk çizilir; kalanların çıktısı 1 / (1 − p) ile büyütülür, PyTorch'taki gibi. Test adımında bütün nöronlar açıktır ve ölçek yoktur. Girdiler: p, tohum.
- **Batch normalization**, matris tezgahı. Dondurma verisinden dört günlük bir mini-batch, iki sütun: sıcaklık ve satış. Sütun ortalaması, varyans, normalleştirilmiş matris, γ ve β ile çıktı. Son adımda çıkarım: batch istatistikleri yerine eğitim boyunca biriken ortalamalar kullanılır. Girdiler: iki sütunun γ ve β değerleri, batch'e giren günler.
- **Erken durdurma**, veri tahtası. Yatay eksen epok, dikey eksen kayıp. Dondurma günlerinde küçük bir ağ eğitilir: bir gizli katman, 8 tanh nöron, Adam ile. Eğitim kaybı hep iner; doğrulama kaybı önce iner, sonra yükselir. Sabır sayacı, durma noktası ve en iyi ağırlıklara dönüş gösterilir. Girdiler: sabır, tohum.

**Bedeli:** ağ tahtasına düşen nöron görünümü eklenir. Düğümdeki sayı çok küçük gradyanları da okunur yazmalı: 0,00012 düğümde 1e−4 diye yazılır; sıfıra yuvarlanırsa kaybolma görünmez. Bu yazılar çakışma testine girer.

## 2. Kayıp yüzeyi

Momentum, Adam ve öğrenme oranı planı iki ağırlıklı bir kayıp yüzeyinde anlatılır. Gradyan inişinin zikzağı ve Adam'ın ağırlık başına adımı ancak iki boyutta görünür. 3. ünitedeki gradyan inişi tek boyutluydu, arazi sahnesinde.

**Yüzey:** eksenlere hizalı uzun bir vadi, L(w₁, w₂) = a (w₁ − c₁)² + b (w₂ − c₂)², b a'nın yaklaşık 20 katı. w₂ yönünde dik, w₁ yönünde yatık; dip merkezden uzakta. Vadi eksenlere hizalı seçildi, çünkü RMSProp ve Adam her ağırlığı ayrı ölçekler ve faydaları en açık bu durumda görünür. Eğik bir vadide momentum yine işe yarar, ama Adam'ın farkı bulanıklaşır.

**Seçenekler:**
1. Kaybı ters çevirip yüzey sahnesinde tepe gibi çizmek. Sahne değişmez, ama metin kayıp iner derken sahne yükselir.
2. Yüzey sahnesine çukur kipi: bantlar kayba göre boyanır, en alçak nokta işaretlidir, sağdaki grafik kaybın inişini çizer.
3. Yeni bir eş yükselti sahnesi. Yüzey sahnesinin yaptığını ikinci kez yazmak olur.

**Seçilen yol:** 2. Bantlar yine derlemede hesaplanır, d3-contour tarayıcıya gitmez. Eşikler dibe yakın sıklaşır ki vadinin tabanı okunsun.

**Bedeli:** yüzey sahnesi ve bant dosyası iki kipi taşır, yeni yüzey çakışma testine girer. Büyük öğrenme oranında iz vadiden çıkabilir; iz haritanın kenarında kalır ve uyarı bunu söyler.

**Uygulamada:** vadi L = 0,1 (w₁ − 3,5)² + 2 (w₂ + 1)², başlangıç noktası (−4, 2,5), harita her eksende −5 ile 5 arası. Varsayılanlar simülasyonla seçildi:
- Momentum: η = 0,4, β = 0,5, 30 adım. Gradyan inişi belirgin zikzak çizer, momentum tabanda kayar. Bu ayarda momentum dik yönde gradyan inişinden biraz daha uzun salınır; kazanç yatık yöndendir ve metin bunu öyle söyler. İlk denenen 0,45 ve 0,7'de iz düğümlendiği için bu değerler bırakıldı.
- RMSProp ve Adam: η = 0,25, 40 adım. RMSProp ve Adam öndedir; saf karesel vadide Adam'ın momentumu dibi geçirebilir, metin bunu saklamaz.
- Öğrenme oranı planı: η₀ = 0,4, gürültünün standart sapması 1, 60 adım, tohum 8. Denenen 30 tohumun hepsinde plan sabit orandan iyidir; 8, farkın açık göründüğü tohumdur.

Formüller PyTorch'la aynıdır: momentumda v = β v + g, RMSProp'ta `alpha` 0,9, Adam'da `betas` 0,9 ve 0,999, ikisinde de ε = 1e−8. RMSProp'un PyTorch varsayılanı 0,99'dur; 0,9 seçildi ki ortalama 40 adımda ısınsın, kütüphane paneli bu değeri açıkça yazar. Oran 0,5 olunca gradyan inişinin w₂ salınımı sönmez; üç konuda da oran 0,05 ile 0,5 arasındadır ve 0,5'i ayrı bir uyarı söyler. Momentumda bu durum kendi adımlarıyla anlatılır: sönmeyen zikzak, iki yamaç arasında kalan gradyan inişi ve momentumun salınımı küçülttüğü sonuç. İlk taslakta oran 0,6'ya kadar gidiyordu; 0,5'in üstünde gradyan inişi vadiden çıktığı için sonuç metni üç ayrı duruma bölünmek zorunda kalıyordu ve aralık 0,5'te bırakıldı.

Logaritmik kayıp grafiğinin tabanı sabit değildir: izlerdeki en küçük kaybın altındaki onun kuvvetidir, en az 1e−18. Sabit bir taban küçük kayıpları tabana yapıştırıp eğriyi düz gösteriyordu.

## 3. Veri

**Seçilen yol:** üç konu 3. ünitenin dondurma verisini kullanır; öğrenci veriyi tanıyor, PCA da aynı veriyi kullanmıştı.

- **L1 ve L2:** aşırı öğrenme konusundaki sekiz eğitim günü, doğrulama günleri ve 7. dereceden polinom. 3. ünitede bu polinom sekiz günün hepsinden geçiyordu; burada aynı model düzenlileştirmeyle dizginlenir.
- **Erken durdurma:** aynı günler, bu kez küçük bir ağla. Ünitenin konusu derin ağlar; erken durdurma bir ağın eğitimini izler.
- **Batch normalization:** dört günün sıcaklığı ve satışı. İki sütunun ölçekleri çok farklı; normalleştirme PCA'daki standartlaştırmanın batch üzerindeki halidir.

Ağın içini anlatan konular veri kullanmaz: kaybolan gradyanda tek bir girdi, başlangıç ağırlıklarında ve dropout'ta üretilen girdiler. Optimizasyon konuları yalnızca kayıp vadisini kullanır.

**Bedeli:** polinom katsayıları ancak x aynı ölçeğe getirilirse kıyaslanabilir; x −1 ile 1 arasına ölçeklenir, tablo bu ölçekteki katsayıları gösterir. Erken durdurmada eğrinin biçimi başlangıç ağırlıklarına bağlıdır; varsayılan tohum, doğrulama kaybının belirgin bir dip yaptığı bir tohumdur ve bunu bir test denetler.

**Uygulamada:**
- L1 ve L2: amaç J = (1/n) Σ (y − ŷ)² + λ · R(c), kesişim ceza almaz. λ = 10ᵏ, k −2 ile 1 arasında çeyrek adımlarla, 13 değer. L2 kapalı biçimde çözülür. L1 koordinat inişiyle çözülür: λ büyükten küçüğe gider, her λ bir öncekinin katsayılarından başlar ve bir turdaki en büyük değişim 1e−12'nin altına inince durur. 0,01'in altında iniş çok yavaşlar, 0,003'te 100 000 turda bile yakınsamaz; aralık bu yüzden 0,01'de başlar. scikit-learn cezayı başka ölçekler: Ridge alpha = 8λ, Lasso alpha = λ / 2. Testler katsayıları iki sınıfın sonuçlarıyla karşılaştırır. Varsayılan L2 ve k = −1,5. Doğrulama hatası, iki cezanın da inebildiği değerin, yani iki türün en iyi doğrulama hatalarından büyüğünün üç katını geçerse uyarı verilir. Eşik iki türde ortaktır: L1'in en iyisi L2'ninkinin yarısından küçük olduğundan, kendi en iyisine göre ölçülen L1 iyi sayılacak hatalarda da uyarıyordu. L1'in en iyi λ'sı 1'dir ve yalnızca c₁'i bırakır; 3. ünitede de en iyi polinom doğruydu.
- Erken durdurma: sıcaklık t = (x − 22) / 5, satış u = (y − 40) / 10 ile ölçeklenir; kayıplar 100 ile çarpılıp satışın biriminde yazılır. Birinci katmanın ağırlıkları ve sabit terimleri ±2, çıktı katmanınkiler ±1/√8 aralığında düzgün dağılımla çekilir. Adam, oran 0,05, tam batch, 1000 epok. Varsayılan tohum 6: doğrulama kaybı 32. epokta 0,12 ile dibe iner, 1000. epokta 7,3'e çıkar. Sabır 5 ile 300 arasında, varsayılanı 20; denenen 99 tohumun hepsinde eğitim 1000. epoktan önce durur ve bunu bir test denetler. Kısa sabır bir tümsekte durabilir, uyarı bunu söyler. Grafik iki ekseni logaritmik bir veri tahtasıdır; veri tahtasına bunun için `xLog` ve `yLog` alanları eklendi. Kayıp ekseninin tabanı 0,001'dir: 99 tohumun hiçbirinde doğrulama kaybı bunun altına inmez, en küçüğü 0,0033'tür. Metinler 0,01'den küçük kayıpları 3,3e−3 gibi kısa yazımla yazar.
- Defterler aynı hesabı saf Python'da yapar. 1000 epokluk eğitimde tanh ve üs alma yalnızca dört işlemle hesaplanır: işletim sistemleri arasındaki son basamak farkları Adam'da büyüyüp defterle siteyi ayırabilirdi.

## 4. Rastgelelik

Rastgelelik dört konuda var: başlangıç ağırlıklarında ağırlıklar ve girdiler, dropout'ta maskeler, öğrenme oranı planında gradyan gürültüsü, erken durdurmada ağın başlangıç ağırlıkları. Hepsi `src/lib/rastgele.ts`'teki tohumlu üreteçle, normal dağılımlı sayılar onun Box-Muller fonksiyonuyla üretilir.

Tohum dropout'ta, öğrenme oranı planında ve erken durdurmada bir girdidir; varsayılanı konunun anlattığı durumu gösteren bir tohumdur. Başlangıç ağırlıklarında tohum sabittir. Onaylanan ilk sürümde ağ 8 katman, 64 nöron ve 128 girdiydi; defter aynı hesabı saf Python'da yaptığı için bu boyutta beş saniyeyi aşıyordu, uygulamada 6 katman, 32 nöron ve 64 örneğe indirildi. Bu boyutta sekiz durumdan yedisinin gidişatı denenen 30 tohumun hepsinde aynıdır. Xavier ile ReLU'da geri yöndeki oran beşte bir sınırına yakındır ve bazı tohumlarda korunur sayılır; sabit tohumun sekiz durumu beklendiği gibi gösterdiğini bir test denetler. Kaybolan gradyan, momentum, Adam, L1 ve L2 ile batch normalization rastgelelik kullanmaz. Defterler üreteci Python'da yeniden kurar, 7. ünitedeki gibi.

## 5. Dosyalar ve adlar

Mevcut düzen bozulmaz: hesap `src/lib/` altında, içerik `icerik/08-derin-egitim/` altında, konu klasörleri `yol.ts`'teki adlarla.

| Dosya | İçerik |
|---|---|
| `src/lib/derin-ag.ts` | tek nöronlu zincirde ileri ve geri yayılım, katman katman aktivasyon ve gradyan istatistikleri, başlatma kuralları, dropout maskeleri, batch normalization |
| `src/lib/inis-yontemleri.ts` | gradyan inişi, momentum, RMSProp, Adam ve öğrenme oranı planları; her yöntem aynı imzayla adım adım iz verir |
| `src/lib/vadi.ts` | kayıp vadisi: kayıp, gradyan, dip noktası |
| `src/lib/duzenlilestirme.ts` | L2 ile kapalı biçimde, L1 ile koordinat inişiyle polinom uydurma; erken durdurmanın küçük ağı ve eğitimi |
| `src/components/sahneler/YuzeySahnesi.tsx`, `src/lib/yuzey-bant.ts` | çukur kipi ve vadinin bantları |
| `src/components/sahneler/AgSahnesi.tsx` | düşen nöron görünümü |
| `src/lib/bicim.ts` | dar yerler için kısa sayı yazımı, 6e−5 gibi; metinlerde `{ad:e}` |
| `src/components/sahneler/GrafikSahnesi.tsx` | çubuğun üstündeki sayının kısa yazımı |
| `src/components/sahneler/TezgahSahnesi.tsx`, `src/lib/alet-turleri.ts` | matris başına hücre genişliği |
| `src/lib/konu.ts` | `yamaBirlestir`: aynı varlığa dokunan yama parçalarını alan alan birleştirir |

Yeni alanlar: yüzey çiziminde `kip`, değeri `tepe` ya da `cukur`, ve eski `tepe` alanının yerine en yüksek ya da en alçak noktayı tutan `isaret`; çukur kipinde işaret varlığı `dip`; izde `renk`; grafikte `alt`, `ust` ve logaritmik eksen için `log`; grafik noktasında `seri`, `renk` ve `opacity`, her seri ayrı bir çizgi olur; yazıda `renk`, yanına aynı renkte bir işaret çizilir; ağ tahtasında düğüme `dusuk` alanı; ağ düğümünde ve grafik çubuğunda `bicim`, değeri `kisa`; tezgah matrisinde `hucreGenislik`. Kütüphane panellerinde 5. ünitedeki gibi PyTorch kullanılır: `nn.init.xavier_normal_` ve `kaiming_normal_`, `momentum` değeriyle `torch.optim.SGD`, `RMSprop`, `Adam`, `lr_scheduler.StepLR` ve `CosineAnnealingLR`, `nn.Dropout`, `nn.BatchNorm1d`; erken durdurmada PyTorch'un hazır bir aracı olmadığı için sabır döngüsü elle yazılır. L1 ve L2'nin kütüphane paneli scikit-learn'ün `Ridge` ve `Lasso` sınıflarını kullanır, metin PyTorch'taki `weight_decay` ayarını da anlatır.

## Ünitenin bölümleri

Her bölüm kendi branch'inde:
1. Ağın içi: kaybolan ve patlayan gradyan, başlangıç ağırlıkları, dropout, batch normalization. Ağ tahtasına düşen nöron görünümü. Tek PR.
2. Vadide iniş: yüzey sahnesinin çukur kipi, kayıp vadisi, momentum, RMSProp ve Adam, öğrenme oranı planı. Tek PR.
3. Aşırı öğrenmeye karşı: L1 ve L2 düzenlileştirme, erken durdurma. Tek PR.
