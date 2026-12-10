# 008: Diziler ünitesinin yapısı

Durum: onaylandı, 2026-12-10.

## Sorun

12. ünitede 11 konu var: dizi verisi, tokenizasyon, kelime gömmeleri, RNN, zamanda geri yayılım, LSTM ve GRU, kodlayıcı ve çözücü, dikkat mekanizması, self-attention, transformer bloğu, dil modeli metni nasıl üretir. Adresleri ve adları `src/lib/yol.ts`'te zaten var. 2026-12-07 kararıyla ünite tek PR'da gelir. Önceki ünitelerin hepsi görüntü ya da sayı tablosuyla çalıştı; bu ünitede ilk kez metin var ve site iki dilli. Kod yazmadan altı şeyin kararlaştırılması gerekiyor:

1. Modellerin hangi metinle ve hangi dizilerle öğreneceği, Türkçe ve İngilizce sayfaların aynı modeli mi kullanacağı.
2. Hangi modellerin betikte eğitileceği, hangi hesapların tarayıcıda yapılacağı.
3. Her konunun sahnesi ve girdileri; planda adı geçen dizi bandı sahnesinin yazılıp yazılmayacağı.
4. Tokenizasyonun hangi yöntemle anlatılacağı.
5. Kütüphane paneli ve testlerin neyle karşılaştırılacağı.
6. Yeni kodun hangi dosyalarda duracağı ve adları.

## 1. Veri

**Seçenekler:**
1. Gerçek metin: Vikipedi, Tatoeba'nın Türkçe ve İngilizce cümle çiftleri. Gerçek cümleler ikna edicidir. Ama tarayıcıda çalışacak birkaç bin parametrelik bir model bu metinlerde anlamsız çıktı verir. Lisansları atıf ister, veri büyüktür.
2. Hazır eğitilmiş vektörler ve modeller: GloVe, fastText, GPT-2. Kral eksi erkek artı kadın gibi ünlü örnekler gerçekten çalışır. Ama dosyalar yüzlerce megabayttan birkaç gigabayta kadar çıkar, siteye ancak küçük bir parçası girer. Ayrıca GPT-2 gibi bir model tarayıcıda adım adım gösterilemeyecek kadar büyüktür.
3. Betiğin bir dilbilgisinden ürettiği küçük, iki dilli bir dünya: her cümlenin Türkçesi ve İngilizcesi birlikte üretilir.

**Seçilen yol:** 3, yanına dil dışı iki veri:
- **Küçük dünya derlemi:** yaklaşık 40 kök kelime. Özneler kedi, köpek, kuş, çocuk ve öğretmen gibi; nesneler süt, elma, top ve kitap gibi; fiiller içmek, yemek, görmek ve okumak gibi; ayrıca sıfatlar, zaman sözcükleri, tekil ve çoğul. Dilbilgisi anlamlı cümle kurar: kedi süt içer, çocuk kitap okur, kitap süt içmez. Türkçe tarafta ekler gerçek kurallarla çekimlenir: kediler, sütü, elmayı, içti, içiyor. Her cümlenin İngilizce karşılığı aynı anda üretilir: the cats drank the milk. Yaklaşık 20 bin cümle çifti.
- **Hatırlama görevi:** dört sembolden biri, ardından L tane rastgele dolgu sembolü, sonunda bir soru işareti. Model ilk sembolü söylemelidir. Hochreiter ve Schmidhuber'in 1997 deneylerinin sade halidir; L büyüdükçe RNN'in neden unuttuğunu ve LSTM'in neden unutmadığını gösterir.
- **Zaman serisi:** betiğin ürettiği iki yıllık günlük sıcaklık; mevsim, haftalık dalga ve gürültüden oluşur.

Türkçe sayfa Türkçe metinle, İngilizce sayfa İngilizce metinle eğitilmiş modeli gösterir. Çeviri konuları iki sayfada da Türkçeden İngilizceye çevirir; İngilizce sayfada Türkçe kelimelerin altında İngilizce karşılıkları yazar. Türkçede fiil sonda, İngilizcede ortadadır; dikkat ısı haritasında bu yüzden çapraz bir desen çıkar ve bu, ünitenin en iyi örneklerinden biridir.

**Bedeli:**
- Modeller yalnızca bu küçük dünyanın cümlelerini bilir. Metin, gerçek dil modellerinin trilyonlarca tokenla ve milyarlarca parametreyle eğitildiğini, buradakilerin aynı fikrin küçültülmüş hali olduğunu söyler. Kral eksi erkek artı kadın örneği metinde anlatılır, sahnede küçük dünyanın kendi benzetmesi gösterilir: kedi eksi kediler artı köpekler.
- Gömme ve dil modelleri her dil için ayrı eğitilir; model ve veri dosyası sayısı ikiye katlanır.

## 2. Eğitim ve hesap

**Seçilen yol:** 10. ve 11. ünitedeki gibi öğrenen modeller `scripts/dizi_egit.py`'de PyTorch'la, float64'te ve sabit tohumla eğitilir, ağırlıklar JSON'a yazılır. Site yalnızca ileri yayılımı yapar; tek istisna, zamanda geri yayılımın gradyanlarıdır. Eğitilenler:
- **Skip-gram gömmeleri:** negatif örneklemeli, 16 boyutlu, her dil için bir tane.
- **RNN dil modeli:** tanh'lı Elman ağı, 16 gizli birim, kelime düzeyinde, her dil için bir tane.
- **Hatırlama ağları:** aynı gizli boyutta bir RNN, bir LSTM ve bir GRU, aynı görevde.
- **Çeviri modelleri:** GRU kodlayıcı ve çözücü; biri dikkatsiz, biri Bahdanau'nun toplamalı dikkatiyle.
- **Transformer dil modeli:** GPT-2 düzeninde, katman normalleştirmesi önde, 16 boyutlu gömme, iki dikkat başı, iki blok, ReLU'lu ileri beslemeli katman, sinüslü konum kodlaması; her dil için bir tane. Parametre sayısı 10 bin civarında olur.

Tarayıcıda TypeScript ile yapılanlar, girdiler değişince anında yenilenir:
- kayan pencere, eğitim ve test ayrımı;
- BPE'nin eğitimi ve kodlaması;
- kosinüs benzerliği, en yakın komşular, benzetme aritmetiği, PCA ile iki boyuta indirme; PCA 7. üniteden gelir;
- RNN, LSTM ve GRU'nun ileri yayılımı; RNN ve LSTM için zamanda geri yayılım;
- açgözlü çeviri ve dikkat ağırlıkları;
- transformer bloğunun ileri yayılımı;
- sıcaklık ve top-k ile örnekleme, tohumlu rastgele sayılarla.

**Bedeli:** eğitim sahnede görünmez, yalnızca sonucu görünür. Gradyanın elle yazılan geri yayılımı yalnızca RNN ve LSTM içindir; GRU'nun gradyanı gösterilmez.

## 3. Sahneler

Plan üç konuyu dizi bandına koymuştu: dizi verisi, tokenizasyon, dil modeli. Bu sahne türü henüz yok.

**Seçenekler:**
1. Dizi bandını yazmak: token kartlarının dizildiği bir şerit.
2. Bu üç konuyu var olan sahnelere dağıtmak: kartları matris tezgahının hücreleri, seriyi grafik tahtası gösterir.

**Seçilen yol:** 1. Tokenlar bu ünitenin ana nesnesi; bir kartın üstünde metni, altında kimlik numarası yazmalı. Tezgahın hücreleri sayı için yapıldı, uzun bir kelimeyi taşımaz. Dizi bandının varlıkları:
- **Token kartı:** metin, kimlik numarası, renk, vurgu. Yarım kalmış bir UTF-8 baytı onaltılık yazılır.
- **Pencere:** kartların ya da serinin bir bölümünü saran çerçeve; girdi ve hedef iki ayrı renkte.
- **Seri:** noktalı bir çizgi; eğitim ve test kısmı ayrı tonda.
- **Olasılık çubukları:** sonraki token için en olası adaylar, değerleriyle.

Var olan sahnelere eklenenler:
- **Ağ sahnesi:** vektör şeridi ve blok. Vektör şeridi gizli durumu yan yana renkli hücreler olarak çizer. Blok adı olan bir dikdörtgendir: kapı, katman normalleştirmesi, dikkat ve ileri beslemeli katman gibi; içindeki doluluk bir kapının ne kadar açık olduğunu gösterir.
- **Matris tezgahı:** ısı boyaması, satır ve sütun adları, maske. Hücreler toprak tonlarıyla boyanır, satır ve sütunlarda kelimeler yazar, maskeli hücre taranır.

Hepsi çakışma testine girer. Varsayılan değerler uygulamada denenerek seçilir ve bu kayda Uygulamada başlığıyla yazılır.

- **Dizi verisi, dizi bandı.** Sıcaklık serisinde bir pencere kayar; penceredeki günler girdi, sonraki gün hedeftir. Aynı pencere bir cümlede kelimeler üstünde de kayar. Eğitim ve test zamana göre ayrılır; karıştırılarak ayrılırsa gelecekten bilgi sızar, hesap kutusunda bunun farkı görünür. Girdiler: seri ya da cümle, pencere boyu, adım, ufuk.
- **Tokenizasyon, dizi bandı.** Aynı cümle karakterlere, kelimelere ve BPE parçalarına bölünür. BPE en sık yan yana duran çifti birleştirir; birleştirme sayısı arttıkça Türkçede ekler ayrı parçalar olarak ortaya çıkar: kedi ve ler. Türkçe harflerin UTF-8'de iki bayt olduğu ve gerçek tokenizer'ların aynı cümlenin Türkçesini İngilizcesinden daha çok tokena böldüğü gösterilir. Girdiler: cümle, yöntem, birleştirme sayısı.
- **Kelime gömmeleri, nokta düzlemi.** Önce one-hot gösterimin her kelimeyi diğerlerine eşit uzaklıkta bıraktığı anlatılır. Sonra skip-gram'ın bir cümleden çıkardığı kelime çiftleri gösterilir. 16 boyutlu vektörler PCA ile düzleme iner: hayvanlar, yiyecekler ve fiiller ayrı yerlerde toplanır. Seçilen kelimenin en yakın komşuları kosinüs benzerliğiyle yazar; benzetme aritmetiği bir okla çizilir. Girdiler: kelime, benzetme.
- **RNN, ağ.** Ağ cümle boyunca açılır; her adımda yeni kelime ve önceki gizli durum yeni gizli durumu verir, ağırlıklar her adımda aynıdır. Her adımın altında sonraki kelime için en olası üç aday çıkar. Girdiler: cümle, adım.
- **Zamanda geri yayılım, ağ.** Hatırlama görevinde kayıp yalnızca son adımda doğar. Gradyan geriye akarken her adımda aynı matristen ve tanh'ın türevinden geçer, küçülür; ilk sembolün etkisi kaybolur. Yinelemeli ağırlık matrisi büyütülünce gradyan bu kez patlar; gradyan kırpma bir adımda anlatılır. Girdiler: gecikme L, ağırlık ölçeği, adım.
- **LSTM ve GRU, ağ.** Aynı görevde LSTM'in unutma, girdi ve çıktı kapıları her adımda açılıp kapanır; hücre durumu bant gibi akar ve gradyanı taşır. GRU'nun iki kapısı aynı yerde gösterilir. Hesap kutusunda üç ağın gecikmeye göre doğruluğu ve parametre sayıları yazar. Girdiler: model, gecikme L, adım.
- **Kodlayıcı ve çözücü, ağ.** Kodlayıcı Türkçe cümleyi okur ve tek bir vektöre sıkıştırır; çözücü İngilizce cümleyi kelime kelime yazar. Hesap kutusunda doğruluk cümle uzunluğuna göre yazar; uzun cümlelerde tek vektörün darboğaz olduğu görünür. Eğitimde çözücüye doğru kelimenin verildiği, teacher forcing, bir adımda söylenir. Girdiler: cümle, adım.
- **Dikkat mekanizması, matris tezgahı.** Aynı çeviri bu kez dikkatli modelle yapılır. Çözücü her adımda bütün kodlayıcı durumlarına ağırlık verir; satırları İngilizce, sütunları Türkçe kelimeler olan ısı haritası satır satır dolar. Fiilde ağırlık cümlenin sonuna kayar. Girdiler: cümle, çözücü adımı.
- **Self-attention, matris tezgahı.** Transformer dil modelinin ilk bloğundan bir baş: kelime vektörlerinden Q, K ve V matrisleri çıkar; Q çarpı K'nın devriği, karekök d'ye bölünür, softmax'tan geçer ve V ile çarpılır. Nedensel maske açılınca her kelime yalnızca kendinden öncekilere bakar. Önceki konunun dikkatiyle farkı: burada kelimeler birbirine bakar. Girdiler: cümle, baş, maske, adım.
- **Transformer bloğu, ağ.** Blok parça parça dizilir: konum kodlaması, katman normalleştirmesi, çok başlı dikkat, artık bağlantı, ileri beslemeli katman. Konum kodlaması kapatılınca model kelimelerin sırasını ayırt edemez; aynı kelimelerin iki sırası aynı çıktıyı verir. Gerçek modellerin boyutları metinde yazar: GPT-2'nin en küçüğü 124 milyon parametre. Girdiler: cümle, blok, konum kodlaması açık ya da kapalı.
- **Dil modeli metni nasıl üretir, dizi bandı.** Başlangıç kelimelerinden sonra sonraki token için olasılık çubukları çıkar. Bir token seçilir, banda eklenir ve döngü sürer. Sıcaklık düşükken model hep aynı cümleyi yazar, yüksekken anlamsızlaşır; top-k uçtaki adayları keser. Girdiler: başlangıç, sıcaklık, top-k, tohum.

## 4. Tokenizasyon

**Seçenekler:**
1. Kelime düzeyi: anlatması kolay ama sözlükte olmayan kelime bilinmez, Türkçenin ekleri sözlüğü patlatır.
2. Karakter düzeyi BPE: Sennrich ve diğerlerinin 2016 yöntemi; harfler üstünde çalışır.
3. Bayt düzeyi BPE: GPT-2'den beri kullanılan yöntem; metin önce UTF-8 baytlarına çevrilir, bir düzenli ifadeyle kelime parçalarına ayrılır, birleştirmeler baytlar üstünde öğrenilir.

**Seçilen yol:** 3. Bugünkü modellerin yaptığı budur ve Türkçe için öğretici bir sonucu var: ç, ğ, ı, ö, ş ve ü ikişer bayttır, az birleştirmede ikiye bölünürler. Kelime düzeyi ilk adımda karşılaştırma olarak gösterilir. Bölme düzenli ifadesi GPT-2'ninkidir; JavaScript'in Unicode sınıflarıyla aynen yazılır.

**Bedeli:** bayt kartları Türkçe harfin yarısını gösterdiğinde okunmaz; bu kartlarda onaltılık yazılır. Eğitim tarayıcıda olduğu için derlemin küçük bir örneğinde yapılır.

## 5. Kütüphane ve testler

**Seçilen yol:** sıfırdan paneli NumPy'dır. Kütüphane paneli konuya göre değişir:
- dizi verisi: `numpy.lib.stride_tricks.sliding_window_view` ve PyTorch'un `unfold`'u;
- tokenizasyon: tiktoken; sitenin öğrendiği birleştirmeler `tiktoken.Encoding`'e verilir; gerçek kodlamalar, `o200k_base` gibi, beklenen çıktıyla gösterilir;
- kelime gömmeleri: PyTorch'un `nn.Embedding`'i ve `cosine_similarity`'si; gensim'in `Word2Vec`'i beklenen çıktısız gösterilir;
- RNN, zamanda geri yayılım, LSTM ve GRU: `nn.RNN`, `nn.LSTM`, `nn.GRU`, gradyanlar için autograd;
- kodlayıcı, çözücü ve dikkat: PyTorch;
- self-attention ve transformer: `F.scaled_dot_product_attention`, `nn.MultiheadAttention`, `nn.TransformerEncoderLayer`;
- dil modeli: PyTorch; Hugging Face transformers'ın GPT-2 ile `generate` kodu beklenen çıktısız gösterilir.

Testler:
- kayan pencere NumPy ile aynı;
- BPE'nin öğrendiği birleştirmeler betikteki Python eşiyle aynı, kodlaması aynı birleştirmelerle kurulan tiktoken'la birebir aynı;
- kosinüs, komşular ve benzetme NumPy ile 1e-9 içinde aynı;
- RNN, LSTM ve GRU'nun ileri yayılımı PyTorch'un float64 sonucuyla, RNN ve LSTM'in gradyanları autograd ile 1e-9 içinde aynı;
- iki çeviri modelinin her adımı ve dikkat ağırlıkları PyTorch'la 1e-9 içinde aynı;
- self-attention `F.scaled_dot_product_attention` ile, transformer bloğu aynı ağırlıklar yüklenmiş `nn.TransformerEncoderLayer` ile 1e-9 içinde aynı;
- sıcaklık ve top-k'dan sonraki olasılıklar PyTorch ile aynı; örnekleme verilen rastgele sayılar için ters dağılım fonksiyonuyla aynı tokenı seçer.

**Bedeli:** referans dosyası yerelde PyTorch ve tiktoken kurulu olarak üretilir; ikisi de bu bilgisayarda kurulu. tiktoken'ın gerçek kodlamaları ilk kullanımda birkaç megabaytlık sözlük indirir. CI yalnızca JSON'u okur.

## 6. Dosyalar ve adlar

- `scripts/dizi_egit.py`: derlemin, hatırlama görevinin ve sıcaklık serisinin üretimi, modellerin eğitimi.
- `scripts/dizi_referans.py`: testlerin referans sayıları, `tests/veri/dizi-referans.json`.
- `src/lib/dizi-*.json`: her model ayrı dosyada; her konu yalnızca kendi modelini yükler. Derlem ve seri `src/lib/dizi-veri.json`'da.
- `src/lib/dizi.ts`: kayan pencere, BPE, kosinüs, benzetme, örnekleme.
- `src/lib/yinelemeli.ts`: RNN, LSTM ve GRU'nun ileri yayılımı, RNN ve LSTM'in geri yayılımı, kodlayıcı, çözücü ve dikkat.
- `src/lib/transformer.ts`: katman normalleştirmesi, çok başlı dikkat, konum kodlaması, blok, dil modeli.
- `src/components/sahneler/BantSahnesi.tsx` ve `src/lib/bant-sahnesi.ts`: dizi bandı ve yamaları.
- `icerik/12-diziler/<slug>/`: `yol.ts`'teki 11 slug.

Varlık adları: dizi bandında `token-<ad>`, `pencere-<ad>`, `seri-<ad>`, `olasilik-<ad>`; ağ sahnesinde `vektor-<ad>` ve `blok-<ad>`. Tezgahın ısı boyaması, satır ve sütun adları ve maskesi var olan `Matris`'e eklenen alanlardır.

Defterler ağırlıkları ilk kod hücresinde sayı listesi olarak taşır, önceki ünitelerdeki gibi.

Kaynaklar: Goodfellow, Bengio ve Courville, Deep Learning, 10. bölüm; Prince, Understanding Deep Learning, 12. bölüm; Jurafsky ve Martin, Speech and Language Processing, gömme, RNN ve transformer bölümleri; Elman 1990; Hochreiter ve Schmidhuber 1997, LSTM; Mikolov ve diğerleri 2013, word2vec; Cho ve diğerleri 2014, GRU; Sutskever ve diğerleri 2014; Bahdanau ve diğerleri 2015; Sennrich ve diğerleri 2016, BPE; Vaswani ve diğerleri 2017; Radford ve diğerleri 2019, GPT-2.

## PR

Tek branch, `feat/sequences`. İçinde tek konulu commit'ler:
- karar kaydı;
- dizi bandı sahnesi, ağ sahnesinin ve tezgahın yeni varlıkları;
- eğitim betiği, veri ve hesap kütüphaneleri;
- konular, üç dört konuluk gruplar halinde;
- testler;
- bu kaydın Uygulamada bölümü.

Bağımsız tarama PR hazır olunca bir kez yapılır.

## Uygulamada

Eğitim betiğinin sonuçları:
- **Gömmeler:** İki dilde de tekil ve çoğul benzetmeleri doğru çıkıyor: kediler eksi kedi artı köpek köpekleri, cats eksi cat artı dog dogs verir. Konuda seçilebilen dört benzetme iki dilde ölçüldü. Nesne ve fiil benzetmeleri tutmadığı için alınmadı.
- **RNN dil modeli:** Türkçede deneme kaybı 1,93, sonraki kelime doğruluğu 0,31; İngilizcede 1,36 ve 0,51. Parametre sayısı 3547 ve 2590.
- **Transformer dil modeli:** Türkçede kayıp 1,81, doğruluk 0,38; İngilizcede 1,28 ve 0,51. Parametre sayısı 9595 ve 8638.
- **Hatırlama ağları:** Gizli boyut 16. Deneme doğruluğu:

  | Gecikme | RNN | LSTM | GRU |
  |---|---|---|---|
  | 1, 2 ve 4 | 1,00 | 1,00 | 1,00 |
  | 8 ve 16 | yaklaşık 0,25 | 1,00 | 1,00 |
  | 32 | yaklaşık 0,25 | 0,26 | 1,00 |

  Parametre sayıları RNN 436, LSTM 1540, GRU 1172.
- **Çeviri modelleri:** Gizli boyut 32. Dikkatsiz modelin açgözlü çevirisi nokta dahil 4 tokenlık cümlelerde yüzde 94 tam doğru; uzunluk arttıkça düşüyor, 8 tokende yüzde 3, 9 ve üstünde hiç doğru yok. Dikkatli model her uzunlukta tam doğru.

Plandan farklar:
- **Hatırlama görevi:** Dolgu sembolleri yerine ilk adımdan sonra aynı dört kanala sigma 0,5 Gauss gürültüsü gelir, soru beşinci kanaldadır. Her tür ve her gecikme için ayrı model eğitilir.
  - Sembol dolgusunda düz RNN de görevi çözdü, unutma görünmedi. Gürültü bunu değiştirdi.
  - Sahnede gösterilen ağırlıklar RNN için 4, LSTM ve GRU için 16 adımla eğitilen modeldir.
- **Çeviri gizli boyutu:** 16 yerine 32. Bu boyutta dikkatsiz model kısa cümleleri büyük oranda doğru çevirir ve bozulmanın uzunlukla geldiği tabloda görünür.
- **Gradyan patlaması:** Bu modelde yinelemeli ağırlığı büyütmek gradyanı patlatmıyor, daha hızlı söndürüyor: tanh doyuma girer, türevi sıfıra yaklaşır. Gecikme 8, ölçek 2'de ilk adımın gradyanı son adımınkinin 8,6e−28 katı; ölçek 1'de 5,8e−14 katı. Patlama yalnızca ölçek 0,3 civarında, 11 adımdan uzun gecikmede çıkıyor: 24 adımda yaklaşık 760 kat. Konu bunu böyle anlatır; gradyan kırpma tek adımda anlatılır. `tests/dizi.test.ts` sönmeyi denetler.
- **Sahnedeki RNN'in bir tuhaflığı:** 4 adımla eğitilen RNN çift gecikmelerde doğru, tek gecikmelerde yanlış cevap verir; gizli durumu her adımda işaret değiştirir. Metin bunu söyler.
- **LSTM ve GRU'nun uzun gecikmesi:** 16 adımla eğitilen LSTM ve GRU, sahnenin gürültüsüyle 32 adımda da doğru cevap verir; 32 adımla baştan eğitilen LSTM ise yüzde 26'da kaldı. Metin bunu bilgiyi saklayabilmek ile saklamayı öğrenmek arasındaki fark olarak anlatır. Kütüphane panelinde `nn.LSTM` yerine `nn.LSTMCell` kullanılır: `nn.LSTM`'in döndürdüğü hücre durumu bir kopyadır ve her adımın gradyanı onunla alınamaz.
- **Dikkat ve fiil:** Kayıt fiilde ağırlığın cümlenin sonuna kaydığını söylüyordu. Deneme kümesinin 2000 cümlesindeki 2768 İngilizce fiilin yüzde 56'sında en büyük ağırlık Türkçe fiilin kendisinde, yüzde 44'ünde hemen sağındaki ve bağlacında ya da noktada. Bir kelime kayma, kodlayıcının tek yönlü olmasından gelir; Bahdanau çift yönlü kodlayıcı kullanmıştı. Metin ölçülen hali anlatır.
- **Konum kodlaması:** Kayıt konum kodu kapalıyken aynı kelimelerin iki sırasının aynı çıktıyı verdiğini söylüyordu. Nedensel maskeli bu modelde bu yalnızca ilk bloğun son kelimesi için doğru; ikinci blokta fark 0,05 ile 0,55 arası. Maskesiz dikkatte çıktılar yalnızca yer değiştirir. Sahne ilk blokta farkın sıfır, ikinci blokta açık olduğunu gösterir.
- **Tokenizasyon:** Kendi tek dilli BPE'lerimizde hangi dilin cümleyi daha çok tokena böldüğü cümleye göre değişiyor. Konu bunun yerine Türkçe cümlenin İngilizce metinle eğitilmiş BPE ile bölündüğü bir adım gösterir, örneğin 8 yerine 21 token. Gerçek tokenizer'ların sözlükleri indirilmediği için o200k_base yalnızca metinde ve kütüphane panelinde, beklenen çıktısız geçer. BPE tarayıcıda her girdi değişiminde iki dilde baştan eğitilir; birleştirme sayısının üst sınırı 150, en uzun süre 65 ms.
- **Dil modeli ve sıcaklık:** Düşük sıcaklık bu modelde hep aynı cümleyi vermez: küçük dünyanın dilbilgisi fiilin zamanını eşit olasılıkla seçtiği için model yedi ile yer gibi adaylara neredeyse eşit olasılık verir. Kesin aynı cümle top-k 1 ile çıkar. Sıcaklık 3'te 500 cümlenin 8 token içinde noktayla bitenleri top-k kapalıyken Türkçede 310, top-k 3'te 421. Metin bu ölçümleri anlatır.
- **Kelime gömmeleri:** Grup adları komşu noktalarıyla çakıştığı için komşular adımından sonra kaldırılır; gruplar renkleriyle ayrılır.

İki dil:
- `uret` dilden bağımsızdır; Türkçe ve İngilizce sayfa aynı adımları oynatır. Dile göre değişen her varlık `dil` alanıyla iki kez yazılır, sahne yalnızca kendi dilininkini çizer. Yazısı değişen tek varlık `metinTr` ve `metinEn` taşır. Bu kurallar `src/lib/sahne-dili.ts`'te; bant, ağ, tezgah ve düzlem sahneleri kullanır.
- Dile göre değişen sayılar `Tr` ve `En` ekli ayrı anahtarlarla gelir; her metin kendi dilininkini kullanır.
- Her sayfa iki dilin durumunu birlikte hesapladığı için transformer'ın iki dili tek dosyadadır. Çeviri ağırlıkları model başına ayrıdır: `dizi-ceviri-dikkatsiz.json`, `dizi-ceviri-dikkatli.json`; doğruluk tablosu `dizi-ceviri.json`'da.

Sahne ayrıntıları:
- Tezgahın ısı boyaması toprak tonlarıyladır; koyu hücrede sayı açık renk yazılır. Sütun adları matrisin üstünde dik yazılır, matrisin adı o zaman alta iner. Hücre anahtarı on ve üstü satır için `v1_12` biçimindedir, eski konular `v12` biçimini kullanmaya devam eder.
- Isı haritası ve self-attention matrisleri sahneye sığan cümlelerle sınırlıdır: dikkatte beş, self-attention'da altı, transformer'da beş cümle. Listeyi konular yerleşimi hesaplayarak kendisi seçer.

Varsayılan girdiler:
- **Dizi verisi:** sıcaklık serisi, pencere 7, adım 1, ufuk 1. Karışık ayrımda test hedeflerinin hepsi eğitimde görülür. Metin modunda akış her dilde ilk 16 tokendır; adımın üst sınırı 5, böylece her ayarda en az iki pencere çıkar. Karışık ayrım tohumdan bağımsız olsun diye her beşinci pencere teste gider.
- **Tokenizasyon:** ilk cümle, BPE, 100 birleştirme: kedi ve ler ayrı kart, ü iki bayt olarak görünür.
- **Kelime gömmeleri:** kedi, ilk benzetme. Kedi ile köpeğin benzerliği 0,84, kedi ile sütün 0,23.
- **RNN:** ikinci cümle, 5. adım. Türkçede doğru sonraki kelimenin olasılığı bağlamla 0,70, aynı kelime tek başına verilince 0,006.
- **Zamanda geri yayılım:** gecikme 8, ölçek 1, adım 5. 8, RNN'in şans düzeyine düştüğü ilk gecikmedir.
- **LSTM ve GRU:** LSTM, gecikme 16, adım 9.
- **Kodlayıcı ve çözücü:** 9 tokenlık bir cümle, 8. adım. Dikkatsiz model bu cümleyi yanlış çevirir; teacher forcing ile de 12 adımın yalnızca 8'ini bilir.
- **Dikkat:** küçük kuş büyük inekleri izler, 4. adım: watches satırında ağırlığın yüzde 92'si izler'de.
- **Self-attention:** sığan en uzun cümle, 1. baş, maske açık, 7. adım; ağırlığın çoğu tek bir kelimeye gider.
- **Transformer:** yaşlı öğretmen elma yedi, 1. blok, konum kodu açık; iki sıranın farkı iki dilde de görünür büyüklükte.
- **Dil modeli:** küçük köpek, sıcaklık 1, top-k 3, tohum 12. İlk token ikinci aday olur; üç tohum üç farklı ama düzgün cümle yazar.
