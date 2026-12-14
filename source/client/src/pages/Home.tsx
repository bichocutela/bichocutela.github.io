import {useDynamicPages,type DynamicPage} from "@/lib/dynamicPages";
import { GraduationCap } from "lucide-react";
import { useTraining } from "@/hooks/useTraining";
import ProductThumbnail from "@/components/ProductThumbnail";
import OfferImage from "@/components/OfferImage";
import { BookOpen } from "lucide-react";
import NotificationSettings from "@/components/NotificationSettings";
import { listenForegroundNotifications } from "@/lib/notifications";
import "./EncartesModal.css";
import { MapPin } from "lucide-react";
import { useLauncherIcon, useNrdBanners, usePwaVisibility } from "@/contexts/PwaContext";
import { launcherIconAssets } from "@/lib/launcherIconAssets";
import { bannerTransform, heroBanner } from "@/lib/nrdBanners";
import { useBannerImage } from "@/hooks/useBannerImage";
import { useLocation } from "wouter";
/** Catálogo em Movimento: wayfinding de varejo, foco na consulta e contraste garantido. */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Apple,
  Bell,
  SlidersHorizontal,
  ChevronDown,
  Check,
  ChevronRight,
  Download,
  Heart,
  Menu,
  Mic,
  Monitor,
  Search,
  Settings2,
  Smartphone,
  Sparkles,
  Tags,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useNrdCatalog } from "@/hooks/useNrdData";
import { copyCardAsImage } from "@/lib/copyCardImage";
import {
  notificationTypeLabel,
  listNotificationHistory,
  markAllNotificationsRead,
  markNotificationRead,
  type NrdNotification,
} from "@/lib/notificationHistory";
import {
  normalizeSearch,
  type Product,
  type ThemeKey,
} from "@/lib/nrd";

const DynamicPageModal = lazy(() => import("@/pages/DynamicPageModal"));
const TrainingModal = lazy(() => import("@/pages/TrainingModal"));
const EncartesModal = lazy(() => import("@/pages/EncartesModal"));
const StoresModal = lazy(() => import("@/pages/StoresModal"));
const PromotionsModal = lazy(() => import("@/pages/PromotionsModal"));

const scanIllustrationUrl = "/manus-storage/nrd-pwa-barcode-backdrop_5b26df06.png";
const installIllustrationUrl = "/manus-storage/nrd-pwa-install-illustration_6f898920.png";
const iphonePwaUrl = "https://bichocutela.github.io";
const androidApkUrl = "https://github.com/bichocutela/NRDLOJAS-v2/releases/latest/download/app-release.apk";

const officialThemeBanners: Record<ThemeKey, string> = {
  multicolor: "/manus-storage/nrd-banner-multicolor-original_62abf744.jpg",
  red: "/manus-storage/nrd-banner-red-full-hands_93f51f56.png",
  orange: "/manus-storage/nrd-banner-orange-full-hands_8221a329.png",
  gold: "/manus-storage/nrd-banner-gold-enhanced_f46dd112.png",
  green: "/manus-storage/nrd-banner-green-enhanced_253c061f.png",
  blue: "/manus-storage/nrd-banner-blue-full-hands_b3eb3b5d.png",
  glass: "/manus-storage/nrd-banner-multicolor-original_62abf744.jpg",
  expressive: "",
};

const themeOptions: { key: ThemeKey; label: string; color: string }[] = [
  { key: "multicolor", label: "Multicolorido", color: "#23834A" },
  { key: "red", label: "Vermelho", color: "#C23831" },
  { key: "orange", label: "Laranja", color: "#D87822" },
  { key: "gold", label: "Dourado", color: "#A88018" },
  { key: "green", label: "Verde", color: "#23834A" },
  { key: "blue", label: "Azul", color: "#1F6BB5" },
  { key: "glass", label: "Glass Soft", color: "#6F8794" },
  { key: "expressive", label: "Glass Expressivo", color: "#6254AE" },
];

type LocalPreferences = {
  theme: ThemeKey;
  themeChosen?: boolean;
  mode: "system" | "light" | "dark";
  fontScale: "small" | "default" | "large";
};

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

const initialPreferences: LocalPreferences = {
  theme: "multicolor",
  mode: "system",
  fontScale: "default",
};

function useStoredState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue] as const;
}

function categoryColor(index: number) {
  return ["#C23831", "#A88018", "#D87822", "#23834A", "#1F6BB5", "#7655AA"][index % 6];
}

function formatTime(value?: number) {
  if (!value) return "Catálogo compartilhado";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(value);
}

export default function Home() {
  const categoryStripRef = useRef<HTMLDivElement>(null);
  const pwa = usePwaVisibility();
  const [, goTo] = useLocation();
  const { products, settings, categories, catalogReady, error } = useNrdCatalog();
  const [preferences, setPreferences] = useStoredState<LocalPreferences>("nrd-pwa-preferences-v2", initialPreferences);
  const [favorites, setFavorites] = useStoredState<string[]>("nrd-pwa-favorites", []);
  const [history, setHistory] = useStoredState<string[]>("nrd-pwa-history", []);
  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const publishedPages = useDynamicPages();
  const [selectedPage,setSelectedPage] = useState<number|null>(null);
  const trainingConfig = useTraining();
  const [trainingOpen,setTrainingOpen] = useState(false);
  const [initialTrainingId,setInitialTrainingId] = useState<string|undefined>();
  const [encartesOpen, setEncartesOpen] = useState(false);
  const [initialEncarteId, setInitialEncarteId] = useState<number | undefined>();
  const [storesOpen, setStoresOpen] = useState(false);
  const [promotionsOpen, setPromotionsOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [qrPlatform, setQrPlatform] = useState<"iphone" | "android" | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NrdNotification[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.has("treinamento")) {setInitialTrainingId(query.get("treinamento") || undefined);setTrainingOpen(true);}
    if (query.has("encarte")) { setInitialEncarteId(Number(query.get("encarte")) || undefined); setEncartesOpen(true); }
    if (query.has("promocoes")) setPromotionsOpen(true);
  }, []);
  async function refreshNotifications() {
    try {
      setNotifications(await listNotificationHistory());
    } catch {
      setNotifications([]);
    }
  }

  useEffect(() => {
    void refreshNotifications();
    const update = () => void refreshNotifications();
    const stopMessages = listenForegroundNotifications();
    window.addEventListener("nrd-notification-history-updated", update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    navigator.serviceWorker?.addEventListener("message", update);
    return () => {
      stopMessages();
      window.removeEventListener("nrd-notification-history-updated", update);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      navigator.serviceWorker?.removeEventListener("message", update);
    };
  }, []);

  const [isDesktop, setDesktop] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const followsMaster = isDesktop && !preferences.themeChosen && preferences.theme === "multicolor";
  const effectiveTheme = followsMaster ? pwa.remoteTheme ?? preferences.theme : preferences.theme;
  const bannerState = useNrdBanners(effectiveTheme);
  const activeBackground = heroBanner(bannerState.settings, effectiveTheme, bannerState.today);
  const remoteHeroImage = useBannerImage(activeBackground?.url);
  const heroImage = officialThemeBanners[effectiveTheme];
  const accent = themeOptions.find((item) => item.key === effectiveTheme)?.color ?? "#23834A";
  const activeCategories = categories.filter((item) => item.isActive);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("nrd-glass-soft-active", effectiveTheme === "glass");
    root.dataset.nrdTheme = effectiveTheme;
    root.style.setProperty("--nrd-theme-accent", accent);
    return () => {
      root.classList.remove("nrd-glass-soft-active");
      delete root.dataset.nrdTheme;
      root.style.removeProperty("--nrd-theme-accent");
    };
  }, [effectiveTheme, accent]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const productCode = params.get("product");
    if (!productCode || !products.length) return;
    const product = products.find((entry) => entry.code === productCode);
    if (product) {
      setSelectedProduct(product);
      setQuery(product.code);
    }
  }, [products]);

  const results = useMemo(() => {
    const normalized = normalizeSearch(query);
    if (!normalized) return [];
    return products
      .filter((product) => {
        const searchable = `${product.name} ${product.searchName} ${product.code} ${product.category}`;
        return normalizeSearch(searchable).includes(normalized);
      })
      .slice(0, 120);
  }, [products, query]);

  const recentProducts = useMemo(
    () => [...products].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0)).slice(0, 10),
    [products],
  );
  const favoriteProducts = useMemo(() => products.filter((product) => favorites.includes(product.code)), [favorites, products]);
  const historyProducts = useMemo(
    () => history.map((code) => products.find((product) => product.code === code)).filter((item): item is Product => Boolean(item)),
    [history, products],
  );
  const categoryProducts = useMemo(
    () => selectedCategory ? products.filter((product) => product.category === selectedCategory).slice(0, 120) : [],
    [products, selectedCategory],
  );

  function openProduct(product: Product) {
    setSelectedProduct(product);
    setHistory((current) => [product.code, ...current.filter((code) => code !== product.code)].slice(0, 20));
  }

  function toggleFavorite(code: string) {
    setFavorites((current) => current.includes(code) ? current.filter((item) => item !== code) : [code, ...current]);
  }

  async function openNotification(notification: NrdNotification) {
    await markNotificationRead(notification.id);
    if (notification.type === "NEW_TRAINING") {const url=new URL(notification.url,window.location.origin);setInitialTrainingId(url.searchParams.get("treinamento")||undefined);setTrainingOpen(true);setNotificationsOpen(false);return;}
    if (notification.type === "NEW_ENCARTE") { const url = new URL(notification.url, window.location.origin);setInitialEncarteId(Number(url.searchParams.get("encarte")) || undefined);setEncartesOpen(true);setNotificationsOpen(false);return; }
    if (["PROMOTION_UPDATED","PROMOTIONS_UPDATED"].includes(notification.type)) {setPromotionsOpen(true);setNotificationsOpen(false);return; }
    await refreshNotifications();
    const notificationTarget = normalizeSearch(notification.body);
    const product = products.find((item) => item.code === notification.productCode)
      ?? products.find((item) => item.code === notification.body.trim())
      ?? products.find((item) => normalizeSearch(item.name) === notificationTarget)
      ?? products.find((item) => normalizeSearch(item.name).includes(notificationTarget));
    if (product) {
      openProduct(product);
      setNotificationsOpen(false);
    } else if (notification.url) {
      window.location.assign(notification.url);
    } else {
      toast.message("A notificação foi marcada como lida.");
    }
  }

  async function readAllNotifications() {
    await markAllNotificationsRead();
    await refreshNotifications();
  }

  async function startVoiceSearch() {
    const speechWindow = window as Window & typeof globalThis & {
      SpeechRecognition?: BrowserSpeechRecognitionConstructor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("A busca por voz não é suportada neste navegador.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "pt-BR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => setQuery(event.results[0]?.[0]?.transcript ?? "");
    recognition.onerror = () => toast.error("Não foi possível concluir a busca por voz.");
    recognition.start();
  }

  async function installPwa() {
    if (installPrompt && "prompt" in installPrompt) {
      const event = installPrompt as Event & { prompt: () => Promise<void> };
      await event.prompt();
      setInstallPrompt(null);
      setInstallOpen(false);
      return;
    }
    toast.message("No iPhone, abra o menu Compartilhar e escolha “Adicionar à Tela de Início”.");
  }

  const pageStyle = {
    "--accent": accent,
    "--hero-image": `url("${heroImage}")`,
    "--font-multiplier": preferences.fontScale === "small" ? "0.92" : preferences.fontScale === "large" ? "1.08" : "1",
  } as React.CSSProperties;

  return (
    <main className="nrd-app" style={pageStyle}>
      <header className={`nrd-hero${remoteHeroImage ? " nrd-hero--remote" : ""}`} aria-label={`Banner do tema ${effectiveTheme}`}>
        {activeBackground && remoteHeroImage && <img className="nrd-hero__remote-image" src={remoteHeroImage} referrerPolicy="no-referrer" alt="" style={{ transform: bannerTransform(activeBackground) }} />}
        <div className="nrd-hero__content">
          <button className="nrd-icon-button" onClick={() => setDrawerOpen(true)} aria-label="Abrir menu">
            <Menu size={22} />
          </button>
          <button className="nrd-icon-button nrd-notification-button" onClick={() => { void refreshNotifications(); setNotificationsOpen(true); }} aria-label="Abrir notificações">
            <Bell size={21} />{notifications.filter((item) => !item.read).length > 0 && <span>{notifications.filter((item) => !item.read).length}</span>}
          </button>
        </div>
      </header>

      <section className="nrd-search-panel" aria-label="Pesquisar catálogo">
        <label className="nrd-search-field">
          <Search size={20} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar produto..."
            aria-label="Pesquisar produto por nome ou código"
          />
          {query ? <button onClick={() => setQuery("")} aria-label="Limpar busca"><X size={19} /></button> : <button onClick={startVoiceSearch} aria-label="Pesquisar por voz"><Mic size={19} /></button>}
        </label>
        <button className="nrd-search-action" type="button" onClick={() => document.querySelector<HTMLInputElement>(".nrd-search-field input")?.focus()}>
          <Search size={19} /> Pesquisar
        </button>
        {(!pwa.priceKnown || pwa.priceConsultation) && <a className="nrd-desktop-price-link" href="/consultar-produtos" onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goTo("/consultar-produtos"); } }}><Search size={16} /> Consultar Preços</a>}
        <p><Sparkles size={15} /> {error && !products.length ? "Catálogo indisponível no momento" : catalogReady ? `${products.length.toLocaleString("pt-BR")} produtos disponíveis` : "Atualizando catálogo compartilhado"}</p>
      </section>

      <section className="nrd-content">
        {error && <p className="nrd-status nrd-status--warning">{error}</p>}
        {!catalogReady && <p className="nrd-status">Carregando catálogo...</p>}

        {query ? (
          <section aria-labelledby="search-results-title" className="nrd-section">
            <SectionHeading eyebrow="Consulta" title={results.length ? `${results.length} resultado${results.length === 1 ? "" : "s"}` : "Nenhum produto encontrado"} />
            {results.length ? <ProductList products={results} favorites={favorites} onOpen={openProduct} onFavorite={toggleFavorite} /> : <EmptySearch onReset={() => setQuery("")} />}
          </section>
        ) : (
          <>
            {settings.showCategories && <section aria-labelledby="categories-title" className="nrd-section">
              <SectionHeading eyebrow="Catálogo oficial" title="Encontre sem perder tempo" trailing={catalogReady && (!error || products.length > 0) ? `${products.length.toLocaleString("pt-BR")} itens` : undefined} />
              <div
                ref={categoryStripRef}
                className="nrd-category-strip"
                onTouchStart={(event) => {
                  const strip = categoryStripRef.current;
                  if (strip) strip.dataset.touchX = String(event.touches[0]?.clientX ?? 0);
                }}
                onTouchMove={(event) => {
                  const strip = categoryStripRef.current;
                  const touch = event.touches[0];
                  if (!strip || !touch) return;
                  const previousX = Number(strip.dataset.touchX ?? touch.clientX);
                  strip.scrollLeft += previousX - touch.clientX;
                  strip.dataset.touchX = String(touch.clientX);
                }}
                onTouchEnd={() => {
                  if (categoryStripRef.current) delete categoryStripRef.current.dataset.touchX;
                }}
              >
                {activeCategories.map((category, index) => (
                  <button key={category.id} onClick={() => setSelectedCategory(category.name)} className="nrd-category" style={{ "--sector": categoryColor(index) } as React.CSSProperties}>
                    <span />{category.name}
                  </button>
                ))}
              </div>
            </section>}

            {settings.showMostUsed && historyProducts.length > 0 && <section className="nrd-section">
              <SectionHeading eyebrow="Consulta pessoal" title="Acessados recentemente" trailing="No seu dispositivo" />
              <ProductList products={historyProducts.slice(0, settings.mostUsedLimit)} favorites={favorites} onOpen={openProduct} onFavorite={toggleFavorite} compact />
            </section>}

            <section className="nrd-section">
              <SectionHeading eyebrow="Catálogo compartilhado" title="Adicionados recentemente" trailing="Últimos 10" />
              {recentProducts.length ? <ProductList products={recentProducts} favorites={favorites} onOpen={openProduct} onFavorite={toggleFavorite} /> : <p className="nrd-status">Ainda não há produtos disponíveis para exibir.</p>}
            </section>

            {settings.showFavorites && favoriteProducts.length > 0 && <section className="nrd-section">
              <SectionHeading eyebrow="Consulta pessoal" title="Meus favoritos" trailing={`${favoriteProducts.length} salvo${favoriteProducts.length === 1 ? "" : "s"}`} />
              <ProductList products={favoriteProducts} favorites={favorites} onOpen={openProduct} onFavorite={toggleFavorite} />
            </section>}
          </>
        )}
      </section>

      <section className="nrd-feature-band">
        <img src={scanIllustrationUrl} alt="Ilustração abstrata de consulta em gôndola" />
        <div>
          <p>Busca rápida</p>
          <h2>Nome, categoria ou código. Sem cadastro paralelo.</h2>
          <span>O PWA consulta o catálogo compartilhado que o Android também utiliza.</span>
        </div>
      </section>

      <footer className="nrd-footer">
        <button onClick={() => setInstallOpen(true)}><Smartphone size={17} /> Instalar NRD Códigos</button>
        <span>Fonte editável e catálogo em evolução.</span>
      </footer>

      {drawerOpen && <NavigationDrawer
        categories={activeCategories}
        onClose={() => setDrawerOpen(false)}
        onOpenCategory={(category) => { setSelectedCategory(category); setDrawerOpen(false); }}
        publishedPages={publishedPages}
        onOpenPage={(id:number)=>{setSelectedPage(id);setDrawerOpen(false);}}
        showTraining={!!trainingConfig}
        onOpenTraining={() => {setTrainingOpen(true);setDrawerOpen(false);}}
        onOpenEncartes={() => { setInitialEncarteId(undefined); setEncartesOpen(true); setDrawerOpen(false); }}
        onOpenStores={() => { setStoresOpen(true); setDrawerOpen(false); }}
        onOpenPromotions={() => { setPromotionsOpen(true); setDrawerOpen(false); }}
        onOpenSettings={() => { setSettingsOpen(true); setDrawerOpen(false); }}
        onInstallIphone={() => { setQrPlatform("iphone"); setDrawerOpen(false); }}
        onInstallAndroid={() => { setQrPlatform("android"); setDrawerOpen(false); }}
      />}

      {selectedCategory && <ProductModal title={selectedCategory} products={categoryProducts} favorites={favorites} onClose={() => setSelectedCategory(null)} onOpen={openProduct} onFavorite={toggleFavorite} />}
      {selectedProduct && <ProductDetail product={selectedProduct} favorite={favorites.includes(selectedProduct.code)} onClose={() => setSelectedProduct(null)} onFavorite={toggleFavorite} />}
      {settingsOpen && <PreferencesModal preferences={preferences} onChange={setPreferences} onClose={() => setSettingsOpen(false)} />}
      {installOpen && <InstallModal onInstall={installPwa} onClose={() => setInstallOpen(false)} />}
      {qrPlatform && <QrInstallModal platform={qrPlatform} onInstallPwa={installPwa} onClose={() => setQrPlatform(null)} />}
      {notificationsOpen && <NotificationsModal notifications={notifications} onOpen={openNotification} onReadAll={readAllNotifications} onClose={() => setNotificationsOpen(false)} />}
      {selectedPage !== null && publishedPages.find(p=>p.id===selectedPage) && <Suspense fallback={null}><DynamicPageModal page={publishedPages.find(p=>p.id===selectedPage)!} onClose={()=>setSelectedPage(null)}/></Suspense>}
      {trainingOpen && trainingConfig && <Suspense fallback={null}><TrainingModal key={trainingConfig.revision} config={trainingConfig} initialId={initialTrainingId} onClose={()=>setTrainingOpen(false)}/></Suspense>}
      {encartesOpen && <Suspense fallback={null}><EncartesModal initialId={initialEncarteId} onClose={() => setEncartesOpen(false)} /></Suspense>}
      {storesOpen && <Suspense fallback={null}><StoresModal onClose={() => setStoresOpen(false)} /></Suspense>}
      {promotionsOpen && pwa.promotions && <Suspense fallback={null}><PromotionsModal onClose={() => setPromotionsOpen(false)} /></Suspense>}
    </main>
  );
}

function SectionHeading({ eyebrow, title, trailing }: { eyebrow: string; title: string; trailing?: string }) {
  return <header className="nrd-section-heading"><div><p>{eyebrow}</p><h1>{title}</h1></div>{trailing && <span>{trailing}</span>}</header>;
}

function ProductList({ products, favorites, onOpen, onFavorite, compact = false }: { products: Product[]; favorites: string[]; onOpen: (product: Product) => void; onFavorite: (code: string) => void; compact?: boolean }) {
  return <div className={`nrd-product-list ${compact ? "nrd-product-list--compact" : ""}`}>
    {products.map((product, index) => <ProductCard key={product.code} product={product} index={index} favorite={favorites.includes(product.code)} onOpen={onOpen} onFavorite={onFavorite} />)}
  </div>;
}

function ProductCard({ product, index, favorite, onOpen, onFavorite }: { product: Product; index: number; favorite: boolean; onOpen: (product: Product) => void; onFavorite: (code: string) => void }) {
  function copyCard(event: React.MouseEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    const card = event.currentTarget;
    void copyCardAsImage(card, "#f3f1f4", "consultation-light")
      .then(() => toast.success("Copiado na Área de Transferência"))
      .catch(() => toast.error("Não foi possível copiar o quadradinho."));
  }

  return <article className="nrd-product-card nrd-copyable-card" onContextMenu={copyCard}>
    <button className="nrd-product-card__main" onClick={() => onOpen(product)}>
      <span className="nrd-sector-line" style={{ backgroundColor: categoryColor(index) }} />
      <ProductThumbnail code={product.code} name={product.name} imageUrl={product.imageUrl}/>
      <span className="nrd-product-copy"><strong>{product.name}</strong><small>{product.category.toUpperCase()} · {product.unit.toUpperCase()}</small></span>
      <span className="nrd-code-tag">{product.code}</span><ChevronRight size={18} />
    </button>
    <button className={`nrd-favorite ${favorite ? "is-favorite" : ""}`} onClick={() => onFavorite(product.code)} aria-label={favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}><Heart size={17} fill={favorite ? "currentColor" : "none"} /></button>
  </article>;
}

function EmptySearch({ onReset }: { onReset: () => void }) {
  return <div className="nrd-empty"><Search size={30} /><strong>Nenhum produto encontrado</strong><span>Tente parte do nome, a categoria ou confira o código.</span><button onClick={onReset}>Limpar busca</button></div>;
}

function NavigationDrawer({ categories, onClose, onOpenCategory, onOpenPromotions, onOpenStores, onOpenEncartes, onOpenTraining, showTraining, publishedPages, onOpenPage, onOpenSettings, onInstallIphone, onInstallAndroid }: { categories: { id: string; name: string }[]; onClose: () => void; onOpenCategory: (category: string) => void; onOpenPromotions: () => void; onOpenStores: () => void; onOpenEncartes: () => void; onOpenTraining: () => void; showTraining: boolean; publishedPages: DynamicPage[]; onOpenPage: (id:number)=>void; onOpenSettings: () => void; onInstallIphone: () => void; onInstallAndroid: () => void }) {
  const pwa = usePwaVisibility();
  const launcherIcon = useLauncherIcon();
  const [, navigate] = useLocation();
  return <div className="nrd-overlay" role="presentation" onMouseDown={onClose}><aside className="nrd-drawer" role="dialog" aria-label="Navegação" onMouseDown={(event) => event.stopPropagation()}><header><img src={launcherIconAssets[launcherIcon]} alt="NRD Códigos" /><button onClick={onClose} aria-label="Fechar menu"><X /></button></header><p className="nrd-drawer-eyebrow">Navegação</p><button className="nrd-drawer-link" onClick={onClose}><Monitor size={17} /> Início</button>{showTraining && <button className="nrd-drawer-link" onClick={onOpenTraining}><GraduationCap size={17}/> Treinamento<ChevronRight size={15}/></button>}{publishedPages.map(page=><button key={`page-${page.id}`} className="nrd-drawer-link" onClick={()=>onOpenPage(page.id)}><BookOpen size={17}/>{page.title}<ChevronRight size={15}/></button>)}{categories.map((category) => <button key={category.id} className="nrd-drawer-link" onClick={() => onOpenCategory(category.name)}><span className="nrd-drawer-dot" />{category.name}<ChevronRight size={15} /></button>)}<div className="nrd-drawer-divider" />{pwa.promotions && <button className="nrd-drawer-link" onClick={onOpenPromotions}><Tags size={17} /> Promoções<ChevronRight size={15} /></button>}{(pwa.priceConsultation || !pwa.priceKnown) && <button className="nrd-drawer-link" onClick={() => { onClose(); navigate("/consultar-produtos"); }}><Search size={17} /> Consultar Preços<ChevronRight size={15} /></button>}<button className="nrd-drawer-link" onClick={onOpenEncartes}><BookOpen size={17}/> Encartes<ChevronRight size={15}/></button><button className="nrd-drawer-link" onClick={onOpenSettings}><Settings2 size={17} /> Configurações</button><button className="nrd-drawer-link" onClick={onOpenStores}><MapPin size={17} /> Nossas Lojas<ChevronRight size={15} /></button><button className="nrd-drawer-link nrd-drawer-link--install" onClick={onInstallIphone}><Apple size={17} /> Instalar via iPhone<ChevronRight size={15} /></button><button className="nrd-drawer-link nrd-drawer-link--install" onClick={onInstallAndroid}><Smartphone size={17} /> Instalar via Android<ChevronRight size={15} /></button></aside></div>;
}

function ProductModal({ title, products, favorites, onClose, onOpen, onFavorite }: { title: string; products: Product[]; favorites: string[]; onClose: () => void; onOpen: (product: Product) => void; onFavorite: (code: string) => void }) {
  return <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="nrd-modal nrd-modal--list" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}><header><div><p>Categoria</p><h2>{title}</h2></div><button onClick={onClose} aria-label="Fechar"><X /></button></header>{products.length ? <ProductList products={products} favorites={favorites} onOpen={onOpen} onFavorite={onFavorite} /> : <p className="nrd-status">Nenhum produto desta categoria está disponível.</p>}</section></div>;
}

function ProductDetail({ product, favorite, onClose, onFavorite }: { product: Product; favorite: boolean; onClose: () => void; onFavorite: (code: string) => void }) {
  return <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="nrd-modal nrd-modal--detail" role="dialog" aria-modal="true" aria-label={product.name} onMouseDown={(event) => event.stopPropagation()}><button className="nrd-modal-close" onClick={onClose} aria-label="Fechar"><X /></button><p className="nrd-detail-eyebrow">{product.category} · {product.unit}</p><h2>{product.name}</h2><OfferImage images={product.imageUrl?[product.imageUrl]:[]} code={product.code} name={product.name}/><div className="nrd-barcode"><span>código do produto</span><strong>{product.code}</strong><i>{Array.from(product.code).map((digit, index) => <b key={`${digit}-${index}`} style={{ width: `${2 + (Number(digit) % 4)}px` }} />)}</i></div><button className="nrd-detail-favorite" onClick={() => onFavorite(product.code)}><Heart size={18} fill={favorite ? "currentColor" : "none"} /> {favorite ? "Remover dos favoritos" : "Salvar nos favoritos"}</button><small>Última atualização: {formatTime(product.timestamp)}</small></section></div>;
}

function PreferencesModal({ preferences, onChange, onClose }: { preferences: LocalPreferences; onChange: (value: LocalPreferences) => void; onClose: () => void }) {
  return <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="nrd-modal nrd-modal--preferences" role="dialog" aria-modal="true" aria-label="Configurações" onMouseDown={(event) => event.stopPropagation()}><header><div><p>Preferências deste dispositivo</p><h2>Configurações</h2></div><button onClick={onClose} aria-label="Fechar"><X /></button></header><div className="nrd-preference-block"><p className="nrd-setting-title">Modo de aparência</p><div className="nrd-choice-row">{(["system", "light", "dark"] as const).map((mode) => <button key={mode} className={preferences.mode === mode ? "is-selected" : ""} onClick={() => onChange({ ...preferences, mode })}>{mode === "system" ? "Sistema" : mode === "light" ? "Claro" : "Escuro"}{preferences.mode === mode && <Check size={15} />}</button>)}</div></div><div className="nrd-preference-block"><p className="nrd-setting-title">Tema do aplicativo</p><small className="nrd-local-theme-note">No computador, o tema acompanha o Painel Mestre até você escolher outro.</small><div className="nrd-theme-options">{themeOptions.map((theme) => <button key={theme.key} aria-label={`Tema ${theme.label}`} title={theme.label} className={preferences.theme === theme.key ? "is-selected" : ""} onClick={() => onChange({ ...preferences, theme: theme.key, themeChosen: true })} style={{ "--swatch": theme.color } as React.CSSProperties}><span />{preferences.theme === theme.key && <Check size={13} />}</button>)}</div><button className="nrd-theme-reset" onClick={() => onChange({ ...preferences, theme: "multicolor", themeChosen: false })}>Usar tema padrão</button><div className="nrd-theme-label">{themeOptions.find((item) => item.key === preferences.theme)?.label}</div></div><div className="nrd-preference-block"><p className="nrd-setting-title">Tamanho das letras</p><div className="nrd-choice-row">{(["small", "default", "large"] as const).map((scale) => <button key={scale} className={preferences.fontScale === scale ? "is-selected" : ""} onClick={() => onChange({ ...preferences, fontScale: scale })}>{scale === "small" ? "Pequeno" : scale === "default" ? "Padrão" : "Grande"}{preferences.fontScale === scale && <Check size={15} />}</button>)}</div></div></section></div>;
}

function InstallModal({ onInstall, onClose }: { onInstall: () => void; onClose: () => void }) {
  return <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="nrd-modal nrd-modal--install" role="dialog" aria-modal="true" aria-label="Instalar NRD Códigos" onMouseDown={(event) => event.stopPropagation()}><button className="nrd-modal-close" onClick={onClose} aria-label="Fechar"><X /></button><img src={installIllustrationUrl} alt="Ilustração de instalação do aplicativo" /><p>Disponível como aplicativo</p><h2>Leve a consulta para a tela inicial.</h2><span>No Android, confirme a instalação quando o navegador solicitar. No iPhone, use Compartilhar e “Adicionar à Tela de Início”.</span><button onClick={onInstall}><Smartphone size={18} /> Instalar neste dispositivo</button></section></div>;
}

function QrInstallModal({ platform, onInstallPwa, onClose }: { platform: "iphone" | "android"; onInstallPwa: () => void; onClose: () => void }) {
  const isIphone = platform === "iphone";
  const targetUrl = isIphone ? iphonePwaUrl : androidApkUrl;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=16&data=${encodeURIComponent(targetUrl)}`;
  const copyLink = async () => {
    await navigator.clipboard.writeText(targetUrl);
    toast.success("Link copiado!");
  };
  return <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="nrd-modal nrd-modal--qr" role="dialog" aria-modal="true" aria-label={`Instalar via ${isIphone ? "iPhone" : "Android"}`} onMouseDown={(event) => event.stopPropagation()}><button className="nrd-modal-close" onClick={onClose} aria-label="Fechar"><X /></button><div className="nrd-qr-platform">{isIphone ? <Apple size={22} /> : <Smartphone size={22} />}<span>Instalar via {isIphone ? "iPhone" : "Android"}</span></div><h2>{isIphone ? "NRD Códigos para iPhone" : "NRD Códigos para Android"}</h2><img className="nrd-qr-image" src={qrUrl} alt={`QR Code para instalar no ${isIphone ? "iPhone" : "Android"}`} /><p>{isIphone ? "Escaneie no iPhone, abra no Safari, toque em Compartilhar e depois em Adicionar à Tela de Início." : "Escaneie para baixar e instalar a versão Android mais recente."}</p><div className="nrd-qr-actions"><button className="nrd-qr-copy" onClick={copyLink}>Copiar link</button>{isIphone ? <button className="nrd-qr-primary" onClick={onInstallPwa}><Apple size={17} /> Instalar neste iPhone</button> : <a className="nrd-qr-primary" href={androidApkUrl}><Download size={17} /> Baixar APK</a>}</div></section></div>;
}

function NotificationsModal({ notifications, onOpen, onReadAll, onClose }: { notifications: NrdNotification[]; onOpen: (notification: NrdNotification) => void; onReadAll: () => void; onClose: () => void }) {
  const unread = notifications.filter((item) => !item.read).length;
  return (
    <div className="nrd-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="nrd-modal nrd-modal--notifications" role="dialog" aria-modal="true" aria-label="Notificações" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div><p>Central de avisos</p><h2>Notificações</h2></div>
          <button onClick={onClose} aria-label="Fechar"><X /></button>
        </header>
        <details className="nrd-notification-preferences">
          <summary>
            <SlidersHorizontal size={18} aria-hidden="true" />
            <span>Escolher Notificações</span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <div className="nrd-notification-preferences-body"><NotificationSettings /></div>
        </details>
        <div className="nrd-notification-toolbar">
          <span>{unread} não {unread === 1 ? "lida" : "lidas"}</span>
          {unread > 0 && <button onClick={onReadAll}>Marcar todas como lidas</button>}
        </div>
        {notifications.length ? (
          <div className="nrd-notification-list">
            {notifications.map((notification) => (
              <button key={notification.id} className={`nrd-notification-item ${notification.read ? "is-read" : "is-unread"}`} onClick={() => onOpen(notification)}>
                <span className="nrd-notification-dot" aria-hidden="true" />
                <span className="nrd-notification-copy">
                  <strong>{notification.title}{!notification.read && <span className="sr-only"> (Não lida)</span>}</strong>
                  <span>{notification.body}</span>
                  <small>{notificationTypeLabel(notification.type)} · {formatNotificationTime(notification.receivedAt)}</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <div className="nrd-notification-empty">
            <Bell size={32} /><strong>Você está em dia</strong><span>Nenhuma notificação recebida neste dispositivo.</span>
          </div>
        )}
      </section>
    </div>
  );
}

function formatNotificationTime(value: number) {
  if (!value) return "agora";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(value);
}
