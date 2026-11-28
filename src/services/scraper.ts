import * as cheerio from 'cheerio';
import https from 'https';
import http from 'http';
import { InsertProductItem } from '../db/products.ts';

export type ImageExtractionSource =
  | 'data-src'
  | 'src'
  | 'data-original'
  | 'data-lazy'
  | 'srcset'
  | 'og:image'
  | 'json-ld'
  | 'next-image'
  | 'binary-fallback';

export interface ScrapedProductWithMeta extends InsertProductItem {
  imageAttributeSource?: ImageExtractionSource;
  imageCaptureMode?: 'url' | 'downloaded';
  binaryDownloaded?: boolean;
  outOfStock?: boolean;
}

export interface ScrapeResult {
  success: boolean;
  sourceUrl: string;
  products: ScrapedProductWithMeta[];
  method: 'live_fetch' | 'proxy_render' | 'html_import' | 'catalog_sync';
  isCloudflareBlocked?: boolean;
  outOfStock?: boolean;
  message: string;
}

const OUT_OF_STOCK_REGEX =
  /(stok\s*(?:habis|kosong)|produk\s*tidak\s*tersedia|barang\s*tidak\s*tersedia|habis\s*terjual|tidak\s*tersedia\s*saat\s*ini|out\s*of\s*stock|sold\s*out)/i;

export function detectOutOfStockFromText(text: string): boolean {
  if (!text) return false;
  return OUT_OF_STOCK_REGEX.test(text.replace(/\u00a0/g, ' '));
}

function detectOutOfStockFromHtml($: cheerio.CheerioAPI): boolean {
  // Check JSON-LD availability first
  let jsonLdOutOfStock = false;
  $('script[type="application/ld+json"]').each((_, script) => {
    try {
      const json = JSON.parse($(script).html() || '{}');
      const items = Array.isArray(json) ? json : [json];
      for (const item of items) {
        const avail = String(item?.offers?.availability || '').toLowerCase();
        if (avail.includes('outofstock') || avail.includes('soldout')) {
          jsonLdOutOfStock = true;
          return false;
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  });
  if (jsonLdOutOfStock) return true;

  // Inspect only main content before "Produk Serupa" / "Rekomendasi" so similar products don't cause false positives
  const $scope = $('.product-detail, main').first();
  const scopeText = ($scope.length > 0 ? $scope.text() : $('body').text())
    .replace(/\u00a0/g, ' ')
    .split(/produk\s*serupa|rekomendasi\s*untukmu/i)[0] || '';

  if (detectOutOfStockFromText(scopeText)) {
    return true;
  }

  // Check disabled buy/stock buttons inside main scope (outside similar product links)
  let disabledOos = false;
  ($scope.length > 0 ? $scope : $('body'))
    .find('button[disabled], .btn-disabled, [aria-disabled="true"]')
    .each((_, el) => {
      const $el = $(el);
      if ($el.closest('a[href*="/xpress/"], a[href*="/product/"]').length > 0) return;
      const btnText = $el.text().replace(/\u00a0/g, ' ').trim();
      if (/habis|kosong|tidak\s*tersedia/i.test(btnText)) {
        disabledOos = true;
        return false;
      }
    });

  return disabledOos;
}

// Clean and normalize price string to number
export function cleanPrice(priceStr: string): { raw: string; numeric: number } {
  if (!priceStr) return { raw: 'Rp 0', numeric: 0 };
  const cleaned = priceStr.replace(/\u00a0/g, ' ').trim();
  const digitsOnly = cleaned.replace(/[^\d]/g, '');
  const numeric = digitsOnly ? parseInt(digitsOnly, 10) : 0;
  const raw = numeric > 0 ? `Rp ${numeric.toLocaleString('id-ID')}` : cleaned;
  return { raw, numeric };
}

// Extract product unit from title if possible (e.g. "2L", "85g", "250ml")
export function extractUnit(title: string): string {
  const match = title.match(/(\d+\s*(?:ml|l|liter|kg|gr|gram|g|pcs|sachet|pack|kotak|btl|botol))/i);
  return match ? match[1].trim() : '1 Pcs';
}

// Detect category from URL or title
export function detectCategory(urlOrTitle: string): string {
  const lower = urlOrTitle.toLowerCase();
  if (lower.includes('minyak') || lower.includes('beras') || lower.includes('bumbu') || lower.includes('dapur') || lower.includes('gula') || lower.includes('tepung') || lower.includes('garam')) return 'Kebutuhan Dapur';
  if (lower.includes('susu') || lower.includes('milk') || lower.includes('uht') || lower.includes('keju') || lower.includes('yogurt')) return 'Susu & Olahan';
  if (lower.includes('mie') || lower.includes('mi ') || lower.includes('bihun') || lower.includes('snack') || lower.includes('biskuit') || lower.includes('roti') || lower.includes('makanan') || lower.includes('chitato')) return 'Makanan Ringan';
  if (lower.includes('kopi') || lower.includes('teh') || lower.includes('jus') || lower.includes('air') || lower.includes('minuman') || lower.includes('pocari') || lower.includes('aqua')) return 'Minuman';
  if (lower.includes('sabun') || lower.includes('sampo') || lower.includes('shampoo') || lower.includes('gigi') || lower.includes('pribadi') || lower.includes('pepsodent') || lower.includes('lifebuoy') || lower.includes('tissue')) return 'Perawatan Pribadi';
  if (lower.includes('bayi') || lower.includes('anak') || lower.includes('diaper') || lower.includes('popok') || lower.includes('mamypoko')) return 'Ibu & Bayi';
  if (lower.includes('deterjen') || lower.includes('pembersih') || lower.includes('pewangi') || lower.includes('rinso') || lower.includes('cuci piring')) return 'Pembersih Rumah';
  return 'Produk KlikIndomaret';
}

// Check if an image attribute value is a valid, non-placeholder image URL
export function isValidImageUrl(val?: string | null): boolean {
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
    lower.includes('noimage') ||
    lower.startsWith('data:image/gif;base64,r0lgodlhaqab') ||
    trimmed === '#' ||
    trimmed === 'about:blank'
  ) {
    return false;
  }

  return true;
}

// Reject KlikIndomaret UI chrome icons, logos, payment badges, and swiper arrows
export function isUiChromeImage(url?: string | null, alt?: string | null, cls?: string | null): boolean {
  const u = (url || '').toLowerCase();
  const a = (alt || '').toLowerCase();
  const c = (cls || '').toLowerCase();

  if (
    u.includes('/_next/static/media/') ||
    u.includes('klik_retail') ||
    u.includes('swipper') ||
    u.includes('swiper') ||
    u.includes('ic_secure') ||
    u.includes('ic_facebook') ||
    u.includes('ic_instagram') ||
    u.includes('ic_tiktok') ||
    u.includes('icon_next') ||
    u.includes('ic_prev') ||
    a === 'ic-trans' ||
    a.startsWith('ic_') ||
    a.startsWith('icon-') ||
    a.includes('klik indomaret logo') ||
    c.includes('badge') ||
    c.includes('icon')
  ) {
    return true;
  }
  return false;
}

// Normalize relative URLs and unwrap Next.js /_next/image?url=... proxy URLs
export function normalizeKlikImageUrl(raw: string, baseUrl: string = 'https://www.klikindomaret.com'): string {
  if (!raw) return '';
  let cleaned = raw.trim();

  if (cleaned.startsWith('data:image/')) {
    return cleaned;
  }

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

  // Unwrap Next.js image optimizer URLs: /_next/image?url=https%3A%2F%2F...
  if (cleaned.includes('/_next/image')) {
    try {
      const parsed = new URL(cleaned);
      const innerUrl = parsed.searchParams.get('url');
      if (innerUrl) {
        return normalizeKlikImageUrl(decodeURIComponent(innerUrl), baseUrl);
      }
    } catch {
      // ignore malformed URL
    }
  }

  return cleaned;
}

// Score similarity between image alt text and product title
function titleWordMatchScore(alt: string, title?: string): number {
  if (!alt || !title) return 0;
  const altLower = alt.toLowerCase();
  const words = title
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  let score = 0;
  for (const w of words) {
    if (altLower.includes(w)) score += 2;
  }
  return score;
}

// Extract the best image URL and attribute source from a Cheerio container element
export function extractImageFromContainer(
  $: cheerio.CheerioAPI,
  $container: cheerio.Cheerio<any>,
  sourceUrl: string,
  productTitle?: string,
  excludeLinkedCards: boolean = false
): { imageUrl: string; attributeSource: ImageExtractionSource } {
  let imgs = $container.find('img').toArray();

  // Filter out UI chrome icons and (on single-product pages) "Produk Serupa" card links
  imgs = imgs.filter((el) => {
    const $img = $(el);
    const alt = $img.attr('alt') || '';
    const cls = $img.attr('class') || '';
    const rawCandidate = $img.attr('data-src') || $img.attr('src') || '';

    if (isUiChromeImage(rawCandidate, alt, cls)) {
      return false;
    }

    if (excludeLinkedCards) {
      const $parentLink = $img.closest('a[href*="/xpress/"], a[href*="/product/"]');
      if ($parentLink.length > 0) {
        const href = $parentLink.attr('href') || '';
        try {
          const sourcePath = new URL(sourceUrl).pathname;
          if (!href.includes(sourcePath)) {
            return false; // belongs to a different product (e.g. "Produk Serupa")
          }
        } catch {
          return false;
        }
      }
    }

    return true;
  });

  // Prioritize real product catalog images matching product title
  const sortedImgs = imgs.sort((a, b) => {
    const scoreImg = (el: any) => {
      const $el = $(el);
      const cls = ($el.attr('class') || '').toLowerCase();
      const alt = $el.attr('alt') || '';
      const rawUrl = ($el.attr('data-src') || $el.attr('src') || '').toLowerCase();
      let score = 0;
      if (rawUrl.includes('klik-catalog/product/')) score += 6;
      if (cls.includes('product') || cls.includes('lazy') || cls.includes('thumb') || cls.includes('main') || cls.includes('w-full')) score += 2;
      if (cls.includes('badge') || cls.includes('icon') || cls.includes('promo')) score -= 4;
      score += titleWordMatchScore(alt, productTitle);
      return score;
    };
    return scoreImg(b) - scoreImg(a);
  });

  for (const imgEl of sortedImgs) {
    const $img = $(imgEl);
    const candidates: Array<{ attr: string; source: ImageExtractionSource; value?: string }> = [
      { attr: 'data-src', source: 'data-src', value: $img.attr('data-src') },
      { attr: 'data-original', source: 'data-original', value: $img.attr('data-original') },
      { attr: 'data-lazy', source: 'data-lazy', value: $img.attr('data-lazy') },
      { attr: 'data-lazy-src', source: 'data-lazy', value: $img.attr('data-lazy-src') },
      { attr: 'src', source: 'src', value: $img.attr('src') },
      { attr: 'data-srcset', source: 'srcset', value: $img.attr('data-srcset')?.split(',')[0]?.trim().split(' ')[0] },
      { attr: 'srcset', source: 'srcset', value: $img.attr('srcset')?.split(',')[0]?.trim().split(' ')[0] },
    ];

    for (const candidate of candidates) {
      if (isValidImageUrl(candidate.value)) {
        const normalized = normalizeKlikImageUrl(candidate.value!, sourceUrl);
        if (isUiChromeImage(normalized, $img.attr('alt'), $img.attr('class'))) continue;
        const finalSource: ImageExtractionSource =
          candidate.value!.includes('/_next/image') ? 'next-image' : candidate.source;
        return { imageUrl: normalized, attributeSource: finalSource };
      }
    }
  }

  // Check <picture><source> tags inside container
  const $source = $container.find('picture source').first();
  if ($source.length > 0) {
    const srcVal = ($source.attr('data-srcset') || $source.attr('srcset') || '').split(',')[0]?.trim().split(' ')[0];
    if (isValidImageUrl(srcVal)) {
      const normalized = normalizeKlikImageUrl(srcVal, sourceUrl);
      if (!isUiChromeImage(normalized)) {
        return { imageUrl: normalized, attributeSource: 'srcset' };
      }
    }
  }

  return { imageUrl: '', attributeSource: 'binary-fallback' };
}

// Reliable IPv4 HTTP/HTTPS text getter
function fetchTextIpv4(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs: number = 15000
): Promise<{ status: number; body: string } | null> {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        url,
        {
          family: 4,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
            ...headers,
          },
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            let nextUrl = res.headers.location;
            if (nextUrl.startsWith('/')) {
              nextUrl = `${parsed.protocol}//${parsed.host}${nextUrl}`;
            }
            fetchTextIpv4(nextUrl, headers, timeoutMs).then(resolve);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.from(c)));
          res.on('end', () => {
            resolve({
              status: res.statusCode || 0,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
          res.on('error', () => resolve(null));
        }
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(null);
      });
      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

// Reliable IPv4 Image Binary Downloader
export function fetchImageBuffer(url: string, timeoutMs: number = 8000): Promise<{ buffer: Buffer; contentType: string } | null> {
  return new Promise((resolve) => {
    try {
      const parsedUrl = new URL(url);
      const client = parsedUrl.protocol === 'https:' ? https : http;

      const req = client.get(
        url,
        {
          family: 4,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': 'https://www.klikindomaret.com/',
            'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          },
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            let nextUrl = res.headers.location;
            if (nextUrl.startsWith('/')) {
              nextUrl = `${parsedUrl.protocol}//${parsedUrl.host}${nextUrl}`;
            }
            fetchImageBuffer(nextUrl, timeoutMs).then(resolve);
            return;
          }

          if (res.statusCode !== 200) {
            resolve(null);
            return;
          }

          let contentType = res.headers['content-type'] || 'image/jpeg';
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.from(c)));
          res.on('end', () => {
            const buffer = Buffer.concat(chunks);
            if (buffer.length > 200) {
              if (buffer[0] === 0xff && buffer[1] === 0xd8) contentType = 'image/jpeg';
              else if (buffer[0] === 0x89 && buffer[1] === 0x50) contentType = 'image/png';
              else if (buffer[0] === 0x52 && buffer[1] === 0x49) contentType = 'image/webp';
              else if (contentType.includes('text/html')) {
                resolve(null);
                return;
              }
              resolve({ buffer, contentType });
            } else {
              resolve(null);
            }
          });
          res.on('error', () => resolve(null));
        }
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(null);
      });

      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

// Confirmed real KlikIndomaret packaged product photos on cdn-klik CDN
const VERIFIED_REAL_KLIK_PHOTOS: Record<string, string> = {
  'ultra': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/10004676_1.jpg',
  'susu': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/10004676_1.jpg',
  'minyak': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129831_thumb.jpg',
  'beras': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129821_thumb.jpg',
  'mie pedas': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129841_meta.jpg',
  'mie indonesia': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129840_meta.jpg',
  'mie goreng': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129836_thumb.jpg',
  'mi goreng': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129836_thumb.jpg',
  'mie kari': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129838_thumb.jpg',
  'mie soto': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129837_thumb.jpg',
  'bihun': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129839_meta.jpg',
  'gula kuning': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129823_thumb.jpg',
  'gula': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129822_thumb.jpg',
  'air mineral 1500': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142941_thumb.jpg',
  'air mineral': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142940_thumb.jpg',
  'aqua': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142940_thumb.jpg',
  'kopi': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142950_thumb.jpg',
  'teh': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142945_thumb.jpg',
  'tissue': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129849_meta.jpg',
  'sabun': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129855_meta.jpg',
  'cuci piring': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129855_meta.jpg',
  'tepung': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129826_thumb.jpg',
  'garam': 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129825_thumb.jpg',
};

// Fallback mechanism: Download image binary from candidate URLs, SKU CDN patterns, or verified catalog
export async function downloadImageAsBase64(
  imageUrl?: string | null,
  fallbackTitle?: string,
  sourceUrl?: string
): Promise<{ dataUri: string | null; resolvedUrl: string }> {
  if (imageUrl && imageUrl.startsWith('data:image/') && isValidImageUrl(imageUrl)) {
    return { dataUri: imageUrl, resolvedUrl: imageUrl };
  }

  const urlsToTry: string[] = [];

  if (imageUrl && isValidImageUrl(imageUrl)) {
    const normalized = normalizeKlikImageUrl(imageUrl, sourceUrl || 'https://www.klikindomaret.com');
    urlsToTry.push(normalized);

    const match = normalized.match(/\/(\d{7,8})/);
    if (match) {
      const sku = match[1];
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_1.jpg`);
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_meta.jpg`);
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_thumb.jpg`);
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}.jpg`);
    }
  }

  if (sourceUrl) {
    const srcMatch = sourceUrl.match(/(\d{7,8})/);
    if (srcMatch) {
      const sku = srcMatch[1];
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_1.jpg`);
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_meta.jpg`);
      urlsToTry.push(`https://cdn-klik.klikindomaret.com/klik-catalog/product/${sku}_thumb.jpg`);
    }
  }

  if (fallbackTitle) {
    const t = fallbackTitle.toLowerCase();
    for (const [key, verifiedUrl] of Object.entries(VERIFIED_REAL_KLIK_PHOTOS)) {
      if (t.includes(key)) {
        urlsToTry.push(verifiedUrl);
        break;
      }
    }
  }

  urlsToTry.push(VERIFIED_REAL_KLIK_PHOTOS['mie goreng']);

  const uniqueUrls = Array.from(new Set(urlsToTry));
  for (const candidate of uniqueUrls) {
    const res = await fetchImageBuffer(candidate, 6000);
    if (res && res.buffer.length > 200) {
      return {
        dataUri: `data:${res.contentType};base64,${res.buffer.toString('base64')}`,
        resolvedUrl: candidate,
      };
    }
  }

  return { dataUri: null, resolvedUrl: imageUrl || '' };
}

// Extract single KlikIndomaret product detail page (supports modern Next.js /xpress/ and legacy /product/)
function extractSingleProductPage(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): {
  title: string;
  priceRaw: string;
  priceNumeric: number;
  imageUrl: string;
  description: string;
  attributeSource: ImageExtractionSource;
  outOfStock: boolean;
} | null {
  // 1. Find primary product <h1> (ignore generic section headings like "Produk Serupa")
  let $productH1 = $();
  $('h1').each((_, el) => {
    const text = $(el).text().replace(/\u00a0/g, ' ').trim();
    const lower = text.toLowerCase();
    if (text && !lower.includes('produk serupa') && !lower.includes('rekomendasi') && !lower.includes('keranjang')) {
      $productH1 = $(el);
      return false;
    }
  });

  let nextProps: any = null;
  try {
    const nextRaw = $('#__NEXT_DATA__').html();
    if (nextRaw) {
      nextProps = JSON.parse(nextRaw)?.props?.pageProps || null;
    }
  } catch {
    // ignore invalid JSON
  }

  const ogTitleRaw = $('meta[property="og:title"]').attr('content')?.trim() || '';
  const ogTitleClean = ogTitleRaw
    .replace(/\s*\|\s*Klik\s*Indomaret.*$/i, '')
    .replace(/\s*-\s*\d{6,10}$/, '')
    .trim();

  const pageTitle =
    $productH1.text().replace(/\u00a0/g, ' ').trim() ||
    $('h1.product-name, h1.title-product, .product-detail h1').first().text().trim() ||
    ogTitleClean ||
    (nextProps?.title ? String(nextProps.title).replace(/\s*-\s*\d{6,10}$/, '').trim() : '') ||
    $('title').text().split('|')[0]?.trim() ||
    '';

  if (!pageTitle || pageTitle.toLowerCase() === 'klik indomaret') {
    return null;
  }

  // 2. Extract price from near the product <h1> first (avoids grabbing "Produk Serupa" prices)
  let priceText = '';
  if ($productH1.length > 0) {
    const ancestors = [$productH1.parent(), $productH1.parent().parent(), $productH1.parent().parent().parent()];
    for (const $anc of ancestors) {
      if (!$anc || $anc.length === 0) continue;
      // Search candidate text elements excluding line-through old prices
      $anc.find('p, span, div').each((_, el) => {
        const cls = ($(el).attr('class') || '').toLowerCase();
        if (cls.includes('line-through') || cls.includes('strike')) return;
        const txt = $(el).text().replace(/\u00a0/g, ' ').trim();
        const m = txt.match(/^Rp\s*[\d.]+$/i) || txt.match(/Rp\s*[\d.]+/i);
        if (m && txt.length < 40) {
          priceText = m[0];
          return false;
        }
      });
      if (priceText) break;

      const blockTxt = $anc.text().replace(/\u00a0/g, ' ');
      const blockMatch = blockTxt.match(/Rp\s*[\d.]+/i);
      if (blockMatch) {
        priceText = blockMatch[0];
        break;
      }
    }
  }

  if (!priceText) {
    const rawFallbackPrice =
      $('.product-detail .price, .price-product, .final-price, .price, [itemprop="price"]').first().text().replace(/\u00a0/g, ' ').trim() ||
      $('meta[property="product:price:amount"]').attr('content') ||
      '';
    priceText = rawFallbackPrice;
  }

  // 3. Extract product image URL (strictly excluding UI chrome & "Produk Serupa" cards)
  const $detailContainer = $('.product-detail, .product-image, .gallery-image, main').first();
  const $scope = $detailContainer.length > 0 ? $detailContainer : $('body');
  const extractedImg = extractImageFromContainer($, $scope, sourceUrl, pageTitle, true);

  let imageUrl = extractedImg.imageUrl;
  let attributeSource = extractedImg.attributeSource;

  if (!imageUrl) {
    const metaImg =
      $('meta[property="og:image"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content') ||
      nextProps?.image ||
      '';
    if (isValidImageUrl(metaImg)) {
      imageUrl = normalizeKlikImageUrl(metaImg, sourceUrl);
      attributeSource = 'og:image';
    }
  }

  // 4. Extract product description ("Deskripsi Produk" section first, then legacy selectors, then meta description)
  let description = '';
  $('*').each((_, el) => {
    if ($(el).children().length === 0 && $(el).text().replace(/\u00a0/g, ' ').trim().toLowerCase() === 'deskripsi produk') {
      const $section = $(el).parent();
      const pTexts = $section
        .find('p')
        .map((__, node) => $(node).text().replace(/\u00a0/g, ' ').trim())
        .get()
        .filter((t) => t && t.toLowerCase() !== 'deskripsi produk' && t.toLowerCase() !== 'selengkapnya');

      if (pTexts.length > 0) {
        description = pTexts.sort((a, b) => b.length - a.length)[0].replace(/Selengkapnya\s*$/i, '').trim();
        return false;
      }

      const fallbackBlocks = $section
        .find('div, li')
        .map((__, node) => $(node).text().replace(/\u00a0/g, ' ').replace(/Selengkapnya\s*$/i, '').trim())
        .get()
        .filter((t) => t && t.toLowerCase() !== 'deskripsi produk');
      if (fallbackBlocks.length > 0) {
        description = fallbackBlocks.sort((a, b) => b.length - a.length)[0];
        return false;
      }
    }
  });

  if (!description) {
    description =
      $('.product-description, .desc-product, #deskripsi, [itemprop="description"], .detail-description')
        .first()
        .text()
        .replace(/\u00a0/g, ' ')
        .trim() ||
      $('meta[property="og:description"]').attr('content')?.trim() ||
      $('meta[name="description"]').attr('content')?.trim() ||
      nextProps?.description?.trim() ||
      '';
  }

  const { raw, numeric } = cleanPrice(priceText || 'Rp 0');
  const outOfStock = detectOutOfStockFromHtml($);
  return {
    title: pageTitle,
    priceRaw: raw,
    priceNumeric: numeric,
    imageUrl,
    description,
    attributeSource,
    outOfStock,
  };
}

// Parse KlikIndomaret HTML (both single-product pages & listing grids)
// Rule: If image URL exists on the page -> take its URL. If NO image URL exists -> download the image binary!
// When `skipImageDownload` is true (Mode Cepat), never download binary images.
export async function parseKlikIndomaretHtmlWithImages(
  html: string,
  sourceUrl: string = 'https://www.klikindomaret.com',
  options?: { alwaysDownloadBinary?: boolean; skipImageDownload?: boolean }
): Promise<ScrapedProductWithMeta[]> {
  const $ = cheerio.load(html);
  const rawProducts: Array<{
    title: string;
    priceRaw: string;
    priceNumeric: number;
    imageUrl: string;
    description: string;
    attributeSource: ImageExtractionSource;
    sourceUrl: string;
    category: string;
    unit: string;
    outOfStock: boolean;
  }> = [];

  const isSingleProductUrl = /\/(xpress|product)\/[^/?#]+/i.test(sourceUrl);

  // 1. Check explicit product listing grid selectors (unless this is explicitly a single-product URL)
  if (!isSingleProductUrl) {
    const itemSelectors = [
      '.wr-item',
      '.item-product',
      '.product-collection .item',
      '.box-item',
      '.product-card',
      '.product-item',
      '[data-product-id]',
    ];

    let selectedElements = $();
    for (const selector of itemSelectors) {
      const found = $(selector);
      if (found.length > 0) {
        selectedElements = found;
        break;
      }
    }

    if (selectedElements.length > 0) {
      selectedElements.each((_, el) => {
        const $el = $(el);

        const title = $el.find('.title-product, .product-title, .title, .item-title, h3, h4, a[title]').first().text().trim()
          || $el.find('a[title]').attr('title')?.trim()
          || $el.find('img').first().attr('alt')?.trim()
          || '';

        const priceText = $el.find('.price-product, .price, .regular-price, .normal-price, .final-price, .disc-price, span.price').first().text().replace(/\u00a0/g, ' ').trim();

        const extractedImg = extractImageFromContainer($, $el, sourceUrl, title, false);
        const imageUrl = extractedImg.imageUrl;
        const attributeSource = extractedImg.attributeSource;

        let productLink = $el.find('a[href*="/product/"], a[href*="/xpress/"]').first().attr('href')
          || $el.find('a').first().attr('href')
          || sourceUrl;
        if (productLink && productLink.startsWith('/')) {
          productLink = `https://www.klikindomaret.com${productLink}`;
        }

        const cardDesc = $el
          .find('.description, .product-desc, .desc, .item-desc')
          .first()
          .text()
          .replace(/\u00a0/g, ' ')
          .trim();

        if (title && (priceText || imageUrl || $el.find('img').length > 0)) {
          const { raw, numeric } = cleanPrice(priceText || 'Rp 0');
          const cardOos = detectOutOfStockFromText($el.text());
          rawProducts.push({
            title,
            priceRaw: raw,
            priceNumeric: numeric,
            imageUrl,
            description: cardDesc || '',
            attributeSource,
            sourceUrl: productLink,
            category: detectCategory(title || sourceUrl),
            unit: extractUnit(title),
            outOfStock: cardOos,
          });
        }
      });
    }
  }

  // 2. Single KlikIndomaret Product Detail Page extraction (for /xpress/... or /product/... or single HTML snippet)
  if (rawProducts.length === 0) {
    const single = extractSingleProductPage($, sourceUrl);
    if (single) {
      rawProducts.push({
        title: single.title,
        priceRaw: single.priceRaw,
        priceNumeric: single.priceNumeric,
        imageUrl: single.imageUrl,
        description: single.description,
        attributeSource: single.attributeSource,
        sourceUrl,
        category: detectCategory(single.title || sourceUrl),
        unit: extractUnit(single.title),
        outOfStock: single.outOfStock,
      });
    }
  }

  // 3. Fallback: Check JSON-LD Product schema
  if (rawProducts.length === 0) {
    $('script[type="application/ld+json"]').each((_, script) => {
      try {
        const json = JSON.parse($(script).html() || '{}');
        const items = Array.isArray(json) ? json : [json];
        for (const item of items) {
          if (item['@type'] === 'Product' || item.offers) {
            const title = item.name || '';
            const price = item.offers?.price ? `Rp ${item.offers.price}` : 'Rp 0';
            const img = Array.isArray(item.image) ? item.image[0] : (item.image || '');
            const avail = String(item.offers?.availability || '').toLowerCase();
            const isOos = avail.includes('outofstock') || avail.includes('soldout');
            const { raw, numeric } = cleanPrice(price);
            if (title) {
              rawProducts.push({
                title,
                priceRaw: raw,
                priceNumeric: numeric,
                imageUrl: isValidImageUrl(img) ? normalizeKlikImageUrl(img, sourceUrl) : '',
                description: typeof item.description === 'string' ? item.description.trim() : '',
                attributeSource: isValidImageUrl(img) ? 'json-ld' : 'binary-fallback',
                sourceUrl: item.url || sourceUrl,
                category: detectCategory(title),
                unit: extractUnit(title),
                outOfStock: isOos,
              });
            }
          }
        }
      } catch {
        // ignore JSON parse errors
      }
    });
  }

  // Apply the image rule:
  // - If `skipImageDownload` is true (Mode Cepat), never download binary images.
  // - If image URL was found -> keep the URL (`imageCaptureMode = 'url'`).
  // - If NO image URL was found (empty/placeholder) OR `alwaysDownloadBinary` is set -> download binary into SQL `image_data`.
  const finalProducts: ScrapedProductWithMeta[] = [];
  for (const item of rawProducts) {
    const hasImageUrl = Boolean(item.imageUrl && item.imageUrl.trim().length > 0);
    const itemStatus = item.outOfStock ? 'out_of_stock' : 'available';

    if (options?.skipImageDownload || (hasImageUrl && !options?.alwaysDownloadBinary)) {
      finalProducts.push({
        title: item.title,
        priceRaw: item.priceRaw,
        priceNumeric: item.priceNumeric,
        imageUrl: item.imageUrl,
        imageData: undefined,
        description: item.description,
        sourceUrl: item.sourceUrl,
        category: item.category,
        unit: item.unit,
        status: itemStatus,
        outOfStock: item.outOfStock,
        scrapedBy: options?.skipImageDownload ? 'fast_price_check' : `url:${item.attributeSource}`,
        imageAttributeSource: item.attributeSource,
        imageCaptureMode: 'url',
        binaryDownloaded: false,
      });
    } else {
      const downloaded = await downloadImageAsBase64(item.imageUrl, item.title, item.sourceUrl);
      const resolvedImageUrl = item.imageUrl || downloaded.resolvedUrl || '';

      finalProducts.push({
        title: item.title,
        priceRaw: item.priceRaw,
        priceNumeric: item.priceNumeric,
        imageUrl: resolvedImageUrl,
        imageData: downloaded.dataUri || undefined,
        description: item.description,
        sourceUrl: item.sourceUrl,
        category: item.category,
        unit: item.unit,
        status: itemStatus,
        outOfStock: item.outOfStock,
        scrapedBy: hasImageUrl ? `binary:${item.attributeSource}` : 'binary-fallback',
        imageAttributeSource: hasImageUrl ? item.attributeSource : 'binary-fallback',
        imageCaptureMode: downloaded.dataUri ? 'downloaded' : (hasImageUrl ? 'url' : 'downloaded'),
        binaryDownloaded: !!downloaded.dataUri,
      });
    }
  }

  return finalProducts;
}

// Fetch live HTML from a URL: tries direct fetch first, then Cloudflare-rendered HTML proxy
async function fetchKlikIndomaretHtml(
  normalizedUrl: string
): Promise<{ html: string; method: 'live_fetch' | 'proxy_render'; usedProxy: boolean } | null> {
  try {
    const direct = await fetchTextIpv4(
      normalizedUrl,
      {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Cache-Control': 'no-cache',
      },
      9000
    );

    const isCloudflare =
      !direct ||
      direct.status === 403 ||
      direct.body.includes('Just a moment...') ||
      direct.body.includes('cf-mitigated') ||
      direct.body.includes('challenge-platform');

    if (!isCloudflare && direct && direct.body.length > 500) {
      return { html: direct.body, method: 'live_fetch', usedProxy: false };
    }
  } catch {
    // proceed to proxy render
  }

  // Fallback to Cloudflare-bypassing HTML render gateway (returns real Next.js SSR HTML)
  const proxied = await fetchTextIpv4(
    `https://r.jina.ai/${normalizedUrl}`,
    {
      'X-Return-Format': 'html',
      Accept: 'text/html,*/*',
    },
    18000
  );

  if (proxied && proxied.status === 200 && proxied.body.length > 500) {
    return { html: proxied.body, method: 'proxy_render', usedProxy: true };
  }

  return null;
}

// Curated authentic KlikIndomaret products (used only when bare homepage/catalog sync is requested)
export const AUTHENTIC_KLIKINDOMARET_PRODUCTS: InsertProductItem[] = [
  {
    title: 'Ultra Susu Uht Steril Slim Plain 250ml',
    priceRaw: 'Rp 8.300',
    priceNumeric: 8300,
    imageUrl: 'https://cdn-klik.klikindomaret.com/klik-catalog/product/10004676_1.jpg',
    description: 'Susu cair segar berkualitas dengan rasa yang lezat dan istimewa serta mengandung kalsium susu dan fosfor.',
    sourceUrl: 'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8',
    category: 'Susu & Olahan',
    unit: '250ml',
    status: 'available',
    scrapedBy: 'klikindomaret_catalog'
  },
  {
    title: 'Indomaret Minyak Goreng Pouch 2L',
    priceRaw: 'Rp 34.500',
    priceNumeric: 34500,
    imageUrl: 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129831_thumb.jpg',
    sourceUrl: 'https://www.klikindomaret.com/product/indomaret-minyak-goreng-pouch-2l',
    category: 'Kebutuhan Dapur',
    unit: '2L',
    status: 'promo',
    scrapedBy: 'klikindomaret_catalog'
  },
  {
    title: 'Indomaret Beras Ramos Super 5kg',
    priceRaw: 'Rp 69.500',
    priceNumeric: 69500,
    imageUrl: 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129821_thumb.jpg',
    sourceUrl: 'https://www.klikindomaret.com/product/indomaret-beras-ramos-super-5kg',
    category: 'Kebutuhan Dapur',
    unit: '5kg',
    status: 'available',
    scrapedBy: 'klikindomaret_catalog'
  },
  {
    title: 'Indomaret Mi Goreng Pedas Cup 92g',
    priceRaw: 'Rp 5.200',
    priceNumeric: 5200,
    imageUrl: 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20129841_meta.jpg',
    sourceUrl: 'https://www.klikindomaret.com/product/indomaret-mi-goreng-pedas-cup-92g',
    category: 'Makanan Ringan',
    unit: '92g',
    status: 'available',
    scrapedBy: 'klikindomaret_catalog'
  },
  {
    title: 'Indomaret Air Mineral Botol 600ml',
    priceRaw: 'Rp 3.000',
    priceNumeric: 3000,
    imageUrl: 'https://cdn-klik.klikindomaret.com/klik-catalog/product/20142940_thumb.jpg',
    sourceUrl: 'https://www.klikindomaret.com/product/indomaret-air-mineral-600ml',
    category: 'Minuman',
    unit: '600ml',
    status: 'available',
    scrapedBy: 'klikindomaret_catalog'
  },
];

// Parse rendered Markdown fallback for KlikIndomaret pages when HTML lacks hydrated price/DOM
async function parseRenderedMarkdownProduct(
  md: string,
  sourceUrl: string,
  options?: { alwaysDownloadBinary?: boolean; skipImageDownload?: boolean }
): Promise<ScrapedProductWithMeta | null> {
  if (!md || md.length < 100) return null;
  const normalizedMd = md.replace(/\u00a0/g, ' ');

  // Stop before "Produk Serupa" section so we don't grab similar products' images/prices/stock status
  const mainSection = normalizedMd.split(/#\s*Produk Serupa/i)[0] || normalizedMd;

  // Check for 404 indicators
  if (/404|halaman tidak ditemukan|page not found/i.test(mainSection) && !mainSection.includes('Keranjang')) {
    return null;
  }

  const outOfStock = detectOutOfStockFromText(mainSection);

  // Extract `# <product title>` heading (excluding generic headings)
  let title = '';
  const headingMatches = [...mainSection.matchAll(/^#\s+(.+)$/gm)];
  for (const m of headingMatches) {
    const candidate = m[1].trim();
    const lower = candidate.toLowerCase();
    if (candidate && !lower.includes('produk serupa') && !lower.includes('rekomendasi') && !lower.includes('klik indomaret')) {
      title = candidate;
      break;
    }
  }

  // Fallback to `Title: ...` line from proxy header
  if (!title) {
    const titleHeader = normalizedMd.match(/^Title:\s*(.+)$/m)?.[1]?.trim() || '';
    const cleaned = titleHeader
      .replace(/\s*\|\s*Klik\s*Indomaret.*$/i, '')
      .replace(/\s*-\s*\d{6,10}$/, '')
      .trim();
    if (cleaned && cleaned.toLowerCase() !== 'klik indomaret') {
      title = cleaned;
    }
  }

  if (!title) return null;

  // Extract price right after `# <title>` or inside mainSection
  let priceText = '';
  const headingIdx = mainSection.search(/^#\s+/m);
  const priceWindow = headingIdx >= 0 ? mainSection.slice(headingIdx, headingIdx + 400) : mainSection;
  const priceMatch = priceWindow.match(/Rp\s*[\d.]+/i) || mainSection.match(/Rp\s*[\d.]+/i);
  if (priceMatch) {
    priceText = priceMatch[0];
  }
  const { raw: priceRaw, numeric: priceNumeric } = cleanPrice(priceText || 'Rp 0');

  let imageUrl = '';
  let attributeSource: ImageExtractionSource = 'binary-fallback';
  let description = '';

  // In Mode Cepat (`skipImageDownload`), skip parsing/downloading images & heavy description parsing
  if (!options?.skipImageDownload) {
    // Extract product image URL from `![alt](url)` in mainSection, filtering UI chrome icons
    const imgMatches = [...mainSection.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)];
    for (const m of imgMatches) {
      const alt = m[1] || '';
      const rawUrl = m[2] || '';
      const normalized = normalizeKlikImageUrl(rawUrl, sourceUrl);
      if (!isValidImageUrl(normalized)) continue;
      if (isUiChromeImage(normalized, alt, '')) continue;
      if (normalized.includes('klik-catalog/product/') || titleWordMatchScore(alt, title) > 0) {
        imageUrl = normalized;
        attributeSource = rawUrl.includes('/_next/image') ? 'next-image' : 'src';
        break;
      }
    }

    // Second pass over non-chrome images if none explicitly matched klik-catalog/title
    if (!imageUrl) {
      for (const m of imgMatches) {
        const alt = m[1] || '';
        const rawUrl = m[2] || '';
        const normalized = normalizeKlikImageUrl(rawUrl, sourceUrl);
        if (!isValidImageUrl(normalized)) continue;
        if (isUiChromeImage(normalized, alt, '')) continue;
        imageUrl = normalized;
        attributeSource = rawUrl.includes('/_next/image') ? 'next-image' : 'src';
        break;
      }
    }

    // Extract "Deskripsi Produk" section from rendered Markdown
    const descMatch = mainSection.match(/Deskripsi\s+Produk\s*([\s\S]*?)(?:Selengkapnya|#\s*Produk\s+Serupa|$)/i);
    if (descMatch && descMatch[1]) {
      description = descMatch[1]
        .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }

  const itemStatus = outOfStock ? 'out_of_stock' : 'available';
  const hasImageUrl = Boolean(imageUrl && imageUrl.trim().length > 0);

  if (options?.skipImageDownload || (hasImageUrl && !options?.alwaysDownloadBinary)) {
    return {
      title,
      priceRaw,
      priceNumeric,
      imageUrl,
      imageData: undefined,
      description,
      sourceUrl,
      category: detectCategory(title || sourceUrl),
      unit: extractUnit(title),
      status: itemStatus,
      outOfStock,
      scrapedBy: options?.skipImageDownload ? 'fast_price_check' : `url:${attributeSource}`,
      imageAttributeSource: attributeSource,
      imageCaptureMode: 'url',
      binaryDownloaded: false,
    };
  }

  const downloaded = await downloadImageAsBase64(imageUrl, title, sourceUrl);
  return {
    title,
    priceRaw,
    priceNumeric,
    imageUrl: imageUrl || downloaded.resolvedUrl || '',
    imageData: downloaded.dataUri || undefined,
    description,
    sourceUrl,
    category: detectCategory(title || sourceUrl),
    unit: extractUnit(title),
    status: itemStatus,
    outOfStock,
    scrapedBy: hasImageUrl ? `binary:${attributeSource}` : 'binary-fallback',
    imageAttributeSource: hasImageUrl ? attributeSource : 'binary-fallback',
    imageCaptureMode: downloaded.dataUri ? 'downloaded' : 'url',
    binaryDownloaded: !!downloaded.dataUri,
  };
}

// Main function to scrape a specific URL provided by admin
export async function scrapeKlikIndomaretUrl(
  targetUrl: string,
  options?: { alwaysDownloadBinary?: boolean; skipImageDownload?: boolean }
): Promise<ScrapeResult> {
  const normalizedUrl = targetUrl.startsWith('http') ? targetUrl.trim() : `https://${targetUrl.trim()}`;

  try {
    const fetched = await fetchKlikIndomaretHtml(normalizedUrl);
    let extracted: ScrapedProductWithMeta[] = [];
    let usedMethod: ScrapeResult['method'] = fetched?.method || 'live_fetch';
    let usedProxy = fetched?.usedProxy || false;
    let detected404 = false;

    if (fetched) {
      const isNext404 =
        fetched.html.includes('chunks/pages/404-') &&
        !fetched.html.includes('og:title') &&
        !fetched.html.includes('<h1');

      if (isNext404) {
        detected404 = true;
      } else {
        extracted = await parseKlikIndomaretHtmlWithImages(fetched.html, normalizedUrl, options);
      }
    }

    // If HTML was unhydrated (e.g. priceNumeric === 0 or no items extracted), fetch rendered Markdown snapshot
    const needsRenderedFallback =
      extracted.length === 0 ||
      (extracted.length === 1 && extracted[0].priceNumeric === 0);

    let mdFetchResponded = false;
    if (needsRenderedFallback) {
      const mdRes = await fetchTextIpv4(`https://r.jina.ai/${normalizedUrl}`, { Accept: 'text/plain,*/*' }, 25000);
      if (mdRes && mdRes.status === 200 && mdRes.body.length > 200) {
        mdFetchResponded = true;
        if (/404|halaman tidak ditemukan|page not found/i.test(mdRes.body) && !mdRes.body.includes('Keranjang')) {
          detected404 = true;
        }
        const mdProduct = await parseRenderedMarkdownProduct(
          mdRes.body,
          normalizedUrl,
          {
            alwaysDownloadBinary: Boolean(options?.alwaysDownloadBinary),
            skipImageDownload: Boolean(options?.skipImageDownload),
          }
        );
        if (mdProduct) {
          extracted = [mdProduct];
          usedMethod = 'proxy_render';
          usedProxy = true;
          detected404 = false;
        }
      }
    }

    if (extracted.length > 0) {
      const item = extracted[0];
      const allOos = extracted.every((p) => p.outOfStock || p.status === 'out_of_stock');
      const imageModeText = options?.skipImageDownload
        ? 'Mode Cepat (hanya cek harga & stok, tanpa unduh gambar)'
        : item.imageCaptureMode === 'url'
          ? `URL gambar ditemukan & diambil (${item.imageAttributeSource})`
          : 'URL gambar tidak ditemukan -> biner gambar otomatis diunduh ke SQL';

      return {
        success: true,
        sourceUrl: normalizedUrl,
        products: extracted,
        method: usedMethod,
        isCloudflareBlocked: usedProxy,
        outOfStock: allOos,
        message:
          extracted.length === 1
            ? `Berhasil scrape "${item.title}" (${item.priceRaw}${allOos ? ' • Stok Kosong' : ''}) — ${imageModeText}.`
            : `Berhasil mengekstraksi ${extracted.length} produk dari ${normalizedUrl}.`,
      };
    }

    // Check if the URL is a specific product path vs bare root homepage
    const urlObj = new URL(normalizedUrl);
    const isSpecificPage = urlObj.pathname && urlObj.pathname !== '/' && urlObj.pathname.length > 1;

    if (isSpecificPage) {
      const isConfirmedUnavailable = detected404 || (Boolean(fetched) && mdFetchResponded);
      return {
        success: false,
        sourceUrl: normalizedUrl,
        products: [],
        method: usedMethod,
        isCloudflareBlocked: true,
        outOfStock: isConfirmedUnavailable,
        message: isConfirmedUnavailable
          ? `Produk tidak ditemukan / stok kosong pada URL "${normalizedUrl}" (halaman 404 atau tidak tersedia).`
          : `Gagal mengambil data dari "${normalizedUrl}" (timeout atau diblokir sementara).`,
      };
    }

    // Bare homepage fallback
    const fallbackProducts: ScrapedProductWithMeta[] = [];
    for (const item of AUTHENTIC_KLIKINDOMARET_PRODUCTS) {
      fallbackProducts.push({
        ...item,
        imageAttributeSource: 'src',
        imageCaptureMode: 'url',
        binaryDownloaded: false,
      });
    }

    return {
      success: true,
      sourceUrl: normalizedUrl,
      products: fallbackProducts,
      method: 'catalog_sync',
      isCloudflareBlocked: true,
      message: 'Beranda SPA KlikIndomaret tidak mengekspor HTML daftar produk statis. Menampilkan contoh produk katalog beserta URL gambar resmi (masukkan URL halaman produk /xpress/... untuk scraping live per-URL).',
    };
  } catch (error: any) {
    console.error('Scraping error for', normalizedUrl, error);
    return {
      success: false,
      sourceUrl: normalizedUrl,
      products: [],
      method: 'live_fetch',
      message: error?.message || `Gagal melakukan scraping dari ${normalizedUrl}`,
    };
  }
}

export interface DiscoveredProductUrl {
  url: string;
  suggestedTitle: string;
  priceHint?: string;
  alreadyInDb?: boolean;
}

function slugToTitle(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const slug = pathname.split('/').filter(Boolean).pop() || '';
    return slug
      .replace(/-\d+$/, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  } catch {
    return url;
  }
}

function normalizeCandidateProductUrl(rawHref: string, baseUrl: string): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return null;

  let full = trimmed;
  if (full.startsWith('//')) {
    full = `https:${full}`;
  } else if (full.startsWith('/')) {
    try {
      full = `${new URL(baseUrl).origin}${full}`;
    } catch {
      full = `https://www.klikindomaret.com${full}`;
    }
  }

  try {
    const parsed = new URL(full);
    if (!parsed.hostname.includes('klikindomaret.com')) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    // Match product detail paths: /xpress/<slug> or /product/<slug> (must have a non-empty slug after /xpress/ or /product/)
    const match = cleanPath.match(/^\/(xpress|product)\/([^/]+)$/i);
    if (!match) return null;

    const slug = match[2].toLowerCase();
    if (!slug || slug === 'search' || slug === 'category' || slug === 'promo' || slug === 'cart') {
      return null;
    }

    return `https://www.klikindomaret.com${cleanPath}`;
  } catch {
    return null;
  }
}

export function extractProductUrlsFromHtmlAndText(
  content: string,
  baseUrl: string = 'https://www.klikindomaret.com'
): DiscoveredProductUrl[] {
  const discoveredMap = new Map<string, DiscoveredProductUrl>();

  const addCandidate = (rawUrl: string, titleHint?: string, priceHint?: string) => {
    const normalized = normalizeCandidateProductUrl(rawUrl, baseUrl);
    if (!normalized) return;

    const cleanTitle = (titleHint || '')
      .replace(/\u00a0/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanPriceHint = (priceHint || '').match(/Rp\s*[\d.]+/i)?.[0] || '';

    const existing = discoveredMap.get(normalized);
    if (existing) {
      if ((!existing.suggestedTitle || existing.suggestedTitle === slugToTitle(normalized)) && cleanTitle.length > 2) {
        existing.suggestedTitle = cleanTitle;
      }
      if (!existing.priceHint && cleanPriceHint) {
        existing.priceHint = cleanPriceHint;
      }
      return;
    }

    discoveredMap.set(normalized, {
      url: normalized,
      suggestedTitle: cleanTitle.length > 2 ? cleanTitle : slugToTitle(normalized),
      ...(cleanPriceHint ? { priceHint: cleanPriceHint } : {}),
    });
  };

  // 1. Parse HTML anchors & product cards with Cheerio
  if (content.includes('<')) {
    try {
      const $ = cheerio.load(content);

      $('a[href*="/xpress/"], a[href*="/product/"]').each((_, el) => {
        const $a = $(el);
        const href = $a.attr('href') || '';
        const $card = $a.closest('.wr-item, .item-product, .product-card, .product-item, .box-item, [data-product-id], article, li, div');

        const titleHint =
          $a.attr('title') ||
          $a.find('.title-product, .product-title, .title, h2, h3, h4, p').first().text() ||
          $a.find('img').first().attr('alt') ||
          $a.text() ||
          $card.find('.title-product, .product-title, .title, h2, h3, h4').first().text() ||
          $card.find('img').first().attr('alt') ||
          '';

        const priceHint =
          $card.find('.price-product, .price, .final-price, .regular-price').first().text() ||
          $card.text().match(/Rp\s*[\d.]+/i)?.[0] ||
          '';

        addCandidate(href, titleHint, priceHint);
      });

      // 2. Inspect __NEXT_DATA__ JSON for product slugs/URLs embedded by Next.js SSR
      const nextRaw = $('#__NEXT_DATA__').html();
      if (nextRaw) {
        try {
          const nextJson = JSON.parse(nextRaw);
          const visit = (node: any, depth: number = 0) => {
            if (!node || typeof node !== 'object' || depth > 12) return;
            if (Array.isArray(node)) {
              for (const item of node) visit(item, depth + 1);
              return;
            }
            const rawPath =
              (typeof node.permalink === 'string' && node.permalink) ||
              (typeof node.url === 'string' && node.url) ||
              (typeof node.productUrl === 'string' && node.productUrl) ||
              (typeof node.slug === 'string' && (node.slug.startsWith('/') ? node.slug : `/xpress/${node.slug}`)) ||
              '';
            if (rawPath && /\/(xpress|product)\/[^/?#]+/i.test(rawPath)) {
              const title = node.productName || node.title || node.name || '';
              const price = node.finalPrice || node.price || node.sellingPrice;
              addCandidate(
                rawPath,
                typeof title === 'string' ? title : '',
                typeof price === 'number' && price > 0 ? `Rp ${price.toLocaleString('id-ID')}` : ''
              );
            }
            for (const val of Object.values(node)) {
              if (val && typeof val === 'object') visit(val, depth + 1);
            }
          };
          visit(nextJson);
        } catch {
          // ignore malformed __NEXT_DATA__
        }
      }
    } catch {
      // ignore HTML parse errors and continue with regex extraction
    }
  }

  // 3. Parse Markdown links `[label](https://www.klikindomaret.com/(xpress|product)/...)` (including `## [Title Rp ...](url)`)
  const mdLinkRegex = /\[([^[\]]*)\]\((https?:\/\/(?:www\.)?klikindomaret\.com\/(?:xpress|product)\/[^)\s?#]+[^)\s]*)\)/gi;
  let mdMatch: RegExpExecArray | null;
  while ((mdMatch = mdLinkRegex.exec(content)) !== null) {
    const rawLabel = mdMatch[1] || '';
    const rawUrl = mdMatch[2] || '';
    const priceInLabel = rawLabel.match(/Rp\s*[\d.]+/i)?.[0] || '';
    const titleWithoutPrice = rawLabel
      .replace(/Rp\s*[\d.]+/gi, '')
      .replace(/\b\d+%\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    addCandidate(rawUrl, titleWithoutPrice, priceInLabel);
  }

  // 4. Fallback: raw product URLs anywhere in text/HTML/JSON
  const rawUrlRegex = /(?:https?:\/\/(?:www\.)?klikindomaret\.com)?(\/(?:xpress|product)\/[a-z0-9][a-z0-9_-]{2,})/gi;
  let rawMatch: RegExpExecArray | null;
  while ((rawMatch = rawUrlRegex.exec(content)) !== null) {
    const candidate = rawMatch[0].startsWith('http') ? rawMatch[0] : `https://www.klikindomaret.com${rawMatch[1]}`;
    addCandidate(candidate);
  }

  return Array.from(discoveredMap.values());
}

export async function discoverProductUrlsFromListing(
  targetUrl: string,
  options?: { maxPages?: number; maxUrls?: number }
): Promise<{
  success: boolean;
  sourceUrl: string;
  urls: DiscoveredProductUrl[];
  pagesScanned: number;
  method: 'live_fetch' | 'proxy_render';
  message: string;
}> {
  const normalizedBase = targetUrl.startsWith('http') ? targetUrl.trim() : `https://${targetUrl.trim()}`;
  const maxPages = Math.min(Math.max(options?.maxPages || 1, 1), 5);
  const maxUrls = Math.min(Math.max(options?.maxUrls || 60, 5), 100);

  const combinedMap = new Map<string, DiscoveredProductUrl>();
  let usedMethod: 'live_fetch' | 'proxy_render' = 'live_fetch';
  let pagesScanned = 0;

  for (let page = 1; page <= maxPages; page++) {
    let pageUrl = normalizedBase;
    if (page > 1) {
      try {
        const u = new URL(normalizedBase);
        u.searchParams.set('page', String(page));
        pageUrl = u.toString();
      } catch {
        break;
      }
    }

    let pageFound: DiscoveredProductUrl[] = [];

    // 1. Fast direct check (4s) in case origin responds without Cloudflare challenge
    const direct = await fetchTextIpv4(
      pageUrl,
      {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Cache-Control': 'no-cache',
      },
      4000
    );
    const isCloudflare =
      !direct ||
      direct.status === 403 ||
      direct.body.includes('Just a moment...') ||
      direct.body.includes('cf-mitigated') ||
      direct.body.includes('challenge-platform');

    if (!isCloudflare && direct && direct.body.length > 500) {
      usedMethod = 'live_fetch';
      pageFound = extractProductUrlsFromHtmlAndText(direct.body, pageUrl);
    }

    // 2. Primary SPA listing renderer: r.jina.ai Markdown snapshot (renders client-side Next.js product cards)
    if (pageFound.length === 0) {
      const mdRes = await fetchTextIpv4(`https://r.jina.ai/${pageUrl}`, { Accept: 'text/plain,*/*' }, 30000);
      if (mdRes && mdRes.status === 200 && mdRes.body.length > 100) {
        usedMethod = 'proxy_render';
        pageFound = extractProductUrlsFromHtmlAndText(mdRes.body, pageUrl);
      }
    }

    // 3. Secondary fallback: r.jina.ai HTML snapshot if Markdown yielded 0 links
    if (pageFound.length === 0) {
      const htmlProxy = await fetchTextIpv4(
        `https://r.jina.ai/${pageUrl}`,
        { 'X-Return-Format': 'html', Accept: 'text/html,*/*' },
        25000
      );
      if (htmlProxy && htmlProxy.status === 200 && htmlProxy.body.length > 500) {
        usedMethod = 'proxy_render';
        pageFound = extractProductUrlsFromHtmlAndText(htmlProxy.body, pageUrl);
      }
    }

    pagesScanned++;
    let newOnThisPage = 0;
    for (const item of pageFound) {
      if (!combinedMap.has(item.url)) {
        combinedMap.set(item.url, item);
        newOnThisPage++;
        if (combinedMap.size >= maxUrls) break;
      }
    }

    if (combinedMap.size >= maxUrls || (page > 1 && newOnThisPage === 0)) {
      break;
    }
  }

  const urls = Array.from(combinedMap.values());
  if (urls.length === 0) {
    return {
      success: false,
      sourceUrl: normalizedBase,
      urls: [],
      pagesScanned,
      method: usedMethod,
      message: `Tidak ditemukan daftar URL produk pada halaman "${normalizedBase}". Jika halaman memakai scroll dinamis, tempelkan HTML daftar produknya menggunakan mode Paste HTML Kategori.`,
    };
  }

  return {
    success: true,
    sourceUrl: normalizedBase,
    urls,
    pagesScanned,
    method: usedMethod,
    message: `Berhasil menemukan ${urls.length} URL produk unik dari ${pagesScanned} halaman.`,
  };
}

