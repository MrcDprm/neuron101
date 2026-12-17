import type { Timeline } from '@root101/cekirdek';
import { useStepPlayer } from '@root101/cekirdek/react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import CozumluSoru from '@/components/konu/CozumluSoru.tsx';
import KendiniSina, { type Soru } from '@/components/konu/KendiniSina.tsx';
import Sahne, { sahneCevaplari, sahneEtiketleri, sahneIstemi, sahneSesleri, secilebilirMi, secimBilgisi } from '@/components/sahneler/Sahne.tsx';
import type { Etiket } from '@/components/sahneler/DuzlemSahnesi.tsx';
import type { SahneVerisi } from '@/lib/sahne.ts';
import { doldur } from '@/lib/bicim.ts';
import { donusumOf, tutamacYeri } from '@/lib/donusum.ts';
import { adimAnahtari, girdiUygula, type Girdi, type KodSekmesi, type Konu, type Uretim } from '@/lib/konu.ts';
import type { KonuMetni } from '@/lib/metin-semasi.ts';
import { UI, type Dil } from '@/i18n/ui.ts';
import KodPaneli from './KodPaneli.tsx';
import AdimCizgisi from './AdimCizgisi.tsx';
import IstemDugmeleri from './IstemDugmeleri.tsx';
import Tutamaclar, { type Tutamac } from './Tutamaclar.tsx';

// Konuların kodu ayrı parçalar halinde yüklenir; sayfa açılınca yalnızca kendi konusunu indirir. Sahne ilk anda
// sunucuda hesaplanmış adımlarla çizilir, konu gelince tutamaçlar belirir ve değerler canlı değişir.
const konuYukleyicileri = import.meta.glob<{ default: Konu }>('../../../icerik/*/*/konu.ts');

export interface OynaticiMetni {
  readonly adimlar: KonuMetni['adimlar'];
  readonly hesap: KonuMetni['hesap'];
  readonly girdiler: KonuMetni['girdiler'];
  readonly uyarilar: KonuMetni['uyarilar'];
  readonly etiketler: KonuMetni['etiketler'];
  readonly dene?: KonuMetni['dene'];
}

export interface Baglanti {
  readonly ad: string;
  readonly adres: string;
  readonly var: boolean;
}

// Levha sayfasının üstündeki künye: levha numarası, başlık, terim ve kısa bilgiler. Ünite ve konu sırası
// ekranda üst şeritteki konumda yazar, burada ekran okuyucu için durur.
export interface KonuUstu {
  readonly levha: number;
  readonly sira: string;
  readonly baslik: string;
  readonly terim?: string | undefined;
  readonly tanim: string;
  readonly kunye: readonly string[];
}

interface Props {
  readonly ust: KonuUstu;
  readonly konuKlasoru: string;
  readonly dil: Dil;
  readonly sahneBasligi: string;
  readonly sahne: SahneVerisi;
  readonly timeline: Timeline;
  readonly uyari?: string | undefined;
  readonly girdiler: readonly Girdi[];
  readonly kod: { readonly sifirdan: KodSekmesi; readonly kutuphane: KodSekmesi };
  readonly metin: OynaticiMetni;
  readonly colab: string;
  readonly cozumluSoru: KonuMetni['cozumluSoru'];
  readonly sorular: readonly Soru[];
  readonly kaynaklar: KonuMetni['kaynaklar'];
  readonly yardim: KonuMetni['yardim'];
  readonly ilgili: readonly Baglanti[];
  readonly onKosul: readonly Baglanti[];
  readonly onceki: Baglanti | null;
  readonly sonraki: Baglanti | null;
}

type Sekme = 'kod' | 'hesap' | 'dene' | 'cozum' | 'sina' | 'kaynak';
const SEKMELER: readonly Sekme[] = ['kod', 'hesap', 'dene', 'cozum', 'sina', 'kaynak'];

// Sahne dar bir alana sığıyorsa, örneğin telefonda, kamera yaklaşır ve yazılar büyür.
const DAR_GENISLIK = 560;

function useDar(ref: { current: HTMLElement | null }): boolean {
  const [dar, setDar] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gozlemci = new ResizeObserver(([g]) => setDar((g?.contentRect.width ?? Infinity) < DAR_GENISLIK));
    gozlemci.observe(el);
    return () => gozlemci.disconnect();
  }, [ref]);
  return dar;
}

// Sekmelerin alttan açılan panel olduğu dar düzen; site.css'teki max-width: 759px kuralıyla aynı sınır.
const ALT_PANEL = '(max-width: 759px)';
const altPanelMi = () => typeof window !== 'undefined' && window.matchMedia(ALT_PANEL).matches;

// Bir konunun çalışma masası, açık bir atlas gibi: solda levha sayfası, yani künye, levha ve adım rotası; sağda
// metin sayfası, yani adım metni ve sekmeler. Sayfa yalnızca yatay telefon gibi alçak ekranlarda kayar. Telefonda
// levha üstte, adım metni altında durur; sekmeler alttan açılan bir paneldir.
export default function KonuOynatici(props: Props) {
  const { ust, konuKlasoru, dil, sahneBasligi, sahne, girdiler, kod, metin, colab } = props;
  const ui = UI[dil];
  const kimlik = useId();
  const sahneKutusu = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const aciklamaKutusu = useRef<HTMLParagraphElement | null>(null);
  const dar = useDar(sahneKutusu);
  const [sekme, setSekme] = useState<Sekme>('kod');
  // Telefonda sekme paneli kapalı başlar, bir sekmeye dokununca alttan açılır. Geniş ekranda bu durum kullanılmaz.
  const [panelAcik, setPanelAcik] = useState(false);
  const [secim, setSecim] = useState<string | null>(null);
  const varsayilan = Object.fromEntries(girdiler.map((g) => [g.id, g.varsayilan]));
  const [girdi, setGirdi] = useState<Record<string, number>>(varsayilan);
  const [taslak, setTaslak] = useState<Record<string, string>>(
    Object.fromEntries(girdiler.map((g) => [g.id, String(g.varsayilan)])),
  );
  // Yazı kutusunun hatası, hangi girdide olduğuyla: yalnızca o kutu hatalı işaretlenir.
  const [hata, setHata] = useState<{ id: string; mesaj: string } | null>(null);
  // Konunun adımları. Değer değişince adımlar yeniden hesaplanır ve oynatıcı başa döner; hedefAdim, oynatıcının
  // geri gideceği adımın sırasıdır. Adımlarla aynı durumda tutulur: sürüklerken değişiklikler art arda gelir ve her
  // yeni adım listesi kendi hedefini taşır, biri ötekinin hedefini silemez. onceki, değer değişmeden hemen önce o
  // adımda ekranda olan etiketlerdir.
  const [uretim, setUretim] = useState<Uretim & { readonly hedefAdim?: number; readonly onceki?: { readonly adim: number; readonly etiketler: readonly Etiket[] } }>({
    timeline: props.timeline,
    uyari: props.uyari,
  });
  const [konu, setKonu] = useState<Konu | null>(null);
  const [aletSecim, setAletSecim] = useState<string | null>(null);
  // Kalem seçiliyse sahnede dokunulan parçalar boyanır; null bilgi kalemidir, dokunulan parçanın bilgisi açılır.
  const [kalem, setKalem] = useState<string | null>(null);
  // Girdilerin en son hali. Sürüklerken ya da çizerken değişiklikler ekran yenilenmeden art arda gelir;
  // her biri bir öncekinin üstüne kurulsun diye durum yerine buradan okunur.
  const sonGirdi = useRef<Record<string, number>>(varsayilan);
  const satirlar = useRef<Record<string, HTMLDivElement | null>>({});

  const { states, player, dispatch, frame, onKeyDown } = useStepPlayer(uretim.timeline);

  useEffect(() => {
    let iptal = false;
    konuyuYukle().then((k) => {
      if (!iptal && k) setKonu(k);
    });
    return () => {
      iptal = true;
    };
    // Konu klasörü sayfa boyunca değişmez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Yeni adımlar gelince oynatıcı başa döner; değer elle değiştirildiyse aynı adıma geri gidilir. Bağımlılık bütün
  // uretim nesnesidir, yalnızca hedefAdim değil: sürüklerken art arda gelen adım listeleri aynı hedefi taşır ve her
  // biri oynatıcıyı yeniden başa döndürdüğü için her birinden sonra hedefe yeniden gidilmelidir.
  useEffect(() => {
    if (uretim.hedefAdim !== undefined) dispatch({ type: 'goto', step: uretim.hedefAdim });
  }, [uretim, dispatch]);
  const adimlar = uretim.timeline.steps;
  const son = adimlar.length - 1;
  const adim = adimlar[player.step];
  const anahtar = adimAnahtari(adim?.id ?? '');
  // Uzun adım metni kendi kutusunda kayar. Kutu adımlar arasında aynı kaldığı için kaydırma konumu da kalır;
  // yeni adımın metni ekrana çizilmeden en başa alınır. Düğüm değiştirilmez, aria-live duyurusu bozulmasın.
  useLayoutEffect(() => {
    if (aciklamaKutusu.current) aciklamaKutusu.current.scrollTop = 0;
  }, [player.step]);
  // Sayılar adımın vardığı durumdan okunur; geçiş sırasında ara değerler gösterilmez.
  // deger kod panelinde görünen değişkenlerdir, hesap yalnızca metinlere ve hesap kutusuna girer.
  const yerler = (i: number) => ({ ...states[i]?.['deger'], ...states[i]?.['hesap'] });
  const degerler = states[player.step]?.['deger'] ?? {};
  const doldurulan = yerler(player.step);
  const yazi = metin.adimlar[anahtar];
  const baslik = yazi ? doldur(yazi.baslik, doldurulan, dil) : '';
  const aciklama = yazi ? doldur(yazi.metin, doldurulan, dil) : '';
  const basliklar = adimlar.map((s, i) => {
    const y = metin.adimlar[adimAnahtari(s.id)];
    return y ? doldur(y.baslik, yerler(i), dil) : s.id;
  });
  const kisalar = adimlar.map((s, i) => {
    const y = metin.adimlar[adimAnahtari(s.id)];
    return y ? doldur(y.kisa, yerler(i), dil) : String(i + 1);
  });
  const secilebilir = secilebilirMi(sahne);
  const secimBilgi = secimBilgisi(sahne, frame, secim, ui, dil);
  const cevaplar = sahneCevaplari(sahne, frame, dil);
  const istem = sahneIstemi(sahne, frame, dil);
  const sesler = sahneSesleri(sahne, frame, dil);
  // Değerin en son değiştirildiği adımda etiketler bir önceki çizimdeki yerlerinde kalmaya çalışır, böylece
  // sürüklerken yer değiştirip durmazlar. Sayfa açılınca ve başka adımlarda yerleşim baştan yapılır. Başka bir adıma
  // gidip bu adıma dönülünce saklanan etiketler yeniden kullanılır: bir sonraki değer değişikliğine kadar silinmezler.
  // Değer değişince oynatıcı bir an ilk adıma döner; adım değişince silinselerdi sürüklerken de silinirlerdi.
  const oncekiEtiketler = uretim.onceki?.adim === player.step ? uretim.onceki.etiketler : undefined;

  // Ok tuşları ve boşluk adım değiştirir; sekme kartındaki kutular, sekmeler ve düğmeler kendi işini yapar.
  function tusaBas(e: KeyboardEvent<HTMLElement>) {
    const hedef = e.target as HTMLElement;
    if (hedef !== e.currentTarget && hedef.closest('.sekme-karti, input, textarea, select, a')) return;
    onKeyDown(e);
  }

  function paneliKapat() {
    setPanelAcik(false);
    document.getElementById(`${kimlik}-sekme-${sekme}`)?.focus();
  }

  useEffect(() => {
    if (panelAcik) panel.current?.focus({ preventScroll: true });
  }, [panelAcik]);

  // Panel yalnızca dar düzende açılır. Ekran genişleyince kapanır; yoksa yeniden daralınca kendiliğinden açılırdı.
  useEffect(() => {
    const sorgu = window.matchMedia(ALT_PANEL);
    const degisti = () => {
      if (!sorgu.matches) setPanelAcik(false);
    };
    sorgu.addEventListener('change', degisti);
    return () => sorgu.removeEventListener('change', degisti);
  }, []);

  // Sahnenin altındaki cevap, kayıt notu ve Kendin dene bağlantıları. Geniş ekranda hep açıktır, başlığı gizlidir.
  // Telefonda tek satırlık kapalı bir kutudur; açık dursalar adım kartı sığmazdı. Ekran daralıp genişledikçe kutu
  // yeniden bu varsayılana döner.
  const [ekAcik, setEkAcik] = useState(true);
  useEffect(() => {
    const sorgu = window.matchMedia(ALT_PANEL);
    const ayarla = () => setEkAcik(!sorgu.matches);
    ayarla();
    sorgu.addEventListener('change', ayarla);
    return () => sorgu.removeEventListener('change', ayarla);
  }, []);

  async function konuyuYukle(): Promise<Konu | null> {
    const yukle = konuYukleyicileri[`../../../icerik/${konuKlasoru}/konu.ts`];
    return yukle ? (await yukle()).default : null;
  }

  // Değişen girdileri sınırlara uydurur, adımları yeniden hesaplar ve aynı adımda kalır. Sürükleme, kaydırıcı,
  // yazı kutusu ve ok tuşları hep buradan geçer; sınırın dışına çıkan değer sınırda durur. Konunun modülü
  // yüklenemezse false döner; değer değişmese de, örneğin adıma yuvarlanıp eskisine eşit çıksa da true döner.
  async function uygula(degisen: Readonly<Record<string, number>>): Promise<boolean> {
    const k = konu ?? (await konuyuYukle());
    if (!k) return false;
    const eski = sonGirdi.current;
    const uydurulan = girdiUygula(girdiler, eski, degisen);
    const yeni = k.uyarla ? girdiUygula(girdiler, eski, k.uyarla(eski, uydurulan)) : uydurulan;
    if (girdiler.every((g) => yeni[g.id] === eski[g.id])) return true;
    sonGirdi.current = yeni;
    // Yalnızca değişen girdilerin hatası ve kutusu güncellenir; başka kutudaki hata ve yazılmakta olan metin kalır.
    const degisenler = girdiler.filter((g) => yeni[g.id] !== eski[g.id]);
    setHata((h) => (h && degisenler.some((g) => g.id === h.id) ? null : h));
    setGirdi(yeni);
    setTaslak((t) => ({ ...t, ...Object.fromEntries(degisenler.map((g) => [g.id, String(yeni[g.id])])) }));
    if (sahne.tur === 'labirent') setSecim(null);
    // Ekrandaki etiketler, bu çizimin girdileriyle; bir sonraki çizimde her etiket önceki yuvasında kalmaya çalışır.
    const ekrandaki = sahneEtiketleri(sahne, frame, metin.etiketler, doldurulan, dil, dar, tutamaclar, oncekiEtiketler);
    setUretim({ ...k.uret(yeni), hedefAdim: player.step, onceki: ekrandaki && { adim: player.step, etiketler: ekrandaki } });
    return true;
  }

  // Yazı kutusundaki değer, kutudan çıkınca ya da Enter'a basınca uygulanır; sınırın dışındaysa uyarı çıkar.
  function yaziyiUygula(g: Girdi) {
    const v = Number((taslak[g.id] ?? '').replace(',', '.'));
    if ((taslak[g.id] ?? '').trim() === '' || !Number.isFinite(v) || v < g.min || v > g.max) {
      setHata({ id: g.id, mesaj: doldur(ui.girdiHatasi, { etiket: metin.girdiler[g.id]?.etiket ?? g.id, min: g.min, max: g.max }, dil) });
      return;
    }
    // Değer adıma yuvarlanıp eskisine eşit çıkarsa kutu yine uygulanan değeri göstermeli. Modül yüklenemediyse ya
    // da yüklenirken kutuya yeniden yazıldıysa yazılan metin olduğu gibi kalır.
    const yazilan = taslak[g.id];
    void uygula({ [g.id]: v }).then((uygulandi) => {
      if (uygulandi) setTaslak((t) => (t[g.id] === yazilan ? { ...t, [g.id]: String(sonGirdi.current[g.id]) } : t));
    });
  }

  const aletler = konu?.aletler ?? [];
  const donusum = donusumOf(sahne);
  const aletAdi = (girdiIdleri: readonly string[]) => girdiIdleri.map((id) => metin.girdiler[id]?.etiket ?? id).join(', ');
  const tutamaclar: Tutamac[] = donusum
    ? aletler.flatMap((a) => {
        const yer = tutamacYeri(a, donusum, girdi, frame);
        return yer ? [{ ...yer, id: a.id, ad: aletAdi(a.girdiler), yon: a.yon }] : [];
      })
    : [];
  const seciliGirdiler = new Set(aletler.find((a) => a.id === aletSecim)?.girdiler ?? []);

  // Sürüklenmeyen parça seçilince değeri yazılmaya hazır gelir: telefonda panel açılır, yazı kutusuna odaklanılır.
  const odaklanacak = useRef<string | null>(null);
  function aletiSec(id: string) {
    setAletSecim(id);
    setSekme('dene');
    const a = aletler.find((x) => x.id === id);
    if (a?.yon === 'yok') {
      if (altPanelMi()) setPanelAcik(true);
      odaklanacak.current = a.girdiler[0] ?? null;
    }
  }

  useEffect(() => {
    if (!odaklanacak.current || sekme !== 'dene') return;
    const kutu = document.getElementById(`${kimlik}-${odaklanacak.current}`) as HTMLInputElement | null;
    odaklanacak.current = null;
    kutu?.focus();
    kutu?.select();
  });

  function aletiTasi(id: string, n: { x: number; y: number }) {
    const a = aletler.find((x) => x.id === id);
    if (a) void uygula(a.tasi(n, sonGirdi.current, frame));
  }

  const kalemler = konu?.kalemler ?? [];
  // Tek kalemi olan konuda kalem seçilmez, hep o kalem kullanılır. Seçilebilir parçası olmayan sahnede bilgi
  // kalemi yoktur: kalem seçilmediyse ilk kalem kullanılır, örneğin rakam çizerken Çiz.
  const etkinKalem = kalemler.length === 1 ? (kalemler[0] ?? null) : kalem === null && !secilebilir ? (kalemler[0] ?? null) : kalem;
  function boya(hedef: string) {
    if (konu?.boya && etkinKalem) void uygula(konu.boya(hedef, etkinKalem, sonGirdi.current));
  }

  // Ok tuşları girdileri birer adım değiştirir: iki girdili parçada sağ ve sol birinciyi, yukarı ve aşağı ikinciyi.
  function aletiKaydir(id: string, dx: number, dy: number) {
    const a = aletler.find((x) => x.id === id);
    if (!a) return;
    const degisen: Record<string, number> = {};
    const [g0, g1] = a.girdiler.map((gid) => girdiler.find((g) => g.id === gid));
    const simdi = sonGirdi.current;
    if (a.yon === 'xy' && g1) {
      if (g0 && dx) degisen[g0.id] = (simdi[g0.id] ?? 0) + dx * g0.adim;
      if (g1 && dy) degisen[g1.id] = (simdi[g1.id] ?? 0) + dy * g1.adim;
    } else if (g0) degisen[g0.id] = (simdi[g0.id] ?? 0) + (a.yon === 'x' ? dx || dy : dy || dx) * g0.adim;
    void uygula(degisen);
  }

  // Sahnede seçilen parçanın satırı panelde görünür alana gelir.
  useEffect(() => {
    if (!aletSecim || sekme !== 'dene') return;
    const ilk = aletler.find((a) => a.id === aletSecim)?.girdiler[0];
    if (ilk) satirlar.current[ilk]?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aletSecim, sekme]);

  const sekmeAdi: Record<Sekme, string> = {
    kod: ui.kod,
    hesap: ui.hesap,
    dene: ui.kendinDene,
    cozum: ui.cozumluSoru,
    sina: ui.kendiniSina,
    kaynak: ui.kaynaklar,
  };

  function sekmeTusu(e: KeyboardEvent<HTMLButtonElement>, s: Sekme) {
    const i = SEKMELER.indexOf(s);
    const yon = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!yon) return;
    e.preventDefault();
    const yeni = SEKMELER[(i + yon + SEKMELER.length) % SEKMELER.length] ?? 'kod';
    // Ok tuşu yalnızca sekmeyi değiştirir; odak yeni sekmede kalır ki ok tuşlarıyla gezmek sürsün. Paneli dar düzende
    // tıklama ya da Enter açar.
    setSekme(yeni);
    document.getElementById(`${kimlik}-sekme-${yeni}`)?.focus();
  }

  const sonrakiKonu = props.sonraki;
  // Kalemler, tutamaçlar ve dokunulan parçalar konunun modülü yüklenince bağlanır; data-hazir, oynatıcının bu andan
  // sonra tam çalıştığını gösterir. Modül hidrasyondan sonra çalışan bir efektte yüklendiği için işaret geldiğinde
  // React hidrasyonu bitirmiş, uyuşmazlık varsa hatasını da bildirmiş olur. Uçtan uca testler sayfayı bu işareti
  // bekleyerek açar; görünüşe etkisi yoktur.
  return (
    <section
      className="masa"
      data-hazir={konu ? '' : undefined}
      tabIndex={0}
      onKeyDown={tusaBas}
      aria-label={sahneBasligi}
      aria-keyshortcuts="ArrowLeft ArrowRight Space"
    >
      <div className="orta">
        <header className="konu-ust">
          <p className="levha-no">
            <span>{ui.levhaKisa}</span>
            <b>{ust.levha}</b>
          </p>
          <div className="konu-adi">
            <p className="gizli">{ust.sira}</p>
            <h1>{ust.baslik}</h1>
            {ust.terim && (
              <p className="terim" lang="en">
                {ust.terim}
              </p>
            )}
          </div>
          <p className="kunye">
            {ust.kunye.map((k, i) => (
              <span key={k}>
                {k}
                {i < ust.kunye.length - 1 ? ', ' : ''}
              </span>
            ))}
          </p>
        </header>

        <div className="masa-sahne" ref={sahneKutusu}>
          <div className="levha">
            <div className="ic">
              <Sahne
                sahne={sahne}
                frame={frame}
                baslik={baslik}
                etiketler={metin.etiketler}
                degerler={doldurulan}
                dil={dil}
                dar={dar}
                tutamaclar={tutamaclar}
                onceki={oncekiEtiketler}
                secim={secim}
                onSec={secilebilir ? setSecim : undefined}
                kalem={etkinKalem}
                onBoya={boya}
              />
              {donusum && tutamaclar.length > 0 && (
                <Tutamaclar
                  donusum={donusum}
                  tutamaclar={tutamaclar}
                  secili={aletSecim}
                  dar={dar}
                  onSec={aletiSec}
                  onSurukle={aletiTasi}
                  onTus={aletiKaydir}
                />
              )}
            </div>
            {/* Çerçeve çentikleri: haritanın kenarındaki ölçü işaretleri */}
            <span className="centik centik-ust" aria-hidden="true" />
            <span className="centik centik-sol" aria-hidden="true" />
          </div>
        </div>

        <div className="rota-satiri">
          <button type="button" className="oynat" onClick={() => dispatch({ type: 'toggle' })} aria-pressed={player.playing}>
            <span className={player.playing ? 'oynat-simge durdur' : 'oynat-simge'} aria-hidden="true" />
            {player.playing ? ui.durdur : ui.oynat}
          </button>
          <AdimCizgisi player={player} dispatch={dispatch} basliklar={basliklar} kisalar={kisalar} ui={ui} />
        </div>
        {sesler.map((s) => (
          <figure key={s.src} className="ses-calar">
            <figcaption>{s.baslik}</figcaption>
            <audio controls preload="none" src={s.src} />
          </figure>
        ))}
        {(cevaplar.length > 0 || istem) && (
          <details className="sahne-ekleri" open={ekAcik} onToggle={(e) => setEkAcik(e.currentTarget.open)}>
            <summary>{cevaplar.length > 0 ? (istem?.metin ? ui.ekCevapDene : ui.ekCevap) : istem?.metin ? ui.ekDene : ui.ekNot}</summary>
            {cevaplar.length > 0 && (
              <details className="cevap-tamami">
                <summary>{ui.cevapTamami}</summary>
                {cevaplar.map((c) => (
                  <div key={c.baslik} className="cevap-metni">
                    {cevaplar.length > 1 && <p className="cevap-basligi">{c.baslik}</p>}
                    <pre>{c.metin}</pre>
                  </div>
                ))}
              </details>
            )}
            {istem && <IstemDugmeleri istem={istem.metin} not={istem.not} ui={ui} />}
          </details>
        )}
        <span className="gizli">{ui.klavye}</span>
      </div>

      <div className="sag">
        <section className="adim-karti" aria-labelledby={`${kimlik}-adim`}>
          <p className="adim-sayaci">
            {doldur(ui.adimSayaci, { n: player.step + 1, toplam: adimlar.length })}
            <span className="adim-kisa"> {kisalar[player.step]}</span>
          </p>
          <h2 id={`${kimlik}-adim`}>{baslik}</h2>
          <p className="aciklama" aria-live="polite" ref={aciklamaKutusu}>
            {aciklama}
          </p>
          {uretim.uyari && metin.uyarilar[uretim.uyari] && (
            <p className="uyari" role="status">
              {doldur(metin.uyarilar[uretim.uyari], doldurulan, dil)}
            </p>
          )}
          {(secilebilir || kalemler.length > 1) && (
            <div className="secim-kutusu" aria-live="polite">
              {kalemler.length > 1 && (
                <div className="kalemler" role="group" aria-label={ui.kalem}>
                  {[...(secilebilir ? [null] : []), ...kalemler].map((k) => (
                    <button
                      key={k ?? 'bilgi'}
                      type="button"
                      className={etkinKalem === k ? 'kalem secili' : 'kalem'}
                      aria-pressed={etkinKalem === k}
                      onClick={() => {
                        setKalem(k);
                        setSecim(null);
                      }}
                    >
                      {ui.kalemler[(k ?? 'bilgi') as keyof typeof ui.kalemler] ?? k}
                    </button>
                  ))}
                </div>
              )}
              {secilebilir && secimBilgi && !kalem && (
                <>
                  <div className="secim-ust">
                    <span className="secim-etiketi">{ui.secim}</span>
                    <button type="button" className="secim-kapat" onClick={() => setSecim(null)} aria-label={ui.kapat}>
                      ×
                    </button>
                  </div>
                  <p className="secim-basligi">{secimBilgi.baslik}</p>
                  <ul>
                    {secimBilgi.satirlar.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <div className="adim-dugmeleri">
            <button type="button" className="geri" onClick={() => dispatch({ type: 'prev' })} disabled={player.step === 0}>
              {ui.geri}
            </button>
            {player.step < son ? (
              <button
                type="button"
                className="ileri"
                onClick={() => dispatch({ type: 'next' })}
                aria-label={`${ui.siradaki}: ${basliklar[player.step + 1] ?? ''}`}
              >
                <span>{ui.siradaki}</span>
                <small>{kisalar[player.step + 1]}</small>
              </button>
            ) : sonrakiKonu?.var ? (
              <a className="ileri dugme" href={sonrakiKonu.adres}>
                <span>{ui.siradakiKonu}</span>
                <small>{sonrakiKonu.ad}</small>
              </a>
            ) : (
              <button type="button" className="ileri" disabled>
                <span>{sonrakiKonu ? ui.siradakiKonu : ui.sonAdim}</span>
                {sonrakiKonu && <small>{`${sonrakiKonu.ad}, ${ui.yakinda}`}</small>}
              </button>
            )}
          </div>
        </section>

        <section
          className={panelAcik ? 'sekme-karti acik' : 'sekme-karti'}
          aria-label={ui.panel}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && panelAcik) paneliKapat();
          }}
        >
          <div className="sekme-ust">
            <div role="tablist" aria-label={ui.panel} className="sekme-satiri">
              {SEKMELER.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  id={`${kimlik}-sekme-${s}`}
                  aria-selected={sekme === s}
                  aria-controls={`${kimlik}-panel`}
                  tabIndex={sekme === s ? 0 : -1}
                  onClick={() => {
                    setSekme(s);
                    if (altPanelMi()) setPanelAcik(true);
                  }}
                  onKeyDown={(e) => sekmeTusu(e, s)}
                  title={sekmeAdi[s]}
                >
                  {ui.sekmeKisa[s]}
                </button>
              ))}
            </div>
            <button type="button" className="sekme-kapat" onClick={paneliKapat} aria-label={ui.kapat}>
              ×
            </button>
          </div>
          <div className="panel-govde" role="tabpanel" id={`${kimlik}-panel`} aria-labelledby={`${kimlik}-sekme-${sekme}`} tabIndex={-1} ref={panel}>
            {sekme === 'kod' && <KodPaneli kod={kod} girdi={girdi} anahtar={anahtar} degerler={degerler} colab={colab} ui={ui} dil={dil} />}
            {sekme === 'hesap' &&
              metin.hesap.map((satir, i) => (
                <p key={i} className="hesap-satiri">
                  {doldur(satir, doldurulan, dil)}
                </p>
              ))}
            {sekme === 'dene' && (
              <div className="kendin-dene">
                <p className="dene-ipucu">{metin.dene ?? (kalemler.length > 1 ? ui.kalemIpucu : aletler.length > 0 ? ui.aletIpucu : ui.deneIpucu)}</p>
                {girdiler.filter((g) => !g.gizli).map((g) => {
                  const m = metin.girdiler[g.id];
                  const deger = taslak[g.id] ?? '';
                  const alet = aletler.find((a) => a.girdiler.includes(g.id));
                  return (
                    <div
                      key={g.id}
                      className={seciliGirdiler.has(g.id) ? 'girdi secili' : 'girdi'}
                      ref={(el) => {
                        satirlar.current[g.id] = el;
                      }}
                    >
                      <label htmlFor={`${kimlik}-${g.id}`}>{m?.etiket ?? g.id}</label>
                      <div className="girdi-satiri">
                        <input
                          type="range"
                          min={g.min}
                          max={g.max}
                          step={g.adim}
                          value={girdi[g.id] ?? g.varsayilan}
                          aria-hidden="true"
                          tabIndex={-1}
                          onChange={(e) => void uygula({ [g.id]: Number(e.target.value) })}
                          onPointerDown={() => setAletSecim(alet?.id ?? null)}
                        />
                        <input
                          id={`${kimlik}-${g.id}`}
                          type="text"
                          inputMode="decimal"
                          value={deger}
                          aria-describedby={hata?.id === g.id ? `${kimlik}-${g.id}-ipucu ${kimlik}-hata` : `${kimlik}-${g.id}-ipucu`}
                          aria-invalid={hata?.id === g.id}
                          onFocus={() => setAletSecim(alet?.id ?? null)}
                          onChange={(e) => {
                            setTaslak({ ...taslak, [g.id]: e.target.value });
                            setHata((h) => (h?.id === g.id ? null : h));
                          }}
                          onBlur={() => yaziyiUygula(g)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') yaziyiUygula(g);
                            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              void uygula({ [g.id]: (sonGirdi.current[g.id] ?? g.varsayilan) + (e.key === 'ArrowUp' ? g.adim : -g.adim) });
                            }
                          }}
                        />
                      </div>
                      <p id={`${kimlik}-${g.id}-ipucu`} className="ipucu">
                        {m?.ipucu}
                      </p>
                    </div>
                  );
                })}
                {hata && (
                  <p id={`${kimlik}-hata`} className="hata" role="alert">
                    {hata.mesaj}
                  </p>
                )}
                <div className="dene-dugmeleri">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: 'goto', step: 0 });
                      dispatch({ type: 'play' });
                    }}
                  >
                    {ui.yeniden}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAletSecim(null);
                      // Varsayılana dönüş bütün kutuları ve hatayı da temizler, değeri zaten varsayılan olanları da.
                      void uygula(Object.fromEntries(girdiler.map((g) => [g.id, g.varsayilan]))).then((uygulandi) => {
                        if (!uygulandi) return;
                        setHata(null);
                        setTaslak(Object.fromEntries(girdiler.map((g) => [g.id, String(sonGirdi.current[g.id])])));
                      });
                    }}
                  >
                    {ui.varsayilan}
                  </button>
                </div>
              </div>
            )}
            {sekme === 'cozum' && (
              <CozumluSoru soru={props.cozumluSoru.soru} adimlar={props.cozumluSoru.adimlar} cevap={props.cozumluSoru.cevap} dil={dil} />
            )}
            {sekme === 'sina' && <KendiniSina sorular={props.sorular} dil={dil} />}
            {sekme === 'kaynak' && (
              <div className="kaynak-paneli">
                {props.onKosul.length > 0 && (
                  <>
                    <h3>{ui.oncekiBil}</h3>
                    <ul className="ilgili-liste">
                      {props.onKosul.map((b) => (
                        <li key={b.adres}>{b.var ? <a href={b.adres}>{b.ad}</a> : <span>{b.ad}</span>}</li>
                      ))}
                    </ul>
                  </>
                )}
                <h3>{ui.kitaptaNerede}</h3>
                <ul className="kaynaklar">
                  {props.kaynaklar.map((k, i) => (
                    <li key={i}>
                      {k.eser}
                      {k.bolum && <>, {doldur(ui.bolum, { bolum: k.bolum })}</>}: <span lang="en">{k.baslik}</span>
                    </li>
                  ))}
                </ul>
                {props.yardim.length > 0 && (
                  <>
                    <h3>{ui.urundeNasil}</h3>
                    <ul className="kaynaklar">
                      {props.yardim.map((y) => (
                        <li key={y.adres}>
                          <a href={y.adres} target="_blank" rel="noopener noreferrer">
                            {y.urun}: <span lang="en">{y.baslik}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {(props.onceki || props.sonraki) && (
                  <p className="kaynak-gezinme">
                    {props.onceki && (props.onceki.var ? <a href={props.onceki.adres}>← {props.onceki.ad}</a> : <span>← {props.onceki.ad}</span>)}
                    {props.sonraki && (props.sonraki.var ? <a href={props.sonraki.adres}>{props.sonraki.ad} →</a> : <span>{props.sonraki.ad} →</span>)}
                  </p>
                )}
                {props.ilgili.length > 0 && (
                  <>
                    <h3>{ui.ilgili}</h3>
                    <ul className="ilgili-liste">
                      {props.ilgili.map((b) => (
                        <li key={b.adres}>{b.var ? <a href={b.adres}>{b.ad}</a> : <span>{b.ad}</span>}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
        {panelAcik && <div className="sekme-perdesi" onClick={paneliKapat} aria-hidden="true" />}
      </div>
    </section>
  );
}
