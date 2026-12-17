// Ana sayfadaki haritayı tek ekrana sığdırır. Kapak.astro bu dosyayı metin olarak alır ve alt bilginin hemen ardına
// satır içi betik olarak yazar; özeti de sayfanın CSP'sine eklenir. Düzen 16 piksellik varsayılan yazı boyutuna göre
// ölçüldü. Tarayıcıda yazı boyutu büyütülmüşse, ör. Chrome'da Büyük ya da Windows'ta metin boyutu, konular tek ekrana
// sığmayabilir. O zaman harita yazısı yüzde 2'lik adımlarla en fazla yüzde 20 küçültülür. Yine sığmazsa sayfa kayar;
// çerçeve yazıyla birlikte büyür. Betik sayfa ilk kez çizilmeden çalışır, açılışta bir anlık taşma ve kaydırma
// çubuğu görünmez. Yazı tipi inip satırlar yeniden kırılınca ya da pencere boyu değişince yeniden ölçülür.
(() => {
  const dizin = document.querySelector('.pafta-dizin');
  const kutular = document.querySelector('.pafta-kutular');
  if (!dizin || !kutular) return;
  const tasiyor = () => document.documentElement.scrollHeight > window.innerHeight;

  function sigdir() {
    dizin.style.removeProperty('--olcek');
    // Kutucuk düzeninde konular alttan açılan panelde, ölçek gerekmez.
    if (getComputedStyle(kutular).display !== 'none') return;
    for (let adim = 1; adim <= 10 && tasiyor(); adim++) dizin.style.setProperty('--olcek', (1 - adim * 0.02).toFixed(2));
  }

  sigdir();
  // Yazı tipi inince satırlar yeniden kırılır; harita da, üstündeki giriş yazısı da uzayabilir. Chrome yeni yazı
  // tipini karenin düzen adımında devreye alır; kare başında, requestAnimationFrame içinde ölçmek geç kalır.
  // ResizeObserver çağrısı ise düzenden sonra, çizimden önce gelir. Gözlenen şey harita değil, görünmez bir
  // örnek yazıdır: üst ve alt bilgi dahil sayfadaki bütün metnin iki yazı tipinde, sabit boyda ve tek satırda
  // yazılmış hali. Boyu yalnızca yazı tipi değişince değişir, küçültmeden etkilenmez. Harita gözlenseydi küçültmenin
  // değiştirdiği boy da yeni bir değişiklik sayılır ve pencerede ResizeObserver loop hatası çıkardı.
  const kutu = document.createElement('div');
  kutu.setAttribute('aria-hidden', 'true');
  kutu.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden';
  const metin = document.body.innerText;
  const gozcu = new ResizeObserver(sigdir);
  for (const aile of ['--font-ui', '--font-mono']) {
    const ornek = document.createElement('span');
    ornek.style.cssText = `display:block;width:max-content;font:400 16px/1 var(${aile});white-space:nowrap`;
    ornek.textContent = metin;
    kutu.append(ornek);
    gozcu.observe(ornek);
  }
  document.body.append(kutu);
  void document.fonts.ready.then(sigdir);
  let bekleyen = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(bekleyen);
    bekleyen = requestAnimationFrame(sigdir);
  });
})();
