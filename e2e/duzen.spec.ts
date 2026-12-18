import { expect, test, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { konuAdresi } from '../src/lib/yol.ts';
import { ac } from './sayfa.ts';

// Yazılmış konuların Türkçe adresleri, konu.ts dosyalarındaki ünite ve slug alanlarından. Ortak bir yardımcıyla
// kurulan konularda ünite alanı dosyada yazmaz; ünite adı klasör adındaki sıra numarasından sonraki kısımdır.
const kok = new URL('../icerik/', import.meta.url);
const konular = readdirSync(kok, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((u) =>
    readdirSync(new URL(`${u.name}/`, kok), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((k) => {
        const dosya = `${u.name}/${k.name}/konu.ts`;
        const kaynak = readFileSync(new URL(dosya, kok), 'utf8');
        const unite = /unite:\s*'([^']+)'/.exec(kaynak)?.[1] ?? u.name.replace(/^\d+-/, '');
        const slug = /slug:\s*'([^']+)'/.exec(kaynak)?.[1];
        if (!unite || !slug) throw new Error(`icerik/${dosya} içinde unite ya da slug alanı okunamadı`);
        return `/${unite}/${slug}/`;
      }),
  );
// Aynı konuların İngilizce adresleri. İngilizce metin daha uzun olabildiği için düzen iki dilde de denenir.
const ingilizce = konular.map((a) => {
  const en = konuAdresi(a.slice(1, -1), 'en');
  if (!en) throw new Error(`${a} yol haritasında yok`);
  return `${en}/`;
});

// Tarayıcı hataları, konsol hataları ve CSP ihlalleri sayfa açılmadan dinlenmeye başlanır.
function hatalariTopla(page: Page): string[] {
  const hatalar: string[] = [];
  page.on('pageerror', (e) => hatalar.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') hatalar.push(m.text());
  });
  return hatalar;
}

// İlk giriş tanıtımı ekranı kapatır; düzen testleri sayfayı tanıtımı görmüş biri gibi açar. Tanıtımın kendisi
// aşağıda ayrı bir testte denenir.
test.beforeEach(async ({ page }, info) => {
  await page.addInitScript((tanitimGoruldu) => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`));
    if (tanitimGoruldu) localStorage.setItem('neuron101.tanitim', '1');
  }, !info.title.startsWith('tanıtım'));
});

const kaymaz = (page: Page) =>
  page.evaluate(() => ({
    y: document.documentElement.scrollHeight - window.innerHeight,
    x: document.documentElement.scrollWidth - window.innerWidth,
  }));

// Adım kartının düğmeleri sekme panelinin üstünde kalır: panel sonra çizildiği için altına giren düğmeyi örter.
const dugmelerPanelUstunde = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector('.adim-dugmeleri')!.getBoundingClientRect().bottom <=
      document.querySelector('.sekme-karti')!.getBoundingClientRect().top + 1,
  );

async function gorunur(page: Page, secici: string) {
  const kutu = await page.locator(secici).first().boundingBox();
  const vp = page.viewportSize();
  return !!kutu && !!vp && kutu.y >= 0 && kutu.x >= 0 && kutu.y + kutu.height <= vp.height + 1 && kutu.x + kutu.width <= vp.width + 1 && kutu.height > 0;
}

for (const adres of [...konular, ...ingilizce]) {
  test(`${adres} kaymıyor, sahne geniş, hata yok`, async ({ page }, info) => {
    const hatalar = hatalariTopla(page);
    await ac(page, adres);
    const telefon = info.project.name === 'telefon';
    const vp = page.viewportSize()!;

    // Sahne okunur büyüklükte. Telefonun tek sütun kuralı geniş ekranın ızgarasınca ezilmez: sahne dar bir şeride sıkışmaz.
    const sahne = (await page.locator('.masa-sahne').boundingBox())!;
    expect(sahne.width).toBeGreaterThan(telefon ? vp.width * 0.85 : 540);
    expect(sahne.height).toBeGreaterThan(telefon ? 190 : 330);
    if (telefon) expect(sahne.width / sahne.height).toBeGreaterThan(1.4);

    // Bütün adım başlıkları kartta tek satıra sığar. Kırılan başlık açıklamaya ve sorulara kalan yeri daraltır;
    // ekranda yalnızca ilk adım açık olduğu için başlıklar, adım düğmelerinin adından yazı tipiyle ölçülür.
    const tasanBasliklar = await page.evaluate(() => {
      const h = document.querySelector<HTMLElement>('.adim-karti h2');
      if (!h) return ['başlık yok'];
      const cs = getComputedStyle(h);
      const c = document.createElement('canvas').getContext('2d')!;
      c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const aralik = parseFloat(cs.letterSpacing) || 0;
      return [...document.querySelectorAll('.adim-cizgisi button')]
        .map((d) => (d.getAttribute('aria-label') ?? '').replace(/^\d+\.\s*/, ''))
        .filter((t) => c.measureText(t).width + aralik * t.length > h.clientWidth);
    });
    expect(tasanBasliklar, 'iki satıra kırılan adım başlıkları').toEqual([]);

    // Adım çizgisindeki düğmeler tıklanır; birleştirme çizgileri tıklamayı engellemez. Tıklama, çizginin geçtiği
    // yükseklikteki numaralı daireye yapılır: çizgi düğmenin üstüne binerse Playwright tıklamayı engellenmiş bulur.
    await page.locator('.adim-cizgisi .adim-no').nth(2).click();
    await expect(page.locator('.adim-cizgisi button').nth(2)).toHaveAttribute('aria-current', 'step');
    await page.locator('.adim-karti .ileri').click();
    await expect(page.locator('.adim-cizgisi button').nth(3)).toHaveAttribute('aria-current', 'step');
    await page.waitForTimeout(250);
    await page.screenshot({ path: `ekran/${info.project.name}${adres.replaceAll('/', '-')}duzen.png` });

    const k = await kaymaz(page);
    expect(k.y).toBeLessThanOrEqual(0);
    expect(k.x).toBeLessThanOrEqual(0);

    for (const s of ['.masa-sahne', '.adim-cizgisi', '.adim-karti h2', '.adim-dugmeleri', '.sekme-satiri']) {
      expect(await gorunur(page, s), s).toBe(true);
    }
    // Sekme adları ve kod satırları kartın genişliğine sığar, yana taşmaz.
    const tasma = (s: string) => page.locator(s).first().evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(await tasma('.sekme-satiri'), 'sekmeler').toBeLessThanOrEqual(1);
    if (!telefon) expect(await tasma('.panel-govde'), 'kod').toBeLessThanOrEqual(1);
    expect(hatalar).toEqual([]);
  });

  test(`${adres} sorular kaydırmadan görünüyor`, async ({ page }) => {
    const hatalar = hatalariTopla(page);
    await ac(page, adres);
    await page.locator('.sekme-satiri [role="tab"]').nth(4).click();
    const govde = page.locator('.panel-govde');
    await expect(govde.locator('.kendini-sina')).toBeVisible();
    const toplam = await page.locator('.soru-gezinme .sayac').innerText().then((t) => Number(/\/\s*(\d+)|of\s*(\d+)/.exec(t)?.slice(1).find(Boolean)));
    expect(toplam).toBeGreaterThan(0);
    for (let i = 0; i < toplam; i++) {
      // Soru, bütün seçenekler ve Kontrol et düğmesi ekranda; panelin içinde kaydırma yok.
      expect(await gorunur(page, '.soru-karti legend'), `soru ${i + 1}`).toBe(true);
      const secenekler = page.locator('.soru-karti .secenek');
      for (let j = 0; j < (await secenekler.count()); j++) {
        const kutu = (await secenekler.nth(j).boundingBox())!;
        expect(kutu.y + kutu.height, `soru ${i + 1} seçenek ${j + 1}`).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
      }
      expect(await gorunur(page, '.soru-karti > button'), `soru ${i + 1} Kontrol et`).toBe(true);
      const ic = await govde.evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(ic, `soru ${i + 1} iç kaydırma`).toBeLessThanOrEqual(1);
      if (i < toplam - 1) await page.locator('.soru-gezinme button').last().click();
    }
    expect((await kaymaz(page)).y).toBeLessThanOrEqual(0);
    expect(hatalar).toEqual([]);
  });
}

// Bu adımın metni sitedeki en uzunlardandır. Masaüstünde sekme paneli sütunun en az yüzde 42'sini alır; uzun metin
// kendi kutusunda kayar, düğmeler ekranda kalır. Telefonda sekmeler alttan açılan ayrı bir paneldir.
test('uzun adım metni sekme panelini ezmez', async ({ page }, info) => {
  test.skip(info.project.name === 'telefon', 'telefonda sekmeler alttan açılır');
  await ac(page, '/en/cnn/resnet/');
  await page.locator('.adim-cizgisi .adim-no').nth(5).click();
  await expect(page.locator('.adim-cizgisi button').nth(5)).toHaveAttribute('aria-current', 'step');
  const o = await page.evaluate(() => {
    const sag = document.querySelector('.sag')!.getBoundingClientRect().height;
    const sekme = document.querySelector('.sekme-karti')!.getBoundingClientRect().height;
    const metin = document.querySelector('.adim-karti .aciklama')!;
    return { oran: sekme / sag, kayar: metin.scrollHeight > metin.clientHeight };
  });
  expect(o.oran, 'sekme panelinin sütundaki payı').toBeGreaterThanOrEqual(0.4);
  expect(o.kayar, 'uzun metin kendi kutusunda kayar').toBe(true);
  expect(await gorunur(page, '.adim-dugmeleri'), 'ileri ve geri düğmeleri').toBe(true);
  expect(await dugmelerPanelUstunde(page), 'düğmeler panelin üstünde').toBe(true);
  expect(await gorunur(page, '.sekme-satiri'), 'sekmeler').toBe(true);
  expect((await kaymaz(page)).y).toBeLessThanOrEqual(0);

  // Metin sonuna kadar kaydırılıp sıradaki adıma geçilince yeni metin baştan başlar.
  await page.locator('.adim-karti .aciklama').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.locator('.adim-karti .ileri').click();
  await expect(page.locator('.adim-cizgisi button').nth(6)).toHaveAttribute('aria-current', 'step');
  expect(await page.locator('.adim-karti .aciklama').evaluate((e) => e.scrollTop)).toBe(0);
});

// Alçak bir masaüstü ekranda labirentte hücre seçilince kartta kalemler ve seçim kutusu da durur. Kutu kendi
// içinde kayar; düğmeler panelin altına girmez.
test('alçak masaüstünde seçim kutusu düğmeleri örtmez', async ({ page }, info) => {
  test.skip(info.project.name === 'telefon', 'telefonda sekmeler alttan açılır');
  await page.setViewportSize({ width: 1280, height: 600 });
  await ac(page, '/arama/uniform-cost/');
  const nokta = await page.locator('.labirent-sahnesi').evaluate((svg) => {
    const p = new DOMPoint(40 + 3 * 40 + 20, 36 + 20).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(nokta.x, nokta.y);
  await expect(page.locator('.secim-kutusu')).toContainText('Satır 1, sütun 4');
  expect(await dugmelerPanelUstunde(page), 'düğmeler panelin üstünde').toBe(true);
  expect(await gorunur(page, '.adim-dugmeleri'), 'ileri ve geri düğmeleri').toBe(true);
  expect((await kaymaz(page)).y).toBeLessThanOrEqual(0);
});

// Sahnenin altındaki ekler iki temada da okunur. Her yazı, gerçekte üstünde durduğu zemine göre ölçülür: zemin,
// yazının atalarındaki boyalı arka planlar dıştan içe üst üste çizilerek bulunur. Renkler 1 piksellik bir tuvale
// boyanıp geri okunur; tarayıcı her renk biçimini ve yarı saydamlığı kendisi çözer. Yazı için en az 4,5 kat,
// bağlantı alt çizgisi için en az 3 kat kontrast istenir.
for (const tema of ['light', 'dark'] as const) {
  test(`${tema === 'dark' ? 'koyu' : 'açık'} temada cevabın tamamı ve ekler okunur`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: tema });
    await ac(page, '/prompt/acik-talimat/');
    // Cevabı olan ilk adıma gidilir; telefonda ekler kutusu kapalı gelir, önce o açılır.
    const adimlar = page.locator('.adim-cizgisi button');
    const sayi = await adimlar.count();
    for (let i = 0; i < sayi && (await page.locator('.cevap-tamami').count()) === 0; i++) await adimlar.nth(i).click();
    if (info.project.name === 'telefon') await page.locator('.sahne-ekleri > summary').click();
    await page.locator('.cevap-tamami > summary').click();
    await expect(page.locator('.cevap-metni pre').first()).toBeVisible();
    const sonuc = await page.evaluate(() => {
      const tuval = document.createElement('canvas');
      tuval.width = tuval.height = 1;
      const c = tuval.getContext('2d', { willReadFrequently: true })!;
      // Verilen renkler sırayla, alttakinin üstüne boyanır; ortaya çıkan pikselin bağıl parlaklığı döner.
      const boya = (renkler: string[]) => {
        c.fillStyle = '#fff';
        c.fillRect(0, 0, 1, 1);
        for (const r of renkler) {
          c.fillStyle = r;
          c.fillRect(0, 0, 1, 1);
        }
        const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
        const k = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
        return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
      };
      const zeminler = (o: Element) => {
        const z: string[] = [];
        for (let e: Element | null = o; e; e = e.parentElement) z.unshift(getComputedStyle(e).backgroundColor);
        return z;
      };
      const oran = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const secici = '.cevap-tamami summary, .cevap-metni pre, .cevap-basligi, .sahne-ekleri > summary, .istem-notu, .istem-dugmeleri a, .istem-dugmeleri button';
      const ogeler = [...document.querySelectorAll<HTMLElement>(secici)].filter((o) => o.getClientRects().length > 0);
      const zayif: { o: string; olcu: string; oran: number }[] = [];
      for (const o of ogeler) {
        const z = zeminler(o);
        const zemin = boya(z);
        const s = getComputedStyle(o);
        const yazi = oran(boya([...z, s.color]), zemin);
        if (yazi < 4.5) zayif.push({ o: o.className || o.tagName, olcu: 'yazı', oran: yazi });
        if (o.tagName === 'A' && s.textDecorationLine.includes('underline')) {
          const cizgi = oran(boya([...z, s.textDecorationColor]), zemin);
          if (cizgi < 3) zayif.push({ o: o.className || o.tagName, olcu: 'alt çizgi', oran: cizgi });
        }
      }
      return { sayi: ogeler.length, zayif };
    });
    // Not, iki bağlantı ve düğme hiç ölçülmeden test geçmesin diye ölçülen parça sayısına da bakılır.
    expect(sonuc.sayi, 'ölçülen parça sayısı').toBeGreaterThanOrEqual(6);
    expect(sonuc.zayif, 'yazı ve alt çizgi zeminine karşı okunur').toEqual([]);
  });
}

test('son adımda ileri düğmesi sıradaki konuya gider', async ({ page }) => {
  await ac(page, '/arama/bfs/');
  await page.locator('.adim-cizgisi button').last().click();
  const ileri = page.locator('.adim-karti a.ileri');
  await expect(ileri).toHaveAttribute('href', '/arama/dfs');
  await ileri.click();
  await expect(page).toHaveURL(/\/arama\/dfs\/?$/);
});

test('labirentte seçilen hücrenin bilgisi adım kartında açılır', async ({ page }) => {
  await ac(page, '/arama/uniform-cost/');
  // Satır 1, sütun 4 çamurlu bir hücre; sahnede kök (40, 36), hücre 40 birim. Çizim kutuya oranını koruyarak
  // sığdığı için ekrandaki nokta SVG'nin kendi dönüşümüyle bulunur.
  const nokta = await page.locator('.labirent-sahnesi').evaluate((svg) => {
    const p = new DOMPoint(40 + 3 * 40 + 20, 36 + 20).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(nokta.x, nokta.y);
  await expect(page.locator('.secim-kutusu')).toContainText('Satır 1, sütun 4');
  await expect(page.locator('.secim-kutusu')).toContainText('Çamur');
  expect((await kaymaz(page)).y).toBeLessThanOrEqual(0);
});

// Fareyle dokunmak klavye imlecini göstermez. Klavyede ilk tuş imleci gösterir, ok tuşları onu taşır ve hücresini
// duyurur, Enter fareyle dokunmanın yaptığını yapar; adım değişmez.
test('labirent klavyeyle seçilir, fareyle dokununca imleç görünmez', async ({ page }) => {
  await ac(page, '/arama/uniform-cost/');
  const svg = page.locator('.labirent-sahnesi');
  const nokta = await svg.evaluate((e) => {
    const p = new DOMPoint(40 + 20, 36 + 20).matrixTransform((e as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(nokta.x, nokta.y);
  await expect(svg).toBeFocused();
  await expect(page.locator('.klavye-imleci')).toHaveCount(0);

  const adim = await page.locator('.adim-cizgisi [aria-current="step"]').getAttribute('aria-label');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.klavye-imleci')).toHaveCount(1);
  for (const tus of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(tus);
  await expect(svg.locator('text[aria-live]')).toHaveText('Satır 2, sütun 3, düz yol');
  await page.keyboard.press('Enter');
  await expect(page.locator('.secim-kutusu')).toContainText('Satır 2, sütun 3');
  await expect(page.locator('.adim-cizgisi [aria-current="step"]')).toHaveAttribute('aria-label', adim ?? '');
});

test('yanlış adres iki dilli 404 sayfasına düşer, sayfa dizinlenmez', async ({ page }) => {
  const yanit = await page.goto('/boyle-bir-sayfa-yok/');
  expect(yanit?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Sayfa bulunamadı');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.locator('main a[href="/"]')).toBeVisible();
  await expect(page.locator('main a[href="/en"]')).toBeVisible();
});

test('konu ağacı Dizin düğmesiyle açılır ve kapanır', async ({ page }) => {
  await ac(page, '/arama/bfs/');
  const agac = page.locator('#konu-agaci');
  await expect(agac).toBeHidden();
  await page.getByRole('button', { name: 'Dizin' }).click();
  await expect(agac).toBeVisible();
  await expect(agac.locator('a[aria-current="page"]')).toHaveText('BFS');
  await page.keyboard.press('Escape');
  await expect(agac).toBeHidden();
});

test('ara genişliklerde sekmeler, kod ve durak adları metin sayfasına sığar', async ({ page }, info) => {
  test.skip(info.project.name !== 'masaustu', 'boyutlar elle veriliyor');
  for (const adres of ['/ornekten-ogrenmek/gradyan-inisi/', '/arama/kisit-saglama/']) {
    for (const [width, height] of [[800, 700], [1000, 700], [1100, 720], [1200, 720], [1279, 720]]) {
      await page.setViewportSize({ width, height });
      await ac(page, adres);
      const yer = `${adres} ${width}x${height}`;
      const r = await page.evaluate(() => {
        const sag = document.querySelector('.sag')!;
        const ic = sag.getBoundingClientRect().right - parseFloat(getComputedStyle(sag).paddingRight);
        const satir = document.querySelector('.sekme-satiri')!;
        // Görünen durak adları: ikisi üst üste binmez, hiçbiri kırpılmaz.
        const adlar = [...document.querySelectorAll<HTMLElement>('.adim-ad')].filter((e) => getComputedStyle(e).display !== 'none');
        const kutular = adlar.map((e) => e.getBoundingClientRect());
        return {
          sekmeKaymasi: satir.scrollWidth - satir.clientWidth,
          kodTasmasi: Math.round(document.querySelector('.kod-ust')!.getBoundingClientRect().right - ic),
          binen: kutular.filter((b, i) => i > 0 && b.left < kutular[i - 1]!.right - 0.5).length,
          kirpik: adlar.filter((e) => e.scrollWidth > e.clientWidth + 1).length,
        };
      });
      expect(r.sekmeKaymasi, `${yer} sekmeler`).toBeLessThanOrEqual(1);
      expect(r.kodTasmasi, `${yer} kod başlığı`).toBeLessThanOrEqual(0);
      expect(r.binen, `${yer} binen durak adları`).toBe(0);
      expect(r.kirpik, `${yer} kırpılan durak adları`).toBe(0);
      expect((await kaymaz(page)).x, `${yer} yatay kayma`).toBeLessThanOrEqual(0);
    }
  }
});

// Yatay tutulan telefon gibi alçak ekranlarda masa ekrana sığmaz; sayfa kayar. Hiçbir parça kırpılmaz, alt
// bilginin altına inmez; geniş düzende sekme panelinde içerik görünecek kadar yer kalır.
test('alçak ekranlarda hiçbir parça kırpılmıyor', async ({ page }, info) => {
  test.skip(info.project.name !== 'masaustu', 'boyutlar elle veriliyor');
  for (const adres of ['/arama/uniform-cost/', '/bilgisayarli-goru/anlamsal-segmentasyon/', '/en/generative-models/gan/']) {
    for (const [width, height] of [[667, 375], [740, 360], [844, 390], [932, 430], [1280, 600]]) {
      await page.setViewportSize({ width, height });
      await ac(page, adres);
      const yer = `${adres} ${width}x${height}`;
      const r = await page.evaluate(() => {
        const kayar = getComputedStyle(document.body).overflowY !== 'hidden';
        const sinir = kayar ? document.documentElement.scrollHeight : window.innerHeight;
        const altBilgi = document.querySelector('.alt-bilgi')!.getBoundingClientRect().top;
        const kirpilan = ['.masa-sahne', '.adim-karti h2', '.adim-dugmeleri', '.sekme-satiri'].filter((s) => {
          const b = document.querySelector(s)!.getBoundingClientRect();
          return b.bottom + window.scrollY > sinir + 1 || b.bottom > altBilgi + 1;
        });
        return { kirpilan, panel: document.querySelector('.panel-govde')!.getBoundingClientRect().height };
      });
      expect(r.kirpilan, `${yer} kırpılan parçalar`).toEqual([]);
      if (width >= 760) expect(r.panel, `${yer} sekme paneli`).toBeGreaterThanOrEqual(100);
    }
  }
});

test('tanıtım ilk gelişte açılır, dört durağı gezer ve bir daha açılmaz', async ({ page }) => {
  const hatalar = hatalariTopla(page);
  await ac(page, '/ornekten-ogrenmek/gradyan-inisi/');
  const kart = page.locator('.tanitim-karti');
  await expect(kart).toBeVisible();
  const vp = page.viewportSize()!;
  // Her durakta aydınlanan parça ve kart ekranda; kart aydınlanan parçanın üstüne binmez.
  for (let i = 0; i < 4; i++) {
    await expect(page.locator('.tanitim-sayac')).toContainText(`${i + 1} / 4`);
    await page.waitForTimeout(300);
    const k = (await kart.boundingBox())!;
    const isik = (await page.locator('.tanitim-isik').boundingBox())!;
    expect(k.x >= 0 && k.y >= 0 && k.x + k.width <= vp.width + 1 && k.y + k.height <= vp.height + 1, `durak ${i + 1} kart ekranda`).toBe(true);
    const ust = k.x < isik.x + isik.width && isik.x < k.x + k.width && k.y < isik.y + isik.height && isik.y < k.y + k.height;
    const ekraniKaplar = isik.width * isik.height > vp.width * vp.height * 0.45;
    if (!ekraniKaplar) expect(ust, `durak ${i + 1} kart aydınlanan parçaya binmiyor`).toBe(false);
    await page.locator('[data-tanitim-ileri]').click();
  }
  await expect(kart).toBeHidden();
  await page.reload();
  await page.waitForTimeout(800);
  await expect(kart).toBeHidden();
  // Nasıl kullanılır düğmesi tanıtımı yeniden açar, Esc kapatır.
  await page.locator('[data-tanitim-ac]').click();
  await expect(kart).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(kart).toBeHidden();
  expect(hatalar).toEqual([]);
});

// Kayma ve hata denetimi yukarıdaki döngüde İngilizce sayfalar için de yapılır; burada yalnızca arayüz dili denenir.
test('İngilizce konu sayfasında düğmeler İngilizce', async ({ page }) => {
  await ac(page, '/en/search/a-star/');
  await expect(page.locator('.adim-karti .ileri')).toContainText('Next');
});
