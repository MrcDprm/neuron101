import { expect, test, type Page } from '@playwright/test';
import { ac } from './sayfa.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('neuron101.tanitim', '1'));
});

// Dene sekmesindeki yazı kutularının değerleri, girdi adına göre.
async function degerler(page: Page): Promise<Record<string, string>> {
  return page.locator('.kendin-dene input[type="text"]').evaluateAll((els) =>
    Object.fromEntries(els.map((e) => [e.id.split('-').pop() ?? '', (e as HTMLInputElement).value])),
  );
}

async function merkez(page: Page, secici: string) {
  const b = (await page.locator(secici).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test('vektörün ucu sürüklenince değerler ve sahne değişir, adım yerinde kalır, değer sınırda durur', async ({ page }) => {
  await ac(page, '/matematik/vektor/');
  await page.getByRole('button', { name: /^Sıradaki/ }).click();
  const tutamac = page.locator('.tutamac').first();
  await expect(tutamac).toBeVisible();
  const sayac = await page.locator('.adim-sayaci').textContent();
  const nokta = page.locator('.duzlem-sahnesi circle').first();
  const once = await nokta.getAttribute('cx');

  const p = await merkez(page, '.tutamac');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 60, p.y + 40, { steps: 6 });
  await page.mouse.up();
  // Seçilen parçanın değerleri Dene sekmesinde açılır ve vurgulanır.
  await expect(page.getByRole('tab', { name: 'Dene' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.kendin-dene .girdi.secili')).toHaveCount(2);
  const d = await degerler(page);
  expect(Number(d['x'])).toBeLessThan(6);
  expect(Number(d['y'])).toBeLessThan(3);
  await expect(page.locator('.adim-sayaci')).toHaveText(sayac ?? '');
  // Sahnedeki nokta da yeni yerinde çizilir.
  expect(await nokta.getAttribute('cx')).not.toBe(once);

  // Sahnenin dışına kadar çekilen uç, sınırda durur: x en çok 8, y en çok 4,5.
  const q = await merkez(page, '.tutamac');
  await page.mouse.move(q.x, q.y);
  await page.mouse.down();
  await page.mouse.move(q.x + 2000, q.y - 2000, { steps: 4 });
  await page.mouse.up();
  expect(await degerler(page)).toMatchObject({ x: '8', y: '4.5' });
  await expect(tutamac).toBeVisible();
});

test('tutamaç hızlı sürüklenince oynatıcı bulunduğu adımda kalır', async ({ page }) => {
  await ac(page, '/matematik/vektor/');
  const siradaki = page.getByRole('button', { name: /^Sıradaki/ });
  for (let i = 0; i < 3; i++) await siradaki.click();
  const sayac = page.locator('.adim-sayaci');
  await expect(sayac).toContainText('Adım 4 / 7');

  const p = await merkez(page, '.tutamac');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // Hızlı bir sürüklemede bir hareket, önceki değişikliğin ekrana yansıdığı ama efektlerinin henüz çalışmadığı
  // ana denk gelebilir. Hareketler sayfanın içinden, her mesaj kuyruğu turunda bir gönderilir; uç her harekette iki
  // yer arasında gidip gelir, böylece her hareket değeri değiştirir ve bu ana sürükleme boyunca defalarca denk gelinir.
  // Bu an, React'in bir değişikliği çizdikten sonra efektlerini bir sonraki işe bırakmasından doğar. React ya da
  // Chromium güncellenince bu test düzeltmesiz kodda yeniden çalıştırılmalı ve hatayı yine yakaladığı görülmeli.
  await page.locator('.tutamac').first().evaluate(async (g, { x, y }) => {
    const kanal = new MessageChannel();
    const tur = () =>
      new Promise<void>((bitti) => {
        kanal.port1.onmessage = () => bitti();
        kanal.port2.postMessage(null);
      });
    const ayar = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 };
    for (let i = 0; i < 60; i++) {
      const yon = i % 2 === 0 ? -1 : 1;
      g.dispatchEvent(new PointerEvent('pointermove', { ...ayar, clientX: x + yon * 50, clientY: y - yon * 30 }));
      await tur();
    }
  }, p);
  await page.mouse.up();
  await expect(sayac).toContainText('Adım 4 / 7');
  // Sürükleme gerçekten işledi: son hareket ucu sağa götürdü, x varsayılan 6'dan büyük. Sürükleme hiç işlemeseydi
  // adım da değişmezdi ve test hata varken de geçerdi.
  expect(Number((await degerler(page))['x'])).toBeGreaterThan(6);
});

test('tutamaç ok tuşlarıyla adım adım taşınır, ok tuşu konunun adımını değiştirmez', async ({ page }) => {
  await ac(page, '/matematik/vektor/');
  await page.getByRole('button', { name: /^Sıradaki/ }).click();
  const sayac = await page.locator('.adim-sayaci').textContent();
  // Halkaya tıklayınca odak ona geçer; ok tuşları adımı değil parçayı taşır.
  await page.locator('.tutamac').first().click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.getByRole('tab', { name: 'Dene' }).click();
  expect(await degerler(page)).toMatchObject({ x: '5.5', y: '3.5' });
  await expect(page.locator('.adim-sayaci')).toHaveText(sayac ?? '');
});

test('Dene sekmesinde kaydırıcı sahneyi hemen değiştirir, Varsayılana dön geri alır', async ({ page }) => {
  await ac(page, '/ornekten-ogrenmek/gradyan-inisi/');
  await page.getByRole('tab', { name: 'Dene' }).click();
  const kutu = page.getByLabel('Öğrenme oranı, lr');
  await kutu.fill('1.05');
  await kutu.press('Enter');
  await expect(page.locator('.uyari')).toBeVisible();
  await kutu.fill('7');
  await kutu.press('Enter');
  await expect(page.locator('.kendin-dene .hata')).toBeVisible();
  await page.getByRole('button', { name: 'Varsayılana dön' }).click();
  expect(await degerler(page)).toMatchObject({ lr: '0.2', w0: '-1' });
  await expect(page.locator('.uyari')).toHaveCount(0);
});

test('gradyan inişinde top yamaçta sürüklenince başlangıç noktası değişir', async ({ page }) => {
  await ac(page, '/ornekten-ogrenmek/gradyan-inisi/');
  const p = await merkez(page, '.tutamac');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 150, p.y, { steps: 6 });
  await page.mouse.up();
  const w0 = Number((await degerler(page))['w0']);
  expect(w0).toBeGreaterThan(-1);
  // Bırakılan top yeni yerinde, halkası da onunla birlikte.
  await expect(page.locator('.tutamac')).toBeVisible();
});

test('matris hücresine tıklanınca değeri yazılmaya hazır açılır, yeni değer çarpımı değiştirir', async ({ page }) => {
  await ac(page, '/matematik/matris-carpimi/');
  await page.getByRole('button', { name: /^Sıradaki/ }).click();
  const hucre = page.getByRole('button', { name: "B'nin üçüncü satırı, ikinci sütunu" });
  await expect(hucre).toBeVisible();
  await hucre.click();
  // Telefonda da masaüstünde de odak doğrudan bu hücrenin yazı kutusundadır.
  const kutu = page.getByLabel("B'nin üçüncü satırı, ikinci sütunu", { exact: true }).and(page.locator('input[type="text"]'));
  await expect(kutu).toBeFocused();
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await expect(kutu).toHaveValue('5');
  // Sahnede B'nin hücresi yeni sayıyı gösterir.
  await expect(page.locator('.tezgah-sahnesi .tezgah-sayi', { hasText: /^5$/ }).first()).toBeAttached();
  // Ok tuşu bir artırır, sınırda durur.
  await kutu.press('ArrowUp');
  await expect(kutu).toHaveValue('5');
});

test('labirentte kalemle duvar çizilir, hedef kapanınca yol olmadığı söylenir, hazır harita geri getirir', async ({ page }) => {
  await ac(page, '/arama/bfs/');
  await page.getByRole('button', { name: 'Duvar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Duvar', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const svg = page.locator('.labirent-sahnesi');
  const kutu = (await svg.boundingBox())!;
  // Sahne 560 × 336; hücre 40 piksel, ızgara (40, 36) noktasından başlar. Hedef sağ alt köşede, satır 6 sütun 11.
  const olcek = kutu.width / 560;
  const nokta = (r: number, c: number) => ({ x: kutu.x + (40 + c * 40 + 20) * olcek, y: kutu.y + (36 + r * 40 + 20) * olcek });
  // Hedefin üstündeki ve solundaki iki hücreyi tek çizgiyle değil, iki dokunuşla kapat.
  for (const [r, c] of [[5, 11], [6, 10]] as const) {
    const p = nokta(r, c);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.up();
  }
  // Sondan bir önceki adım sonuçtur, son adım özet.
  await page.locator('.rota-satiri li').nth(-2).locator('button').click();
  await expect(page.locator('.adim-karti h2')).toHaveText('Hedefe yol yok');

  // Düz yol kalemiyle bir duvar kaldırılınca yol yeniden bulunur.
  await page.getByRole('button', { name: 'Düz yol', exact: true }).click();
  const p = nokta(6, 10);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.adim-karti h2')).not.toHaveText('Hedefe yol yok');

  // Sürükleyerek bir duvar çizgisi: üstünden geçilen her hücre duvar olur.
  await page.getByRole('button', { name: 'Duvar', exact: true }).click();
  const a = nokta(4, 2);
  const b = nokta(4, 5);
  const once = await svg.locator('rect[fill="#22302b"]').count();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  // Tek adımda üç hücre ötesine atlayan hızlı bir sürükleme: aradaki hücreler de duvar olur.
  await page.mouse.move(b.x, b.y, { steps: 1 });
  await page.mouse.up();
  const yeni = await svg.locator('rect[fill="#22302b"]').count();
  expect(yeni - once).toBe(4);

  // Bilgi kalemine dönünce hücreye dokunmak yine bilgisini açar.
  await page.getByRole('button', { name: 'Bilgi', exact: true }).click();
  const q = nokta(0, 1);
  await page.mouse.click(q.x, q.y);
  await expect(page.locator('.secim-basligi')).toHaveText('Satır 1, sütun 2');
});

test('oyun ağacında yaprağa tıklanıp puanı değiştirilince kökün değeri değişir', async ({ page }) => {
  await ac(page, '/arama/minimax/');
  const yaprak = page.getByRole('button', { name: 'Birinci dalın birinci yaprağı' });
  await expect(yaprak).toBeVisible();
  await yaprak.click();
  const kutu = page.getByLabel('Birinci dalın birinci yaprağı', { exact: true }).and(page.locator('input[type="text"]'));
  await expect(kutu).toBeFocused();
  await page.keyboard.type('20');
  await page.keyboard.press('Enter');
  await expect(kutu).toHaveValue('20');
  await expect(page.locator('.agac-sahnesi')).toContainText('20');
});

test('kısıt haritasında bölgeye dokununca bölge sıranın başına geçer', async ({ page }) => {
  await ac(page, '/arama/kisit-saglama/');
  const ilk = page.locator('.harita-sahnesi .harita-sira').nth(1);
  await expect(ilk).toHaveText('WA');
  await page.locator('.harita-bolgesi', { hasText: /^V$/ }).click();
  await expect(ilk).toHaveText('V');
});

test('en küçük karelerde bir gün sürüklenince eğim yeniden hesaplanır', async ({ page }) => {
  await ac(page, '/ornekten-ogrenmek/en-kucuk-kareler/');
  // Eğim adımının metni w'nin değerini yazar.
  await page.locator('.rota-satiri li').nth(4).locator('button').click();
  const metin = page.locator('.adim-karti .aciklama');
  await expect(metin).toContainText('w = Sxy / Sxx = 1,59');
  // Son günün noktası aşağı çekilince eğim küçülür, adım yerinde kalır.
  const p = await merkez(page, '.tutamac >> nth=7');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect(metin).not.toContainText('= 1,59');
  await expect(page.locator('.adim-karti h2')).toHaveText('Eğim formülü');
});

// k-means'teki 25 nokta sık durur; dokunma alanları üst üste biner. Bir nokta sürüklenip geri sürüklenince ilk
// yerine dönmeli. Eskiden ikinci sürükleme komşu noktayı yakalıyordu; telefonda tarayıcı da sürüklemeyi birkaç
// adımda kaydırma sanıp kesiyordu. Telefonda gerçek dokunma olaylarıyla, masaüstünde fareyle denenir.
test('sık noktalarda sürüklenen nokta geri sürüklenince ilk yerine döner', async ({ page }, info) => {
  await ac(page, '/etiketsiz/k-means/');
  const nokta = page.locator('.tutamac[aria-label="mx0, my0"]');
  await expect(nokta).toBeVisible();
  const ilk = await nokta.getAttribute('transform');
  const telefon = info.project.name === 'telefon';
  const cdp = telefon ? await page.context().newCDPSession(page) : null;

  async function surukle(dx: number, dy: number) {
    const p = await merkez(page, '.tutamac[aria-label="mx0, my0"]');
    const adimlar = Array.from({ length: 8 }, (_, i) => ({ x: p.x + (dx * (i + 1)) / 8, y: p.y + (dy * (i + 1)) / 8 }));
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
      for (const a of adimlar) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...a, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      for (const a of adimlar) await page.mouse.move(a.x, a.y);
      await page.mouse.up();
    }
  }

  await surukle(60, -40);
  await expect(nokta).not.toHaveAttribute('transform', ilk ?? '');
  await surukle(-60, 40);
  await expect(nokta).toHaveAttribute('transform', ilk ?? '');
});
