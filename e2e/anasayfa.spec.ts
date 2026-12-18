import { expect, test, type Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { TOPLAM_KONU, UNITELER } from '../src/lib/yol.ts';

// Yazılmış konu sayısı: icerik altındaki konu klasörleri.
const kok = new URL('../icerik/', import.meta.url);
const yazilmis = readdirSync(kok, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .reduce((t, u) => t + readdirSync(new URL(`${u.name}/`, kok), { withFileTypes: true }).filter((d) => d.isDirectory()).length, 0);

function hatalariTopla(page: Page): string[] {
  const hatalar: string[] = [];
  page.on('pageerror', (e) => hatalar.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') hatalar.push(m.text());
  });
  return hatalar;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`));
  });
});

// Ölçmeden önce yazı tipleri yüklenmiş olmalı; yedek yazı tipiyle ölçülen yükseklik farklı çıkar.
const tasma = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    return { y: document.documentElement.scrollHeight - window.innerHeight, x: document.documentElement.scrollWidth - window.innerWidth };
  });

async function ekrandaMi(page: Page, secici: string): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  return page.locator(secici).evaluateAll((els) =>
    els
      .map((e, i) => ({ i, b: e.getBoundingClientRect(), t: e.textContent?.trim() ?? '' }))
      .filter(({ b }) => b.width === 0 || b.top < 0 || b.left < 0 || b.bottom > window.innerHeight + 1 || b.right > window.innerWidth + 1)
      .map(({ t }) => t),
  );
}

for (const adres of ['/', '/en']) {
  test(`${adres} ana sayfa kaymıyor, bütün üniteler görünüyor`, async ({ page }, info) => {
    const hatalar = hatalariTopla(page);
    await page.goto(adres);
    const t = await tasma(page);
    // Bu görüntü README için alınır, bir denetim değildir. Paralel çalışmada Chromium ara sıra görüntüyü
    // alamıyor; o zaman test düşmez, denetimler aşağıda sürer.
    await page.screenshot({ path: `ekran/${info.project.name}-anasayfa${adres === '/' ? '' : '-en'}.png` }).catch(() => undefined);
    expect(t.y).toBeLessThanOrEqual(0);
    expect(t.x).toBeLessThanOrEqual(0);

    if (info.project.name === 'masaustu') {
      // Geniş ekranda yol haritasındaki bütün konular ekranda; dizin yana yeni sütun açmaz. Sayılar yol haritasından
      // gelir, yeni ünite eklenince test elle güncellenmez.
      await expect(page.locator('.konu-akisi li')).toHaveCount(TOPLAM_KONU);
      expect(await ekrandaMi(page, '.konu-akisi li'), 'ekran dışında kalan konular').toEqual([]);
      const dizin = await page.locator('.pafta-dizin').evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(dizin).toBeLessThanOrEqual(1);
      // Hiçbir kart ya da kartın içindeki yazı sütunundan taşmaz; taşma yalnızca son sütunda değil her sütunda yakalanır.
      const tasanKartlar = await page.locator('.pafta-unite').evaluateAll((els) =>
        els.filter((u) => u.getBoundingClientRect().width > u.parentElement!.getBoundingClientRect().width + 0.5 || u.scrollWidth > u.clientWidth + 1).map((u) => u.id),
      );
      expect(tasanKartlar, 'sütunundan taşan kartlar').toEqual([]);
      await expect(page.locator('.konu-akisi .hazir a')).toHaveCount(yazilmis);
    } else {
      // Telefonda bütün ünite kutucukları ekranda; birine dokununca konuları alttan açılan panelde.
      await expect(page.locator('.pafta-kutular li')).toHaveCount(UNITELER.length);
      expect(await ekrandaMi(page, '.pafta-kutular li'), 'ekran dışında kalan kutucuklar').toEqual([]);
      await page.locator('.pafta-kutular a').nth(1).click();
      const panel = page.locator('#u-2');
      await expect(panel).toBeVisible();
      await expect(panel.locator('.konu-akisi li')).toHaveCount(10);
      expect(await ekrandaMi(page, '#u-2 .pafta-kapat')).toEqual([]);
      expect((await tasma(page)).y).toBeLessThanOrEqual(0);
      await panel.locator('.pafta-kapat').click();
      await expect(panel).toBeHidden();
    }
    expect(hatalar).toEqual([]);
  });
}

// Yaygın dizüstü ekranları, ör. yüzde 125 ölçekli 1920 × 1080 ekranda tarayıcının bıraktığı alan.
// Bu boyutlarda bütün konular kaydırmadan görünür; daha alçak ya da dar ekranda kutucuklar açılır.
const TAM_INDEKS = [[1240, 720], [1280, 720], [1280, 800], [1366, 720], [1536, 600],[1536, 630], [1536, 680], [1536, 730], [1440, 625], [1366, 650], [1366, 768], [1920, 600], [1920, 1080]];
const KUTUCUK = [[1280, 650], [1366, 640], [1440, 620], [1024, 768], [360, 640]];

async function kutucuklarBinmiyor(page: Page): Promise<string[]> {
  return page.locator('.pafta-kutular a').evaluateAll((els) =>
    els
      .filter((a) => {
        // Kutunun değil yazının kendi sınırları: hücreden taşan sözcük de ölçülür.
        const aralik = document.createRange();
        aralik.selectNodeContents(a.querySelector('.pafta-adi')!);
        const ad = aralik.getBoundingClientRect();
        const kutu = a.getBoundingClientRect();
        const digerleri = [...a.querySelectorAll('.pafta-no, .pafta-sayi')].map((e) => e.getBoundingClientRect());
        const ust = digerleri.some((d) => d.left < ad.right && ad.left < d.right && d.top < ad.bottom && ad.top < d.bottom);
        return ust || ad.right > kutu.right || ad.bottom > kutu.bottom;
      })
      .map((a) => a.textContent?.trim() ?? ''),
  );
}

// Harita çerçevesinin dışına çıkan konular. Sayfa kaymasa da konu çerçevenin altına taşıp çizgilerin üstüne
// binebilir; bu yüzden ekranla değil çerçeveyle karşılaştırılır.
async function cerceveDisi(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  return page.locator('.pafta-dizin').evaluate((d) => {
    const c = d.getBoundingClientRect();
    return [...d.querySelectorAll('.konu-akisi li')]
      .filter((li) => {
        const k = li.getBoundingClientRect();
        return k.top < c.top || k.bottom > c.bottom - 3;
      })
      .map((li) => li.textContent?.trim() ?? '');
  });
}

for (const adres of ['/', '/en']) {
  test(`${adres} yaygın ekran boyutlarında ana sayfa sığıyor`, async ({ page }, info) => {
    test.skip(info.project.name !== 'masaustu', 'boyutlar elle veriliyor');
    for (const [width, height] of TAM_INDEKS) {
      await page.setViewportSize({ width, height });
      await page.goto(adres);
      const t = await tasma(page);
      expect(t, `${width}x${height} kayma`).toEqual({ x: 0, y: 0 });
      expect(await ekrandaMi(page, '.konu-akisi li'), `${width}x${height} ekran dışında kalan konular`).toEqual([]);
      expect(await cerceveDisi(page), `${width}x${height} çerçeveden taşan konular`).toEqual([]);
    }
    for (const [width, height] of KUTUCUK) {
      await page.setViewportSize({ width, height });
      await page.goto(adres);
      await expect(page.locator('.pafta-kutular'), `${width}x${height} kutucuk`).toBeVisible();
      expect(await ekrandaMi(page, '.pafta-kutular li'), `${width}x${height} ekran dışında kalan kutucuklar`).toEqual([]);
      expect(await kutucuklarBinmiyor(page), `${width}x${height} üst üste binen kutucuk yazıları`).toEqual([]);
      expect((await tasma(page)).y, `${width}x${height} kayma`).toBeLessThanOrEqual(0);
    }
  });
}

// Tarayıcıda yazı boyutu büyütülmüş olabilir, ör. Chrome'da Büyük. 1920 piksel genişlikte ekranda 20 piksele
// kadar harita yazısı küçülüp tek ekrana sığar; daha dar ekranda ya da daha büyük yazıda sayfa kayabilir ama
// konular yine çerçevenin içinde kalır.
for (const [kok, kaymaz] of [[20, true], [24, false]] as const) {
  test(`kök yazı ${kok} piksel olunca konular çerçevede kalır`, async ({ page }, info) => {
    test.skip(info.project.name !== 'masaustu', 'boyutlar elle veriliyor');
    await page.addInitScript((px) => {
      new MutationObserver((_, o) => {
        if (!document.documentElement) return;
        document.documentElement.style.fontSize = `${px}px`;
        o.disconnect();
      }).observe(document, { childList: true });
    }, kok);
    for (const adres of ['/', '/en']) {
      for (const [width, height] of [[1240, 720], [1536, 730], [1920, 870], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        await page.goto(adres);
        await expect(page.locator('.pafta-dizin')).toBeVisible();
        expect(await cerceveDisi(page), `${adres} ${width}x${height} çerçeveden taşan konular`).toEqual([]);
        if (kaymaz && width >= 1920) expect((await tasma(page)).y, `${adres} ${width}x${height} kayma`).toBeLessThanOrEqual(0);
      }
    }
  });
}

// Yazı boyutu büyütülmüş tarayıcıda harita açılırken de bir an bile taşmaz. Küçültme eskiden yazı tipi inince
// yapılıyordu; o ana kadar sayfa taşıyor, kaydırma çubuğu görünüp kayboluyordu. Yazı tipi burada bilerek geç iner.
// Sayfa her karenin çiziminden hemen sonra ölçülür: rAF içinde gönderilen mesaj o karenin çiziminden sonra işlenir.
// Yazı tipi çizimle ölçüm arasında inerse ölçüm henüz çizilmemiş düzeni görür; o kare sayılmaz, sonraki karede
// betik düzeni çizimden önce düzeltir. Test hem yazı tipi inerken hem indikten sonra ölçüm görmeden geçmez.
// Yazı tipi inene kadar işletim sisteminin yedek yazı tipi kullanılır; Linux'takiler Windows'takilerden geniştir ve
// harita en küçük ölçekte bile sığmayabilir. Betiğin sözü şudur: küçültme payı kalmışken taşan bir kare çizilmez.
// Yazı tipi indikten sonra sayfa bu boyutlarda hiç taşmaz.
// Önizleme sunucusu önce ısıtılır, ilk açılışın yavaşlığı ilk çizimi yazı tipinin inişine kaydırmasın.
// Boyutlar, üstteki testte o yazı boyutunda tek ekrana sığması beklenen en küçük ekranlardır.
for (const [kok, width, height] of [[18, 1536, 695], [20, 1920, 870]] as const) {
  test(`kök yazı ${kok} piksel olunca ana sayfa açılırken taşmaz`, async ({ page }, info) => {
    test.skip(info.project.name !== 'masaustu', 'boyutlar elle veriliyor');
    await page.setViewportSize({ width, height });
    for (const adres of ['/', '/en']) expect((await page.request.get(adres)).ok()).toBe(true);
    // Yönlendirme açıkken tarayıcı önbelleği kapalıdır; yazı tipi her açılışta gecikmeyle iner.
    await page.route(/\.woff2$/, async (r) => {
      await new Promise((bitti) => setTimeout(bitti, 1000));
      await r.continue();
    });
    await page.addInitScript((px) => {
      new MutationObserver((_, o) => {
        if (!document.documentElement) return;
        document.documentElement.style.fontSize = `${px}px`;
        o.disconnect();
      }).observe(document, { childList: true });
      const olcumler: { tasma: number; olcek: number; iniyor: boolean }[] = [];
      // ResizeObserver loop uyarısı konsola düşmez, yalnızca penceredeki hata olayı olarak görünür.
      const hatalar: string[] = [];
      Object.assign(window, { olcumler, hatalar });
      addEventListener('error', (o) => hatalar.push(o.message));
      const inen = () => [...document.fonts].filter((f) => f.status === 'loaded').length;
      let kareBasi = 0;
      const kanal = new MessageChannel();
      kanal.port1.onmessage = () => {
        const dizin = document.querySelector<HTMLElement>('.pafta-dizin');
        if (!dizin || inen() !== kareBasi) return;
        olcumler.push({
          tasma: document.documentElement.scrollHeight - innerHeight,
          olcek: Number(dizin.style.getPropertyValue('--olcek') || 1),
          iniyor: document.fonts.status === 'loading',
        });
      };
      const bas = performance.now();
      const dongu = () => {
        kareBasi = inen();
        kanal.port2.postMessage(0);
        if (performance.now() - bas < 3000) requestAnimationFrame(dongu);
      };
      requestAnimationFrame(dongu);
    }, kok);
    type Sayfa = { olcumler: { tasma: number; olcek: number; iniyor: boolean }[]; hatalar: string[] };
    for (const adres of ['/', '/en']) {
      await page.goto(adres);
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      await page.waitForTimeout(300);
      const { olcumler, hatalar } = await page.evaluate(() => {
        const { olcumler, hatalar } = window as unknown as Sayfa;
        return { olcumler, hatalar };
      });
      expect(olcumler.filter((o) => o.iniyor).length, `${adres} yazı tipi inerken ölçülen kare`).toBeGreaterThan(0);
      expect(olcumler.filter((o) => !o.iniyor).length, `${adres} yazı tipi indikten sonra ölçülen kare`).toBeGreaterThan(0);
      const payVarkenTasan = olcumler.filter((o) => o.tasma > 0 && o.olcek > 0.801);
      expect(payVarkenTasan, `${adres} küçültme payı varken taşan kareler`).toEqual([]);
      expect(olcumler.at(-1)?.tasma, `${adres} yazı tipi indikten sonra taşma`).toBeLessThanOrEqual(0);
      expect(hatalar, `${adres} penceredeki hatalar`).toEqual([]);
    }
  });
}

test('telefonda kutucuk yazıları üst üste binmez', async ({ page }, info) => {
  test.skip(info.project.name !== 'telefon', 'yalnızca telefon');
  await page.goto('/');
  expect(await kutucuklarBinmiyor(page)).toEqual([]);
});

// Ünite paneli açıkken kaydırma arkadaki sayfaya geçmez. Yatay telefonda sayfa ekrandan uzundur; panelin sonuna
// gelen kaydırma eskiden sayfayı da kaydırıyordu. Dikey telefonda iOS sayfayı esnetir; bunu kapatan kural da denetlenir.
test('telefonda ünite paneli açıkken arkadaki sayfa kaymaz', async ({ page }, info) => {
  test.skip(info.project.name !== 'telefon', 'yalnızca telefon');
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'sayfa ekrandan uzun').toBe(true);
  await page.locator('.pafta-kutular a[href="#u-1"]').click();
  const panel = page.locator('#u-1');
  await expect(panel).toBeVisible();
  const kutu = (await panel.boundingBox())!;
  await page.mouse.move(kutu.x + kutu.width / 2, kutu.y + kutu.height / 2);
  // Panel sonuna gelene kadar kaydırılır; sabit bekleme yerine panelin gerçekten kaydığı beklenir.
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 300);
      return panel.evaluate((e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 1);
    }, { message: 'panel sonuna kadar kaydı' })
    .toBe(true);
  // Sondan sonra gelen kaydırma eskiden sayfaya geçiyordu. Sayfa geç kayabilir; yarım saniye boyunca en büyük
  // kayma ölçülür.
  await page.mouse.wheel(0, 300);
  await page.mouse.wheel(0, 300);
  const enBuyukKayma = await page.evaluate(
    () =>
      new Promise<number>((bitti) => {
        const bas = performance.now();
        let enBuyuk = scrollY;
        const olc = () => {
          enBuyuk = Math.max(enBuyuk, scrollY);
          if (performance.now() - bas < 500) requestAnimationFrame(olc);
          else bitti(enBuyuk);
        };
        requestAnimationFrame(olc);
      }),
  );
  expect(enBuyukKayma, 'arkadaki sayfa').toBe(0);
  expect(
    await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return [s.overflowY, s.overscrollBehaviorY];
    }),
  ).toEqual(['hidden', 'none']);
});

test('hazır bir konuya tıklanınca konu sayfası açılır', async ({ page }, info) => {
  await page.goto('/');
  if (info.project.name === 'telefon') await page.locator('.pafta-kutular a').first().click();
  await page.locator('#u-1 .hazir a').first().click();
  await expect(page).toHaveURL(/\/matematik\/vektor\/?$/);
});

// Her sayfanın altında © yıl ve kişisel siteye yeni sekmede giden ad; ekranın içinde kalır.
for (const adres of ['/', '/matematik/vektor/']) {
  test(`${adres} alt bilgide yıl ve kişisel site bağlantısı var`, async ({ page }) => {
    await page.goto(adres);
    const alt = page.locator('footer.alt-bilgi');
    await expect(alt).toHaveText(`© ${new Date().getFullYear()} Miraç Deprem`);
    const ad = alt.getByRole('link', { name: 'Miraç Deprem' });
    await expect(ad).toHaveAttribute('href', 'https://www.miracdeprem.com');
    await expect(ad).toHaveAttribute('target', '_blank');
    expect(await ekrandaMi(page, 'footer.alt-bilgi')).toEqual([]);
  });
}
