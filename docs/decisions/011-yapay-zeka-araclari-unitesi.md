# 011: Yapay zeka araçları ünitesi

Durum: onaylandı, 2026-12-16.

## Sorun

010 numaralı kayıt 15. üniteyi ana hatlarıyla çizdi: ad, konu listesi ve 14. üniteden geçen parçalar. Kayıtlı cevap yaklaşımı ve üç kuralı, Groq ve iki gpt-oss modeli, kayıt betiği, mesaj sahnesi ve `ag` etiketi aynen geçer. Bu kayıt geri kalanı kararlaştırır:

1. Konular ve her konunun ölçümü.
2. Görev setleri.
3. Belgeyle çalışmak konusunun gömmeleri.
4. Araç çağrısı ve ajan kayıtları, kod asistanı görevlerinde modelin yazdığı kodun nasıl çalıştırılacağı.
5. Görsel ve ses girdisi için model.
6. Sahne.
7. Kod paneli, defterler ve testler.
8. İstek bütçesi ve takvim.
9. Dosyalar ve adlar.
10. Ürünlerin ekranlarının nasıl gösterileceği.

Ünite ürün düğmelerini değil, düğmelerin arkasındaki mekanizmayı anlatır. Claude ve ChatGPT'nin arayüzü değişir; geçmişin her turda yeniden gönderilmesi, bağlam penceresi, araç döngüsü değişmez. Ürünlere özgü bir bilgi verilecekse tarihiyle ve kaynağıyla verilir.

## 1. Konular

010'daki listeden iki değişiklik: projeler, özel talimatlar ve bellek tek konu olur, çünkü üçü de aynı mekanizmadır: modele her sohbette kalıcı bir metin eklenir. Ajanlar ve kod asistanları ise iki konuya ayrılır; kod asistanı, ajan döngüsünün dosya okuyan, yazan ve test çalıştıran araçlarla kurulmuş halidir ve ayrı ölçülür. Ünite yine 11 konudur.

| # | Konu | Ölçüm | Set |
|---|---|---|---|
| 1 | Sohbet asistanı neyden oluşur | Ölçüm yok. Asistan; model, sistem promptu, konuşma geçmişi, araçlar ve arayüzden oluşur. Model durumsuzdur: her turda geçmişin tamamı yeniden gönderilir. Bir sohbetin her turunda gönderilen token sayısı tokenlayıcıyla hesaplanır ve büyüyen çubuk olarak gösterilir. | Sohbetler |
| 2 | Bağlam penceresi | Uzun bir belgenin başına, ortasına ve sonuna yerleştirilen bir bilgiyi bulma oranı. Pencere dolunca eski mesajların düşmesi ya da özetlenmesi tokenlayıcıyla, model çağırmadan gösterilir. | Uzun belge |
| 3 | Belgeyle çalışmak ve RAG | Parçalara bölme, arama, cevap. Kelime tabanlı arama ile gömme tabanlı aramanın doğru parçayı ilk üçte bulma oranı; bulunan parçalarla verilen cevabın doğruluğu. | Yardım merkezi |
| 4 | Projeler, talimatlar ve bellek | Model bir sohbetten bellek notu çıkarır, not yeni bir sohbete eklenir. Notta doğru bilginin bulunma oranı; yeni sohbette notla ve notsuz verilen cevabın, kullanıcıya özgü bilgiyi kullanma oranı. | Sohbetler |
| 5 | Araç kullanımı | Model cevap yerine bir fonksiyon çağrısı yazar, kod fonksiyonu çalıştırır, sonucu modele geri verir. Doğru aracın ve doğru argümanların seçilme oranı, iki modelde. | Dükkan araçları |
| 6 | Ajanlar | Aynı döngü, birkaç adımlı görevlerde. Görevi bitirme oranı ve adım sayısı, iki modelde; adım sınırı olmadan ve olunca. | Dükkan görevleri |
| 7 | Kod asistanları | Dosya okuma, dosya yazma ve test çalıştırma araçlarıyla küçük Python hatalarını düzeltmek. Testlerin geçme oranı ve adım sayısı. | Kod görevleri |
| 8 | Görsel ve ses girdisi | Görsel: çizilmiş fişlerden toplam tutarı ve grafiklerden değeri okuma oranı. Ses: konuşma kayıtlarının yazıya dökülmesinde kelime hata oranı. Görselin token olarak nasıl girdiği de anlatılır. | Görseller ve sesler |
| 9 | Çıktıyı doğrulamak | Modelden cevabı destekleyen cümleyi belgeden aynen alıntılaması istenir; alıntının belgede gerçekten geçip geçmediğini kod denetler. Uydurulmuş alıntı oranı ve alıntı istendiğinde yanlış cevap oranı. 14. ünitenin halüsinasyon konusuna bağlanır. | Yardım merkezi |
| 10 | Gizlilik ve güvenlik | Mesajdaki kişisel bilgiyi göndermeden önce maskelemek. Kodla yazılmış maskeleme ile modele maskeletmenin, kurgusal ad, telefon ve adres bilgilerinden kaçını gizlediği. Neyin nereye gittiği, saklama ve eğitimde kullanma ayarları mekanizma olarak anlatılır; prompt injection 14. üniteye bağlanır. | Kişisel bilgili mesajlar |
| 11 | API ile kendi uygulaman | Ölçüm yok, hesap var. Bu iki ünitenin kayıtlarındaki gerçek token sayılarıyla, aynı işin farklı fiyatlı modellerde ne tutacağı tarayıcıda hesaplanır. Fiyatlar kayıt tarihiyle yazılır. Akış, yeniden deneme ve hız sınırı, bu ünitenin kendi kayıt betiği üzerinden anlatılır. | Kayıtlar |

Önce bunları bil: 1 ve 2. konular 14. ünitenin sohbet şablonuna ve 12. ünitenin tokenizasyon konusuna; 3. konu 12. ünitenin kelime gömmeleri konusuna; 5. konu 14. ünitenin çıktı biçimine; 9. konu 14. ünitenin halüsinasyon konusuna; 10. konu 14. ünitenin prompt injection konusuna bağlanır.

Kitapta nerede: Jurafsky ve Martin, Speech and Language Processing, 3. baskı taslağı, soru cevaplama ve bilgi getirme bölümü; bölüm adı konu yazılırken kontrol edilir. Konuların makaleleri: Lewis ve diğerleri 2020, RAG; Liu ve diğerleri 2024, ortada kaybolan bilgi; Schick ve diğerleri 2023, Toolformer; Yao ve diğerleri 2023, ReAct; Jimenez ve diğerleri 2024, SWE-bench; Radford ve diğerleri 2023, Whisper.

Karşılaştırma sayfası: kelime araması ve gömme araması.

## 2. Görev setleri

Hepsi bu ünite için yazılır, iki dildedir, kurgusaldır; gerçek kişi, kurum ya da ürün adı içermez. Her örneğin doğru cevabı sette yazılıdır ve puanlama kodla yapılır.

- **Sohbetler:** kullanıcının kendisi hakkında bilgi verdiği 10 kısa sohbet: şehir, beslenme tercihi, çocuğunun yaşı gibi. Doğru cevap, bellek notunda bulunması gereken bilgiler ve yeni sohbetteki sorunun bu bilgiye bağlı cevabı.
- **Uzun belge:** yaklaşık 4 bin tokenlık kurgusal bir kurum yönetmeliği ve içine üç ayrı yere yerleştirilebilen 10 bilgi. Belge bu boyutta kalır, çünkü Groq'un ücretsiz katmanında dakikalık token sınırı 8 bindir.
- **Yardım merkezi:** kurgusal bir yazılım ürününün 40 kısa yardım makalesi ve 20 soru; her sorunun cevabının hangi makalede olduğu ve cevabın kendisi yazılıdır. 14. ünitenin dükkan belgesi RAG için fazla kısadır.
- **Dükkan araçları ve görevleri:** 14. ünitedeki kırtasiye dükkanının dört fonksiyonu: stok sorgulama, kargo ücreti hesaplama, sipariş durumu, iade kaydı açma. Fonksiyonlar betikte ve sitede aynı sahte veriyle çalışır. 15 tek araçlık istek, 10 çok adımlı görev; doğru cevap, beklenen çağrılar ve görevin sonundaki durum.
- **Kod görevleri:** her biri bir dosya ve testlerinden oluşan 8 küçük Python hatası: sınır koşulu, yanlış birim, boş liste gibi.
- **Görseller ve sesler:** betikle çizilen 10 fiş ve grafik görseli, değerleri bilinerek. Her dilde 10 kısa konuşma kaydı, metni bilinerek; açık kaynaklı Piper ses sentezleyicisiyle yerelde üretilir. Bu bilgisayarda Windows'un Türkçe sesi yok ve Groq'un ses sentezi Türkçe değil.
- **Kişisel bilgili mesajlar:** kurgusal ad, telefon, e-posta ve adres içeren 10 müşteri mesajı; gizlenmesi gereken her parça işaretlidir. Telefonlar ve adresler gerçek olamayacak biçimde seçilir.

## 3. Gömmeler

Groq gömme modeli sunmuyor. Seçenekler:
1. Ücretli bir gömme API'si: kural gereği yok.
2. 12. ünitenin kendi eğittiği kelime gömmeleri: küçük derlemle eğitildi, cümle aramaya yetmez.
3. Açık ağırlıklı çok dilli bir gömme modelini kayıt sırasında yerelde bir kez çalıştırmak ve vektörleri dosyaya yazmak.
4. Yalnızca kelime tabanlı arama, BM25.

**Seçilen yol:** 3 ve 4 birlikte. Gömme modeli `intfloat/multilingual-e5-small`, MIT lisanslı, yaklaşık 470 MB, kurulu `transformers` ve `torch` ile çalışır; yeni bağımlılık eklenmez, yalnızca ağırlıklar bir kez Hugging Face'ten indirilir. Makalelerin ve 20 sorunun vektörleri, 384 boyutlu ve dört ondalığa yuvarlanmış halde siteye gider; benzerlik tarayıcıda hesaplanır. BM25 tarayıcıda ve Python eşinde hesaplanır. Konu iki aramanın neyi bulup neyi kaçırdığını yan yana gösterir.

**Bedeli:** ziyaretçi kendi sorusunu aratamaz, çünkü sorunun vektörü tarayıcıda üretilemez; yalnızca hazır sorular arasında seçer. BM25'te kendi sorusunu yazabilir.

## 4. Araç çağrıları, ajanlar ve kod

- **Araç çağrısı:** Groq'un OpenAI biçimli `tools` parametresiyle, kendi tanımladığımız fonksiyonlar. Groq'un hazır web arama ve kod çalıştırma araçları kullanılmaz: sonuçları dışarıdan gelir ve kaydı tekrarlanamaz. gpt-oss Groq'ta paralel araç çağrısı yapmıyor; çağrılar sırayla gelir.
- **Döngü kaydı:** bir ajan görevi birkaç istektir ve her istek bir öncekinin cevabına bağlıdır. Kayıt betiği döngüyü kendisi yürütür: modelin çağrısını kaydeder, fonksiyonu çalıştırır, sonucu ekleyip sonraki isteği gönderir. Her istek 14. ünitedeki gibi mesajlarından çıkan anahtarla saklandığı için yarıda kalan bir döngü ertesi gün kayıtlardan aynen kurulur ve kaldığı yerden sürer. Adım sınırı 8'dir; sınıra gelen görev bitmemiş sayılır.
- **Kod asistanı:** modelin yazdığı kod yalnızca kayıt sırasında, bu bilgisayarda bir kez çalışır; sitede hiçbir kod çalışmaz, sonuçlar kayıttan gösterilir. Çalıştırmadan önce kod sözdizimi ağacından denetlenir: import, dosya ve ağ erişimi, çift alt çizgili adlar ve `exec`, `eval`, `open` gibi yerleşikler varsa test çalıştırılmaz ve görev başarısız sayılır. Geçen kod geçici bir klasörde, `python -I` ile, ayrı bir süreçte ve 10 saniyelik süre sınırıyla çalışır.

**Bedeli:** kod asistanı konusu gerçek bir kod asistanının yaptığından küçük işler ölçer; metin bunu söyler ve SWE-bench gibi gerçek ölçümlere yönlendirir. Sözdizimi denetimi tam bir korumalı alan değildir; görevler küçük ve kod yalnızca bir kez, yazarın bilgisayarında çalıştığı için yeterli sayılır.

## 5. Görsel ve ses modeli

gpt-oss metin modelidir, görsel almaz.

- **Görsel:** Groq'ta görsel alan tek ücretsiz model `qwen/qwen3.8-27b`, önizleme aşamasında. Önizleme modelleri kısa sürede kaldırılabilir; kayıtlar bir kez alındığı için model sonra kaldırılsa da site etkilenmez. Her görsel 2048 giriş tokenı sayılır, istek başına en çok 3 görsel.
- **Ses:** `whisper-large-v3`, üretim aşamasında. Kelime hata oranı kodla hesaplanır.

Sitenin metinlerinde bunlar Alibaba'nın açık ağırlıklı Qwen modeli ve OpenAI'nin açık ağırlıklı Whisper modeli diye geçer, sürüm numarası yazılmaz.

**Bedeli:** bu konu öteki konulardan farklı modellerle ölçülür; sahne ve kayıt notu bunu söyler.

## 6. Sahne

Yeni sahne türü yazılmaz; 14. ünitenin mesaj sahnesi genişletilir:
- Yeni blok türleri: araç tanımı, araç çağrısı, araç sonucu, bellek notu, bulunan parça, görsel, ses. Araç çağrısı ve sonucu, kod gibi eş aralıklı yazıyla ve kendi çerçevesiyle çizilir.
- Ajan ve kod görevlerinde bloklar adım adım eklenir; oynatıcının adımları döngünün turlarıdır. Uzun döngülerde eski turlar tek satıra katlanır.
- 1 ve 2. konularda sohbet turlarının token sayısı, oran çubuklarıyla aynı çizimle büyüyen çubuk olur; pencere sınırı bir çizgidir.
- 3. konuda makalelerin benzerlik puanları çubuk olarak sıralanır.
- Görsel bloğu küçük resmi gösterir; ses bloğu dalga biçimini çizer, sesin kendisi sahnenin altındaki oynatıcıdan dinlenir.

Yeni bloklar çakışma testine girer; her konunun her adımı iki dilde, kayıtlı ve kayıtsız halde denetlenir.

## 7. Kod paneli, defterler ve testler

- **Sıfırdan paneli** saf Python'dur: araç döngüsü, BM25, kosinüs benzerliği, maskeleme, kelime hata oranı.
- **Kütüphane paneli** 14. ünitedeki gibi OpenAI Python SDK'sıdır, adresi Groq'a çevrilir. 11. konuda Anthropic Python SDK'sı gösterilir: aynı isteğin Claude API'siyle yazılışı.
- **Defterler:** kayıtlı cevaplar ilk hücrede durur; modele istek atan hücreler `ag` etiketini taşır ve CI'da atlanır. Kod asistanı defteri modelin kodunu çalıştırmaz, kayıttaki test sonucunu okur.
- **Testler:** 14. ünitedeki testlere ek olarak:
  - BM25, kosinüs benzerliği, kelime hata oranı, maskeleme denetimi, araç argümanı karşılaştırması ve alıntı denetiminin TypeScript ve Python eşleri bütün kayıtlarda aynı sonucu verir.
  - Dükkan fonksiyonları sitede ve betikte aynı sonucu verir.
  - Her ajan döngüsü kayıtlardan baştan kurulabilir ve kaydedilen son durumla aynı yere varır.
  - Sözdizimi denetimi, yasaklı her yapı için ayrı bir örnekle reddeder; denetim bilerek gevşetildiğinde testin düştüğü doğrulanır.

## 8. İstek bütçesi ve takvim

Dil başına değil toplam, iki dil dahil:

| Konu | Büyük model | Küçük model | Görsel | Ses |
|---|---|---|---|---|
| 1 Sohbet asistanı | 0 | | | |
| 2 Bağlam penceresi | 10 bilgi × 3 yer × 2 = 60 | | | |
| 3 RAG | 20 soru × 2 arama × 2 = 80 | | | |
| 4 Bellek | 10 sohbet × 3 × 2 = 60 | | | |
| 5 Araç kullanımı | yaklaşık 60 | yaklaşık 60 | | |
| 6 Ajanlar | yaklaşık 80 | yaklaşık 80 | | |
| 7 Kod asistanları | yaklaşık 64 | | | |
| 8 Görsel ve ses | | | 20 | 20 |
| 9 Çıktıyı doğrulamak | 20 × 2 × 2 = 80 | | | |
| 10 Gizlilik | 10 × 2 = 20 | | | |
| 11 API | 0 | | | |
| Toplam | yaklaşık 504 | yaklaşık 140 | 20 | 20 |

Araç ve ajan sayıları, döngülerin kaç tur süreceğine bağlı olduğu için tahmindir. Günlük sınır her modelde 100 istek ve 200 bin tokendır; ajan döngüleri geçmişi her turda yeniden gönderdiği için token sınırı istek sınırından önce dolabilir. 14. ünitenin kayıtları 26-27 Aralık civarında biter; 15. ünitenin kayıtları ondan sonra aynı zamanlanmış görevle başlar ve yaklaşık bir haftada, Ocak'ın ilk haftasında biter. Küçük modelin ve görsel ile ses modellerinin sınırları ayrı olduğu için onların kayıtları daha erken başlayabilir. Konular 14. ünitedeki gibi kayıtlar beklenirken yazılır.

## 9. Dosyalar ve adlar

- Ünite: `no: 15`, `slug: 'yapay-zeka-araclari'`, `slugEn: 'ai-tools'`, Yapay zeka araçlarıyla çalışmak, Working with AI tools. Klasör `icerik/15-yapay-zeka-araclari/`.
- Konular:

| Türkçe slug | Ad | İngilizce slug | İngilizce ad |
|---|---|---|---|
| sohbet-asistani | Sohbet asistanı neyden oluşur | chat-assistant | What a chat assistant is made of |
| baglam-penceresi | Bağlam penceresi | context-window | The context window |
| belgeyle-calismak | Belgeyle çalışmak ve RAG | rag | Working with documents and RAG |
| bellek | Projeler, talimatlar ve bellek | memory | Projects, instructions and memory |
| arac-kullanimi | Araç kullanımı | tool-use | Tool use |
| ajanlar | Ajanlar | agents | Agents |
| kod-asistanlari | Kod asistanları | coding-assistants | Coding assistants |
| gorsel-ve-ses | Görsel ve ses girdisi | images-and-audio | Image and audio input |
| ciktiyi-dogrulamak | Çıktıyı doğrulamak | verifying-output | Verifying output |
| gizlilik | Gizlilik ve güvenlik | privacy | Privacy and security |
| api | API ile kendi uygulaman | api | Building on the API |

- `scripts/prompt_plan.py` ve `prompt_kaydet.py` ünite adı alır: `--unite prompt` ya da `--unite araclar`. Görev dosyası `scripts/araclar_gorevleri.json`, kayıtlar `kayitlar/araclar/<model>.jsonl`.
- `scripts/araclar_dukkan.py` ve `src/lib/dukkan.ts`: dükkan fonksiyonları ve sahte verisi.
- `scripts/araclar_gomme.py`: gömmeleri üretir, `scripts/araclar_gomme.json`'a yazar.
- `scripts/araclar_medya.py`: görselleri ve sesleri üretir; `public/araclar/` altına gider, toplamı birkaç megabayttan büyük olmaz.
- `src/lib/araclar.ts` ve `scripts/araclar_puanla.py`: bu ünitenin puanlaması ve Python eşi; ortak parçalar `prompt.ts`'den gelir.
- `src/lib/araclar-<konu>.json`: her konu yalnızca kendi dosyasını yükler.

## 10. Ürün ekranları

Ziyaretçi Claude ya da ChatGPT'de bir özelliğin nerede olduğunu da görmek ister. Ama ürünlerin arayüzü sık değişir ve ekranları takip edip güncellemek bu proje için kabul edilmeyen bir iştir.

**Seçenekler:**
1. Gerçek ekran görüntüleri: ilk günden doğrudur, birkaç ay içinde eskir. Eskiyen görüntü yanlış yönlendirir ve fark edilmeden kalır. Ürünlerin logo ve tasarımını da siteye taşır.
2. Ekran görüntüsü yok, yalnızca metin: menü yolu yazmak da görüntü kadar hızlı eskir.
3. Ürünlerin ortak öğelerini sitenin kendi çizim diliyle gösteren genel bir sohbet arayüzü, ürünün kendisini canlı açan düğmeler ve ürünün kendi yardım sayfasına bağlantı.

**Seçilen yol:** 3.
- **Genel arayüz çizimi:** mesaj kutusu, dosya ekleme, model seçici, yeni sohbet, proje ve ayarlar gibi, bütün sohbet ürünlerinde bulunan ve yıllardır yerinden oynamayan öğeler. Çizim hiçbir ürünün görünüşünü taklit etmez; ilgili öğe konunun adımında vurgulanır. Menü yolu, düğme adı ve ürüne özgü sürüm bilgisi yazılmaz.
- **Canlı ekran:** her konudaki kendin dene düğmeleri ürünün kendisini açar; ziyaretçi o günkü ekranı kendi hesabında görür. Ekranın güncel olmasını ürün sağlar.
- **Adım adım tarif:** konunun sonunda Claude ve ChatGPT'nin o özellikle ilgili resmi yardım sayfasına birer bağlantı. Tarifleri ürünü yapan şirket güncel tutar. Bağlantılar özel bir sayfaya değil, yardım merkezinin konu sayfasına verilir.

**Bedeli:** ziyaretçi sitede ürünün birebir ekranını görmez. Bir yardım sayfasının adresi değişirse bağlantı kırılır; bağlantılar yayından önce ve sürüm çıkarken kontrol edilir, bunun dışında takip yapılmaz.

## Uygulamada

Yazım sırasında kararlaştırılanlar, 2026-12-16:

- **Betikler:** `prompt_plan.py` ve `prompt_kaydet.py`'ye ünite seçeneği eklenmedi; bu ünitenin kendi betikleri var: `araclar_plan.py`, `araclar_kaydet.py`, `araclar_puanla.py`, `araclar_ozetle.py`, `araclar_defter.py`. 14. ünitenin betiklerinde yalnızca bir değişiklik var: `prompt_kaydet.py` cevap okunurken kopan bağlantıyı da yeniden dener. Görev setleri tek dosya yerine `scripts/araclar_setleri/` altında set başına bir dosyadır.
- **Dükkan:** `src/lib/dukkan.ts` yazılmadı. Site dükkan fonksiyonlarını çalıştırmaz, döngünün her adımını ve fonksiyonun sonucunu kayıttan gösterir; bu yüzden sitede ve betikte aynı sonucu verme testi yerine, döngünün kayıtlardan baştan kurulup aynı son duruma vardığı test edilir.
- **Görsel seti:** her dilde 5 fiş ve 5 grafik. Fişte ölçü toplam tutarın doğru okunması, grafikte en yüksek çubuğun adının bulunmasıdır.
- **Kodla maskeleme:** telefon eşiği Türkçede 10, İngilizcede 7 rakamdır, çünkü İngilizce örneklerdeki telefonlar 7 rakamlı yerel numaralardır. Bu eşik 9 rakamlı sipariş numaralarını da telefon sanar; konu bunu düzenli ifadenin sınırı olarak gösterir, eşik buna göre düzeltilmez.
- **Konu kurucusu:** ayrı bir kurucu yazılmadı; 14. ünitenin `promptUret`'i isteğe bağlı kancalarla genişletildi: ölçü, bloklar, prompt ve görev adımlarına ek, model adı, prompttan önceki adımlar, oran öğeleri ve kendin dene metni. 14. ünitenin konuları bu kancaları kullanmaz ve testleri değişmeden geçer. 1. ve 11. konular model çağırmadığı için kendi sahnelerini kurar.
- **Sahne:** sohbet penceresi çizimi yalnızca 1. konuda var; öteki konular mesaj bloklarıyla anlatılır. 2. konuda token çubukları yerine belgenin 25 parçalık bir şeridi ve bilginin şeritteki yeri çizilir: konunun sorusu bilginin nerede durduğudur. Şeride yer kalsın diye bu konuda promptun ilk talimatı blok olarak çizilmez, şeridin başlığıyla anlatılır. 8. konunun görev adımı da görseli ya da ses kaydını gösterir. Araç döngülerinde her çağrı argüman ve sonucuyla tek bir blok olur. Oran çubuklarının değer yazısına ayrılan yer, dolar gibi uzun yazılarda yazının boyuna göre büyür.
- **Ürün ekranları:** bölüm 10'daki yardım bağlantıları konu metninin `yardim` alanındadır, kaynak sekmesinde Üründe nasıl yapılır başlığıyla görünür. Adresler yazılırken açılıp konusuyla eşleştiği denetlendi.
- **Defterler:** kod asistanı defterinin kayıtlı kısmı modelin kodunu çalıştırmaz. ag etiketli hücre ise döngüyü ziyaretçinin kendi Colab oturumunda yeniden kurar ve testleri orada ayrı bir süreçte çalıştırır; Colab zaten ayrı bir makinedir. Uzun belge ve makaleler her istekte tekrarlandığı için bu konuların defterleri mesajları küçük bir veriden kurar; üretici betik kurulan mesajların kayıttakilerle aynı olduğunu denetler.
- **Fiyatlar:** 11. konunun fiyatları 2026-12-16'da alındı: Groq'un modeller sayfası ve Anthropic'in fiyat tablosu. Groq gpt-oss fiyatlarını Aralık başında artırmış; büyük gpt-oss artık Claude Haiku'dan pahalı. Metin sayıları elle yazmaz, sahnedeki tablodan alır.
- **Sığdırma:** 14. ünitedeki telefon düzeni bu üniteye de geçti: kayıt notu, cevap ve kendin dene bağlantıları telefonda kapalı bir kutuda durur. 8. konunun ses çaları adımın asıl içeriği olduğu için kutunun dışında kalır. Görev başlıkları tek satıra, ilk adım metinleri ve sorular soru paneline sığacak kadar kısaltıldı; ses kayıtlarının lisansı ilk adımdan çıktı, Kaynak sekmesinde duruyor. 15 ünite kutucuğu telefonda sığsın diye ana sayfa girişinde telefonda yalnızca ilk cümle kalır.

## PR

Tek branch, `feat/ai-tools`. Kayıt betiği ve mesaj sahnesi 14. ünitenin branch'inde değiştiği için iş o branch'ten ayrılarak başlar; PR, 14. ünitenin PR'ı merge edilip branch `main`'in üstüne taşındıktan sonra açılır. İki PR aynı anda açık durmaz. Commit'ler tek konuludur: karar kaydı, görev setleri ve betikler, dükkan fonksiyonları, gömmeler ve medya, puanlama ve eşleri, sahne blokları, ünite kaydı, konular iki üç konuluk gruplar halinde, kayıtlar. Bağımsız tarama PR hazır olunca bir kez yapılır. Sonra README, SEO ve `v1.1.0`.

Kaynaklar: Groq belgeleri, models, rate limits, tool use, vision ve speech to text sayfaları, 2026-12-16'da okundu; Hugging Face'te multilingual-e5-small model kartı; yukarıdaki makaleler.
