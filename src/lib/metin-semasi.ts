import { z } from 'astro/zod';

const dolu = z.string().trim().min(1, 'boş olamaz');

const soru = z
  .object({
    soru: dolu,
    secenekler: z.array(dolu).min(2).max(5),
    dogru: z.number().int().min(0),
    aciklama: dolu,
  })
  .refine((q) => q.dogru < q.secenekler.length, { message: 'doğru cevabın sırası seçenek sayısını aşıyor', path: ['dogru'] });

// Bir konunun bir dildeki metinleri. Adım anahtarları konu.ts'nin ürettiği adımlarla aynı olmalı; bunu testler denetler.
// Metinlerde {ad} biçimindeki yerler sahnenin o anki değerleriyle doldurulur, örneğin {w} ya da {grad}.
export const konuMetniSemasi = z.object({
  baslik: dolu,
  terim: dolu,
  karsilik: dolu,
  tanim: dolu,
  // Arama sonucundaki kısa açıklama: tanımın ilk cümlesi konunun adını taşımıyorsa yazılır. Adla başlar ve arama
  // sonucunda kesilmesin diye 160 karakteri geçmez.
  aciklama: dolu.max(160).optional(),
  zorluk: z.enum(['kolay', 'orta', 'zor']),
  // Dakika cinsinden okuma ve izleme süresi.
  sure: z.number().int().min(1).max(60),
  // Adım kartının başlığı ve metni, adım anahtarına göre. kisa, adım çizgisinde ve Sıradaki düğmesinde görünen ad;
  // yerleri doldurulduktan sonra da kısa kalsın diye 16 karakterle sınırlıdır.
  adimlar: z.record(z.string(), z.object({ baslik: dolu, kisa: dolu.max(16), metin: dolu })),
  // Hesap kutusunun satırları; yerleri sahnenin değerleriyle dolar.
  hesap: z.array(dolu).min(1),
  // Kendin dene: her girdinin etiketi ve ipucu, uç durum uyarıları.
  girdiler: z.record(z.string(), z.object({ etiket: dolu, ipucu: dolu })).default({}),
  uyarilar: z.record(z.string(), dolu).default({}),
  // Sahnedeki sabit etiketler, örneğin lejant.
  etiketler: z.record(z.string(), dolu).default({}),
  // Dene sekmesinin üstündeki konuya özel ipucu: sahnede neyin nasıl değiştirildiği.
  dene: dolu.optional(),
  cozumluSoru: z.object({ soru: dolu, adimlar: z.array(dolu).min(2), cevap: dolu }),
  sorular: z.array(soru).min(3).max(5),
  // Kitapta nerede: bölüm numarası baskısıyla doğrulanarak yazılır.
  kaynaklar: z.array(z.object({ eser: dolu, bolum: dolu.optional(), baslik: dolu })).min(1),
  // Üründe nasıl yapılır: ürünü yapan şirketin kendi yardım sayfası. Ekran görüntüsü yerine; tarifi şirket güncel
  // tutar. Karar kaydı 011, bölüm 10.
  yardim: z
    .array(z.object({ urun: z.enum(['Claude', 'ChatGPT', 'OpenAI']), baslik: dolu, adres: z.string().url().startsWith('https://') }))
    .default([]),
});

export type KonuMetni = z.infer<typeof konuMetniSemasi>;
