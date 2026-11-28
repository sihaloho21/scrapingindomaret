import React, { useState } from 'react';
import {
  Globe,
  Play,
  CheckCircle2,
  AlertCircle,
  Terminal,
  ExternalLink,
  ShoppingBag,
  Sparkles,
  ArrowRight,
  Database,
  Code,
  HardDriveDownload,
  Image as ImageIcon,
  ListPlus,
  Link2,
  Search,
  ListChecks
} from 'lucide-react';
import { Product } from '../types/index.ts';
import { auth } from '../lib/firebase.ts';

interface ScraperStudioProps {
  onScrapeSuccess: () => void;
  onNavigateToTab: (tabId: string) => void;
}

export const PRESET_TARGETS = [
  {
    name: 'Ultra Susu UHT Steril Slim Plain 250ml',
    url: 'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8',
    icon: '🥛',
    description: 'Contoh URL produk KlikIndomaret Xpress (Rp 8.300)'
  },
  {
    name: 'Ultra Susu UHT Steril Slim Chocolate 250ml',
    url: 'https://www.klikindomaret.com/xpress/susu-chocolate-uht-steril-slim-3',
    icon: '🍫',
    description: 'Varian Susu UHT Cokelat kemasan 250ml'
  },
  {
    name: 'Ultra Susu UHT Steril Slim Strawberry 250ml',
    url: 'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-2',
    icon: '🍓',
    description: 'Varian Susu UHT Stroberi kemasan 250ml'
  },
  {
    name: 'V-Soy Soya Bean Milk Multi-Grain 200ml',
    url: 'https://www.klikindomaret.com/xpress/soya-bean-milk-multi-grain-1',
    icon: '🌾',
    description: 'Susu kedelai multi-grain kemasan kotak 200ml'
  },
  {
    name: 'Cimory Fresh Milk UHT Chocolate 250ml',
    url: 'https://www.klikindomaret.com/xpress/fresh-milk-uht-11',
    icon: '🐄',
    description: 'Susu segar UHT rasa cokelat 250ml'
  },
  {
    name: 'Frisian Flag Susu Cair UHT Full Cream 225ml',
    url: 'https://www.klikindomaret.com/xpress/susu-cair-uht-49',
    icon: '🧀',
    description: 'Susu cair UHT Full Cream 225ml'
  }
];

const DEFAULT_BATCH_URLS = [
  'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8',
  'https://www.klikindomaret.com/xpress/susu-chocolate-uht-steril-slim-3',
  'https://www.klikindomaret.com/xpress/fresh-milk-uht-11',
].join('\n');

const LISTING_PRESET_TARGETS = [
  {
    name: 'Pencarian: Susu',
    url: 'https://www.klikindomaret.com/search?q=susu',
  },
  {
    name: 'Kategori: Cemilan & Biskuit',
    url: 'https://www.klikindomaret.com/search?metaCategories=makanan&categories=cemilan-biskuit&page=0',
  },
  {
    name: 'Pencarian: Beras',
    url: 'https://www.klikindomaret.com/search?q=beras',
  },
];

const SAMPLE_PRODUCT_PAGE_HTML = `<div class="product-collection">
  <div class="wr-item" data-product-id="10004676">
    <div class="item-img">
      <a href="/xpress/susu-uht-steril-slim-8">
        <img class="lazy product-img"
             data-src="https://cdn-klik.klikindomaret.com/klik-catalog/product/10004676_1.jpg"
             src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
             alt="Ultra Susu Uht Steril Slim Plain 250ml" />
      </a>
    </div>
    <div class="item-title">
      <a href="/xpress/susu-uht-steril-slim-8" class="title-product">ultra susu uht steril slim plain 250ml</a>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 8.300</span>
    </div>
  </div>

  <div class="wr-item" data-product-id="20129831">
    <div class="item-img">
      <a href="/product/indomaret-minyak-goreng-pouch-2l">
        <img class="product-img"
             src="/_next/image?url=https%3A%2F%2Fcdn-klik.klikindomaret.com%2Fklik-catalog%2Fproduct%2F20129831_thumb.jpg&w=640&q=75"
             alt="Indomaret Minyak Goreng Pouch 2L" />
      </a>
    </div>
    <div class="item-title">
      <a href="/product/indomaret-minyak-goreng-pouch-2l" class="title-product">Indomaret Minyak Goreng Pouch 2L</a>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 34.500</span>
    </div>
  </div>

  <div class="wr-item">
    <div class="item-img">
      <!-- Contoh tag img tanpa URL gambar untuk menguji fallback unduh biner -->
      <img class="product-img" data-src="" src="" alt="Indomaret Air Mineral Botol 600ml" />
    </div>
    <div class="item-title">
      <span class="title-product">Indomaret Air Mineral Botol 600ml</span>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 3.000</span>
    </div>
  </div>
</div>`;

interface ExtractedDomPreview {
  title: string;
  price: string;
  imageUrl: string;
  attributeUsed: 'data-src' | 'src' | 'next-image' | 'og:image' | 'empty-needs-binary-fallback';
}

function isRealImageAttribute(val: string | null | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('1x1') ||
    lower.includes('loading.gif') ||
    lower.includes('loading.svg') ||
    lower.includes('blank.gif') ||
    lower.includes('spacer.gif') ||
    lower.includes('placeholder') ||
    lower.includes('default-product') ||
    lower.includes('no-image') ||
    lower.startsWith('data:image/gif;base64,r0lgodlhaqab') ||
    lower.includes('klik_retail') ||
    lower.includes('swipper') ||
    lower.includes('ic_') ||
    lower.includes('/_next/static/media/') ||
    trimmed === '#' ||
    trimmed === 'about:blank'
  ) {
    return false;
  }
  return true;
}

function normalizeImageAttributeUrl(raw: string, baseUrl: string): { url: string; unwrappedNext: boolean } {
  let cleaned = raw.trim();
  let unwrappedNext = false;

  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`;
  } else if (cleaned.startsWith('/')) {
    try {
      const origin = new URL(baseUrl).origin;
      cleaned = `${origin}${cleaned}`;
    } catch {
      cleaned = `https://www.klikindomaret.com${cleaned}`;
    }
  }

  if (cleaned.includes('/_next/image')) {
    try {
      const parsed = new URL(cleaned);
      const inner = parsed.searchParams.get('url');
      if (inner) {
        unwrappedNext = true;
        return { url: decodeURIComponent(inner), unwrappedNext };
      }
    } catch {
      // ignore malformed URL
    }
  }

  return { url: cleaned, unwrappedNext };
}

function extractDomProductImage(
  container: Element,
  baseUrl: string
): { imageUrl: string; attributeUsed: ExtractedDomPreview['attributeUsed'] } {
  const imgs = Array.from(container.querySelectorAll('img'));

  imgs.sort((a, b) => {
    const aCls = (a.getAttribute('class') || '').toLowerCase();
    const bCls = (b.getAttribute('class') || '').toLowerCase();
    const aSrc = (a.getAttribute('data-src') || a.getAttribute('src') || '').toLowerCase();
    const bSrc = (b.getAttribute('data-src') || b.getAttribute('src') || '').toLowerCase();
    const score = (cls: string, src: string) =>
      (src.includes('klik-catalog/product/') ? 5 : 0) +
      (cls.includes('product') || cls.includes('lazy') || cls.includes('thumb') || cls.includes('main') ? 2 : 0) -
      (cls.includes('badge') || cls.includes('icon') || cls.includes('promo') ? 2 : 0);
    return score(bCls, bSrc) - score(aCls, aSrc);
  });

  for (const img of imgs) {
    const dataSrc =
      img.getAttribute('data-src') ||
      img.getAttribute('data-original') ||
      img.getAttribute('data-lazy') ||
      img.getAttribute('data-lazy-src');

    if (isRealImageAttribute(dataSrc)) {
      const normalized = normalizeImageAttributeUrl(dataSrc!, baseUrl);
      return {
        imageUrl: normalized.url,
        attributeUsed: normalized.unwrappedNext ? 'next-image' : 'data-src',
      };
    }

    const stdSrc = img.getAttribute('src');
    if (isRealImageAttribute(stdSrc)) {
      const normalized = normalizeImageAttributeUrl(stdSrc!, baseUrl);
      return {
        imageUrl: normalized.url,
        attributeUsed: normalized.unwrappedNext ? 'next-image' : 'src',
      };
    }

    const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset');
    const firstSrcset = srcset?.split(',')[0]?.trim().split(' ')[0];
    if (isRealImageAttribute(firstSrcset)) {
      const normalized = normalizeImageAttributeUrl(firstSrcset!, baseUrl);
      return {
        imageUrl: normalized.url,
        attributeUsed: normalized.unwrappedNext ? 'next-image' : 'src',
      };
    }
  }

  return { imageUrl: '', attributeUsed: 'empty-needs-binary-fallback' };
}

function inspectKlikIndomaretDom(html: string, baseUrl: string): ExtractedDomPreview[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const results: ExtractedDomPreview[] = [];

  const selectors = ['.wr-item', '.item-product', '.box-item', '.product-card', '.product-item', '[data-product-id]'];
  let nodes: Element[] = [];
  for (const sel of selectors) {
    const matched = Array.from(doc.querySelectorAll(sel));
    if (matched.length > 0) {
      nodes = matched;
      break;
    }
  }

  if (nodes.length > 0) {
    for (const node of nodes) {
      const titleEl = node.querySelector('.title-product, .product-title, .title, .item-title, h3, h4, a[title]');
      const title = titleEl?.textContent?.trim() || titleEl?.getAttribute('title')?.trim() || node.querySelector('img')?.getAttribute('alt')?.trim() || '';
      const priceEl = node.querySelector('.price-product, .price, .regular-price, .normal-price, .final-price');
      const price = (priceEl?.textContent || 'Rp 0').replace(/\u00a0/g, ' ').trim();
      const { imageUrl, attributeUsed } = extractDomProductImage(node, baseUrl);
      if (title) {
        results.push({ title, price, imageUrl, attributeUsed });
      }
    }
    return results;
  }

  const detailScope = doc.querySelector('.product-detail, .product-image, .gallery-image, main') || doc.body;
  const pageTitle = doc.querySelector('h1.product-name, h1.title-product, h1')?.textContent?.replace(/\u00a0/g, ' ').trim()
    || doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim()
    || '';
  const pagePrice = (doc.querySelector('.product-detail .price, .price-product, .final-price, .price')?.textContent || 'Rp 0').replace(/\u00a0/g, ' ').trim();
  let { imageUrl, attributeUsed } = extractDomProductImage(detailScope, baseUrl);

  if (!imageUrl) {
    const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if (isRealImageAttribute(ogImage)) {
      imageUrl = normalizeImageAttributeUrl(ogImage!, baseUrl).url;
      attributeUsed = 'og:image';
    }
  }

  if (pageTitle) {
    results.push({ title: pageTitle, price: pagePrice, imageUrl, attributeUsed });
  }

  return results;
}

export const ScraperStudio: React.FC<ScraperStudioProps> = ({
  onScrapeSuccess,
  onNavigateToTab
}) => {
  const [scrapeMode, setScrapeMode] = useState<'url' | 'batch' | 'discover' | 'dom'>('url');
  const [url, setUrl] = useState('https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8');
  const [batchUrlsText, setBatchUrlsText] = useState(DEFAULT_BATCH_URLS);
  const [listingUrl, setListingUrl] = useState('https://www.klikindomaret.com/search?q=susu');
  const [listingMaxPages, setListingMaxPages] = useState(1);
  const [listingUseHtml, setListingUseHtml] = useState(false);
  const [listingHtml, setListingHtml] = useState('');
  const [skipExistingInDiscover, setSkipExistingInDiscover] = useState(true);
  const [discoveredUrls, setDiscoveredUrls] = useState<
    Array<{ url: string; suggestedTitle: string; priceHint?: string; alreadyInDb?: boolean }>
  >([]);
  const [selectedDiscoveredUrls, setSelectedDiscoveredUrls] = useState<string[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [rawHtml, setRawHtml] = useState(SAMPLE_PRODUCT_PAGE_HTML);
  const [loading, setLoading] = useState(false);
  const [downloadingImageId, setDownloadingImageId] = useState<number | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [extractedItems, setExtractedItems] = useState<Product[]>([]);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
    details?: string;
  } | null>(null);

  const addLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString('id-ID');
    setLogs((prev) => [...prev, `[${timestamp}] ${msg}`]);
  };

  // Fallback handler: When image URL fails to load or admin triggers binary download,
  // fetch image binary on backend and store it in PostgreSQL `image_data`.
  const handleImageBinaryFallback = async (product: Product) => {
    if (downloadingImageId === product.id) return;
    setDownloadingImageId(product.id);
    addLog(`[DOWNLOAD] Mengunduh biner gambar untuk "${product.title}" ke SQL...`);

    try {
      const res = await fetch(`/api/products/${product.id}/download-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: product.imageUrl })
      });
      const data = await res.json();
      if (res.ok && data.product) {
        setExtractedItems((prev) =>
          prev.map((item) =>
            item.id === product.id
              ? {
                  ...item,
                  imageUrl: data.product.imageUrl,
                  imageData: data.product.imageData,
                  imageAttributeSource: 'binary-fallback',
                  imageCaptureMode: 'downloaded',
                  binaryDownloaded: true,
                }
              : item
          )
        );
        addLog(`[OK] Biner gambar untuk "${product.title}" berhasil diunduh & disimpan ke PostgreSQL.`);
        onScrapeSuccess();
      }
    } catch (err) {
      console.error('Binary image fallback failed:', err);
    } finally {
      setDownloadingImageId(null);
    }
  };

  // Mode 1: Single Product Per-URL Scraper
  const handleRunUrlScraper = async (targetUrl: string = url) => {
    if (!targetUrl.trim()) return;

    setLoading(true);
    setLogs([]);
    setExtractedItems([]);
    setStatusMessage(null);

    addLog(`Memulai scraping per-URL: ${targetUrl}`);
    addLog(`Mengekstrak Judul, Harga, dan mengecek ketersediaan URL Gambar produk...`);

    try {
      let token = '';
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      const response = await fetch('/api/scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ url: targetUrl })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Scraping gagal dilakukan');
      }

      const items: Product[] = data.products || [];
      for (const item of items) {
        addLog(`[HASIL] Judul: ${item.title}`);
        addLog(`[HASIL] Harga: ${item.priceRaw}`);
        if (item.description) {
          addLog(`[HASIL] Deskripsi: ${item.description}`);
        }
        if (item.imageCaptureMode === 'downloaded' || item.imageData) {
          addLog(`[GAMBAR] URL gambar tidak ditemukan -> gambar berhasil diunduh ke PostgreSQL (image_data).`);
        } else {
          addLog(`[GAMBAR] URL gambar ditemukan (${item.imageAttributeSource || 'src'}): ${item.imageUrl}`);
        }
      }
      addLog(`SQL Query: INSERT INTO products (title, price_raw, price_numeric, image_url, image_data, description) RETURNING *`);
      addLog(`Commit transaksi berhasil! ${data.totalExtracted} produk tersimpan di PostgreSQL.`);

      setExtractedItems(items);
      setStatusMessage({
        type: 'success',
        text: `Scraping Per-URL Berhasil (${data.totalExtracted} Produk)`,
        details: data.message
      });

      onScrapeSuccess();
    } catch (err: any) {
      addLog(`[ERROR]: ${err.message}`);
      setStatusMessage({
        type: 'error',
        text: 'Scraping Per-URL Gagal',
        details: err.message
      });
    } finally {
      setLoading(false);
    }
  };

  // Mode 2: Batch Multi-URL Scraper (1 product per URL provided by admin)
  const handleRunBatchScraper = async (overrideUrls?: string[]) => {
    const urls = overrideUrls
      ? overrideUrls.map((u) => u.trim()).filter((u) => u.length > 0)
      : batchUrlsText
          .split(/\r?\n/)
          .map((u) => u.trim())
          .filter((u) => u.length > 0);

    if (urls.length === 0) return;

    setLoading(true);
    setLogs([]);
    setExtractedItems([]);
    setStatusMessage(null);

    addLog(`Memulai Batch Scraping untuk ${urls.length} URL produk dari admin...`);

    try {
      let token = '';
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      const response = await fetch('/api/scrape/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ urls })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Batch scraping gagal');
      }

      for (const r of data.results || []) {
        if (r.success) {
          addLog(`[OK] ${r.url} -> ${r.title} (${r.priceRaw})`);
        } else {
          addLog(`[GAGAL] ${r.url} -> ${r.message}`);
        }
      }

      setExtractedItems(data.products || []);
      setStatusMessage({
        type: 'success',
        text: `Batch Scraping Selesai (${data.totalExtracted} Produk Diproses ke SQL)`,
        details: data.message
      });
      onScrapeSuccess();
    } catch (err: any) {
      addLog(`[ERROR]: ${err.message}`);
      setStatusMessage({
        type: 'error',
        text: 'Batch Scraping Gagal',
        details: err.message
      });
    } finally {
      setLoading(false);
    }
  };

  // Mode 2B: Discover Product URLs from Category / Search page
  const handleDiscoverCategoryUrls = async (targetListingUrl: string = listingUrl) => {
    if (!listingUseHtml && !targetListingUrl.trim()) return;
    if (listingUseHtml && !listingHtml.trim()) return;

    setDiscoverLoading(true);
    setLogs([]);
    setStatusMessage(null);
    setDiscoveredUrls([]);
    setSelectedDiscoveredUrls([]);

    addLog(
      listingUseHtml
        ? 'Memindai HTML halaman kategori/pencarian untuk mengekstrak daftar URL produk...'
        : `Memindai halaman kategori/pencarian (${listingMaxPages} halaman): ${targetListingUrl}`
    );

    try {
      const response = await fetch('/api/scrape/discover-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          listingUseHtml
            ? { html: listingHtml, url: targetListingUrl || 'https://www.klikindomaret.com', maxUrls: 60 }
            : { url: targetListingUrl, maxPages: listingMaxPages, maxUrls: 60 }
        ),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Gagal menemukan URL produk pada halaman tersebut');
      }

      const items: Array<{ url: string; suggestedTitle: string; priceHint?: string; alreadyInDb?: boolean }> =
        data.urls || [];
      setDiscoveredUrls(items);

      const defaultSelected = (skipExistingInDiscover ? items.filter((i) => !i.alreadyInDb) : items).map(
        (i) => i.url
      );
      setSelectedDiscoveredUrls(defaultSelected);

      addLog(`[OK] Ditemukan ${items.length} URL produk (${data.newCount} baru, ${data.existingCount} sudah di SQL).`);
      setStatusMessage({
        type: 'success',
        text: `Ekstraksi Daftar URL Selesai (${items.length} URL Ditemukan)`,
        details: data.message,
      });
    } catch (err: any) {
      addLog(`[ERROR]: ${err.message}`);
      setStatusMessage({
        type: 'error',
        text: 'Scan Kategori / Pencarian Gagal',
        details: err.message,
      });
    } finally {
      setDiscoverLoading(false);
    }
  };

  const toggleDiscoveredUrl = (targetUrl: string) => {
    setSelectedDiscoveredUrls((prev) =>
      prev.includes(targetUrl) ? prev.filter((u) => u !== targetUrl) : [...prev, targetUrl]
    );
  };

  const handleSendDiscoveredToBatch = (runImmediately: boolean) => {
    if (selectedDiscoveredUrls.length === 0) return;
    const limited = selectedDiscoveredUrls.slice(0, 40);
    setBatchUrlsText(limited.join('\n'));
    setScrapeMode('batch');
    if (runImmediately) {
      handleRunBatchScraper(limited);
    }
  };

  // Mode 3: DOM HTML Attribute Inspection + Fallback Binary Download
  const handleRunDomScraper = async () => {
    if (!rawHtml.trim()) return;

    setLoading(true);
    setLogs([]);
    setExtractedItems([]);
    setStatusMessage(null);

    addLog(`Memulai analisis DOM HTML halaman produk KlikIndomaret...`);
    const inspected = inspectKlikIndomaretDom(rawHtml, url || 'https://www.klikindomaret.com');

    if (inspected.length === 0) {
      addLog(`[WARN] Tidak ada elemen produk ditemukan pada HTML DOM.`);
      setStatusMessage({
        type: 'error',
        text: 'Elemen Produk Tidak Ditemukan',
        details: 'Pastikan HTML berisi container produk KlikIndomaret (.wr-item, .product-detail, atau tag <h1> + <img>).'
      });
      setLoading(false);
      return;
    }

    for (const item of inspected) {
      if (item.attributeUsed === 'empty-needs-binary-fallback') {
        addLog(`[DOM] "${item.title}": URL gambar kosong -> fallback unduh biner gambar akan dijalankan!`);
      } else {
        addLog(`[DOM] "${item.title}": URL gambar ditemukan [${item.attributeUsed}] -> ${item.imageUrl}`);
      }
    }

    try {
      let token = '';
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      const response = await fetch('/api/scrape/html', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          html: rawHtml,
          sourceUrl: url || 'https://www.klikindomaret.com'
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal memproses HTML DOM');
      }

      addLog(`SQL Query: INSERT INTO products (title, price_raw, price_numeric, image_url, image_data) RETURNING *`);
      addLog(`Commit transaksi berhasil! ${data.totalExtracted} produk tersimpan ke Cloud SQL.`);

      setExtractedItems(data.products || []);
      setStatusMessage({
        type: 'success',
        text: `Ekstraksi DOM Berhasil (${data.totalExtracted} Produk)`,
        details: data.message
      });
      onScrapeSuccess();
    } catch (err: any) {
      addLog(`[ERROR]: ${err.message}`);
      setStatusMessage({
        type: 'error',
        text: 'Ekstraksi DOM Gagal',
        details: err.message
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Scraper Control Card */}
      <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Scraper Per-URL Admin &bull; URL Gambar atau Download Biner</span>
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Scraper Studio KlikIndomaret
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Masukkan URL produk KlikIndomaret dari admin untuk mengambil <strong className="text-white">Judul</strong>, <strong className="text-amber-300">Harga</strong>, <strong className="text-emerald-300">Deskripsi Produk</strong>, dan <strong className="text-sky-300">Gambar</strong>. Jika URL gambar tersedia pada halaman, URL tersebut diambil; jika URL gambar kosong/tidak ada, sistem otomatis mengunduh gambarnya ke PostgreSQL.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Mode Switcher */}
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-900 border border-slate-700">
              <button
                onClick={() => setScrapeMode('url')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scrapeMode === 'url' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Per-URL</span>
              </button>
              <button
                onClick={() => setScrapeMode('discover')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scrapeMode === 'discover' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Kategori / Pencarian</span>
              </button>
              <button
                onClick={() => setScrapeMode('batch')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scrapeMode === 'batch' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>Batch URL</span>
              </button>
              <button
                onClick={() => setScrapeMode('dom')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scrapeMode === 'dom' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code className="w-3.5 h-3.5" />
                <span>DOM HTML</span>
              </button>
            </div>

            <button
              onClick={() => onNavigateToTab('database')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-xs font-medium transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4 text-blue-400" />
              <span>Buka SQL Explorer</span>
            </button>
          </div>
        </div>

        {/* Mode 1: Single Per-URL Scraping */}
        {scrapeMode === 'url' && (
          <>
            <div className="mt-6 pt-6 border-t border-slate-700/60">
              <label className="block text-xs font-medium text-slate-400 mb-2">
                URL Produk KlikIndomaret (Input dari Admin)
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                  />
                </div>
                <button
                  onClick={() => handleRunUrlScraper(url)}
                  disabled={loading || !url.trim()}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Mengambil Data URL...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Scrape URL & Simpan SQL</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Product URL Presets */}
            <div className="mt-5">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5">
                Contoh URL Produk KlikIndomaret Live (Klik untuk Uji Per-URL):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {PRESET_TARGETS.map((preset) => (
                  <button
                    key={preset.url}
                    onClick={() => {
                      setUrl(preset.url);
                      handleRunUrlScraper(preset.url);
                    }}
                    disabled={loading}
                    className="text-left p-3 rounded-xl bg-slate-900/60 hover:bg-slate-750 border border-slate-700/60 hover:border-blue-500/40 transition-all group cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base">{preset.icon}</span>
                      <span className="text-xs font-medium text-slate-200 group-hover:text-blue-400 transition-colors line-clamp-1">
                        {preset.name}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all ml-auto shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-1 font-mono">
                      {preset.url.replace('https://www.klikindomaret.com', '')}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Mode 2B: Discover Product URLs from Category or Search Page */}
        {scrapeMode === 'discover' && (
          <div className="mt-6 pt-6 border-t border-slate-700/60 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  URL Halaman Kategori atau Pencarian KlikIndomaret
                </label>
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="url"
                    value={listingUrl}
                    onChange={(e) => setListingUrl(e.target.value)}
                    placeholder="https://www.klikindomaret.com/search?q=susu%20uht"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
              </div>

              {!listingUseHtml && (
                <div className="w-full sm:w-36">
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Rentang Halaman
                  </label>
                  <select
                    value={listingMaxPages}
                    onChange={(e) => setListingMaxPages(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value={1}>1 Halaman</option>
                    <option value={2}>1–2 Halaman</option>
                    <option value={3}>1–3 Halaman</option>
                    <option value={5}>1–5 Halaman</option>
                  </select>
                </div>
              )}

              <button
                onClick={() => handleDiscoverCategoryUrls(listingUrl)}
                disabled={discoverLoading || loading || (!listingUseHtml && !listingUrl.trim()) || (listingUseHtml && !listingHtml.trim())}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer whitespace-nowrap"
              >
                {discoverLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Memindai URL...</span>
                  </>
                ) : (
                  <>
                    <ListChecks className="w-4 h-4" />
                    <span>Scan Daftar Produk</span>
                  </>
                )}
              </button>
            </div>

            {/* Options & Quick Presets */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Contoh:</span>
                {LISTING_PRESET_TARGETS.map((preset) => (
                  <button
                    key={preset.url}
                    onClick={() => {
                      setListingUseHtml(false);
                      setListingUrl(preset.url);
                      handleDiscoverCategoryUrls(preset.url);
                    }}
                    disabled={discoverLoading}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-750 text-slate-300 hover:text-blue-400 border border-slate-700 text-xs transition-colors cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipExistingInDiscover}
                    onChange={(e) => setSkipExistingInDiscover(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Otomatis centang hanya produk baru</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-amber-300">
                  <input
                    type="checkbox"
                    checked={listingUseHtml}
                    onChange={(e) => setListingUseHtml(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span>Mode Cadangan: Paste HTML Kategori</span>
                </label>
              </div>
            </div>

            {listingUseHtml && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Tempelkan HTML Daftar Produk dari Halaman Kategori/Pencarian (berguna untuk halaman infinite scroll)
                </label>
                <textarea
                  rows={6}
                  value={listingHtml}
                  onChange={(e) => setListingHtml(e.target.value)}
                  placeholder='<div class="product-collection">... <a href="/xpress/...">...</a> ...</div>'
                  className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-emerald-300 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {/* Discovered URL Checklist Preview */}
            {discoveredUrls.length > 0 && (
              <div className="bg-slate-900/90 border border-slate-700 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <ListChecks className="w-4 h-4 text-blue-400" />
                      <span>
                        Checklist URL Produk ({selectedDiscoveredUrls.length} / {discoveredUrls.length} Dipilih)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Pilih produk yang ingin dikirim ke antrean Batch Scraper (maks. 40 URL per proses batch).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setSelectedDiscoveredUrls(discoveredUrls.map((u) => u.url))}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[11px] font-medium cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    <button
                      onClick={() =>
                        setSelectedDiscoveredUrls(discoveredUrls.filter((u) => !u.alreadyInDb).map((u) => u.url))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium cursor-pointer"
                    >
                      Pilih Hanya Baru
                    </button>
                    <button
                      onClick={() => setSelectedDiscoveredUrls([])}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 text-[11px] font-medium cursor-pointer"
                    >
                      Batal Pilih
                    </button>

                    <button
                      onClick={() => handleSendDiscoveredToBatch(false)}
                      disabled={selectedDiscoveredUrls.length === 0 || loading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/45 text-indigo-200 border border-indigo-500/40 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>Kirim ke Antrean Batch ({Math.min(selectedDiscoveredUrls.length, 40)})</span>
                    </button>

                    <button
                      onClick={() => handleSendDiscoveredToBatch(true)}
                      disabled={selectedDiscoveredUrls.length === 0 || loading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/25 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Langsung Scrape Terpilih ({Math.min(selectedDiscoveredUrls.length, 40)})</span>
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80">
                  {discoveredUrls.map((item) => {
                    const isChecked = selectedDiscoveredUrls.includes(item.url);
                    return (
                      <label
                        key={item.url}
                        className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs cursor-pointer transition-colors ${
                          isChecked ? 'bg-blue-950/30 hover:bg-blue-950/45' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleDiscoveredUrl(item.url)}
                            className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-blue-500 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-white truncate">{item.suggestedTitle}</div>
                            <div className="text-[11px] font-mono text-sky-300/80 truncate">{item.url}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.priceHint && (
                            <span className="font-mono font-bold text-amber-300 text-[11px]">
                              {item.priceHint}
                            </span>
                          )}
                          {item.alreadyInDb ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 text-[10px] font-semibold">
                              Sudah di SQL
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                              Baru
                            </span>
                          )}
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1 text-slate-400 hover:text-blue-400"
                            title="Buka URL produk"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Batch Multi-URL Scraping */}
        {scrapeMode === 'batch' && (
          <div className="mt-6 pt-6 border-t border-slate-700/60 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Daftar URL Produk KlikIndomaret (Satu URL per baris, maks. 40 URL)
              </label>
              <button
                onClick={() => setBatchUrlsText(DEFAULT_BATCH_URLS)}
                className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
              >
                Muat Contoh 3 URL Produk
              </button>
            </div>
            <textarea
              rows={6}
              value={batchUrlsText}
              onChange={(e) => setBatchUrlsText(e.target.value)}
              placeholder={'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8\nhttps://www.klikindomaret.com/xpress/susu-chocolate-uht-steril-slim-3'}
              className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-sky-300 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={() => handleRunBatchScraper()}
              disabled={loading || !batchUrlsText.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Memproses Batch URL...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Scrape Semua URL & Simpan ke SQL</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Mode 3: DOM HTML Product Page Scraper */}
        {scrapeMode === 'dom' && (
          <div className="mt-6 pt-6 border-t border-slate-700/60 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Tempelkan HTML Halaman Produk KlikIndomaret (Inspeksi <code className="text-sky-300">data-src</code> &amp; <code className="text-sky-300">src</code>)
              </label>
              <button
                onClick={() => setRawHtml(SAMPLE_PRODUCT_PAGE_HTML)}
                className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
              >
                Muat Contoh HTML (URL Gambar &amp; Atribut Kosong)
              </button>
            </div>
            <textarea
              rows={8}
              value={rawHtml}
              onChange={(e) => setRawHtml(e.target.value)}
              placeholder='<div class="wr-item"><img data-src="https://..." src="..." />...</div>'
              className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-emerald-300 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={handleRunDomScraper}
              disabled={loading || !rawHtml.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Mengekstrak DOM HTML...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Ekstrak HTML &amp; Simpan ke SQL</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Status Alert Banner */}
      {statusMessage && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3.5 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
              : statusMessage.type === 'warning'
              ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
              : 'bg-red-950/40 border-red-500/30 text-red-200'
          }`}
        >
          {statusMessage.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />}
          {statusMessage.type === 'warning' && <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />}
          {statusMessage.type === 'error' && <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />}

          <div className="space-y-1 text-sm">
            <h4 className="font-semibold">{statusMessage.text}</h4>
            {statusMessage.details && (
              <p className="text-xs opacity-90 leading-relaxed">{statusMessage.details}</p>
            )}
          </div>
        </div>
      )}

      {/* Live Extraction Stream */}
      {logs.length > 0 && (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-xs font-mono text-slate-400">
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-blue-400" />
              <span>Log Ekstraksi Per-URL</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500/80 inline-block"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block"></span>
            </div>
          </div>
          <div className="p-4 font-mono text-xs text-slate-300 space-y-1.5 max-h-64 overflow-y-auto">
            {logs.map((log, idx) => (
              <div
                key={idx}
                className={
                  log.includes('[ERROR]') || log.includes('[GAGAL]')
                    ? 'text-red-400'
                    : log.includes('[DOWNLOAD]')
                    ? 'text-amber-300'
                    : log.includes('INSERT INTO') || log.includes('Commit') || log.includes('[OK]')
                    ? 'text-emerald-400'
                    : log.includes('[HASIL]') || log.includes('[GAMBAR]') || log.includes('[DOM]')
                    ? 'text-sky-300'
                    : 'text-slate-300'
                }
              >
                {log}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extracted Items Preview */}
      {extractedItems.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-blue-400" />
              <span>Hasil Scraping Tersimpan ke SQL ({extractedItems.length} item)</span>
            </h3>
            <button
              onClick={() => onNavigateToTab('database')}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Lihat di SQL Database Explorer</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {extractedItems.map((item) => {
              const imgSrc = item.imageData || item.imageUrl || `/api/products/${item.id}/image`;
              const isBinaryStored = Boolean(item.imageData);

              return (
                <div
                  key={item.id}
                  className="bg-slate-800/90 border border-slate-700/80 rounded-xl overflow-hidden hover:border-blue-500/50 transition-all flex flex-col group shadow-md"
                >
                  {/* Product Image */}
                  <div className="relative aspect-square bg-white p-4 flex items-center justify-center overflow-hidden">
                    <img
                      src={imgSrc}
                      alt={item.title}
                      className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                      onError={() => handleImageBinaryFallback(item)}
                    />
                    <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white shadow">
                      ID #{item.id}
                    </span>

                    {isBinaryStored ? (
                      <span className="absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white shadow flex items-center gap-1">
                        <ImageIcon className="w-3 h-3" />
                        Gambar Di-download (SQL)
                      </span>
                    ) : (
                      <span className="absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-sky-600 text-white shadow flex items-center gap-1">
                        <Link2 className="w-3 h-3" />
                        URL Gambar ({item.imageAttributeSource || 'src'})
                      </span>
                    )}

                    {!isBinaryStored && (
                      <button
                        onClick={() => handleImageBinaryFallback(item)}
                        disabled={downloadingImageId === item.id}
                        title="Download gambar juga ke SQL"
                        className="absolute bottom-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900/85 hover:bg-emerald-600 text-white shadow flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <HardDriveDownload className="w-3 h-3" />
                        <span>{downloadingImageId === item.id ? 'Unduh...' : 'Download'}</span>
                      </button>
                    )}
                  </div>

                  {/* Structured Output matching Admin's specification */}
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Judul Produk
                      </div>
                      <h4 className="text-sm font-bold text-white leading-snug group-hover:text-blue-300 transition-colors">
                        {item.title}
                      </h4>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Harga
                      </div>
                      <div className="text-base font-extrabold text-amber-300 font-mono">
                        {item.priceRaw}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Deskripsi Produk
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                        {item.description || 'Deskripsi produk tidak tersedia pada halaman.'}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-700/60 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="uppercase tracking-wider font-semibold">
                          {isBinaryStored ? 'Sumber Gambar (SQL Binary)' : 'URL Gambar'}
                        </span>
                        {item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-400 hover:text-blue-300 inline-flex items-center gap-1"
                          >
                            <span>Halaman Produk</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                      {item.imageUrl ? (
                        <a
                          href={item.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block text-[11px] text-sky-300 hover:text-sky-200 font-mono truncate"
                          title={item.imageUrl}
                        >
                          {item.imageUrl}
                        </a>
                      ) : (
                        <span className="block text-[11px] text-emerald-300 font-mono">
                          Disimpan sebagai biner Base64 di PostgreSQL
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
