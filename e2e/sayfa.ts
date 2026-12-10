import { expect, type Page } from '@playwright/test';

// Konu sayfasını açar ve oynatıcı tam çalışır olana kadar bekler. Sayfa yüklendi sayıldığında React adası daha
// kurulmamış, konunun modülü de inmemiş olabilir; kalemler, tutamaçlar ve dokunulan parçalar bu modül yüklenince
// bağlanır, o arada gelen tıklama hiçbir şey yapmaz ve test yanlış yerde düşer. Oynatıcı modül yüklenince kökünü
// data-hazir ile işaretler; o ana kadar React hidrasyonu bitirmiş, uyuşmazlık varsa hatasını da bildirmiş olur.
// Sayfa açılamazsa ya da işaret süresinde gelmezse test burada, adresi söyleyen bir mesajla düşer.
export async function ac(page: Page, adres: string): Promise<void> {
  const yanit = await page.goto(adres);
  expect(yanit?.ok(), `${adres} açılamadı, yanıt ${yanit?.status()}`).toBe(true);
  await expect(page.locator('.masa[data-hazir]'), `${adres} sayfasında oynatıcı hazır olmadı`).toBeAttached({ timeout: 15_000 });
  // Yazı tipleri inmeden ölçülen düzen yedek yazı tipinin satır kırılmalarını görür; düzen testleri yanlış yerde düşer.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}
