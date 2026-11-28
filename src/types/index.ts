export interface Product {
  id: number;
  title: string;
  priceRaw: string;
  priceNumeric: number;
  previousPriceNumeric?: number | null;
  imageUrl: string;
  imageData?: string | null; // Base64 data URI of the image stored directly in SQL
  imageAttributeSource?: string; // e.g. 'data-src', 'src', 'og:image', 'binary-fallback'
  imageCaptureMode?: 'url' | 'downloaded'; // 'url' if URL existed on page, 'downloaded' if binary fallback downloaded
  binaryDownloaded?: boolean;
  description?: string | null;
  sourceUrl: string;
  category: string;
  unit: string;
  status: string;
  labelColor?: 'red' | 'green' | string;
  scrapedBy: string;
  lastScrapedAt?: string | null;
  createdAt: string;
}

export interface BulkReScrapeResultItem {
  id: number;
  title: string;
  sourceUrl: string;
  oldPriceRaw: string;
  oldPriceNumeric: number;
  newPriceRaw: string;
  newPriceNumeric: number;
  priceDiff: number;
  changeType: 'up' | 'down' | 'same' | 'out_of_stock' | 'skipped' | 'error';
  status: string;
  labelColor: string;
  message: string;
}

export interface BulkReScrapeResponse {
  success: boolean;
  fastMode: boolean;
  summary: {
    total: number;
    checked: number;
    priceUp: number;
    priceDown: number;
    priceSame: number;
    outOfStock: number;
    skipped: number;
    failed: number;
  };
  results: BulkReScrapeResultItem[];
  message: string;
}

export interface ScrapingLog {
  id: number;
  targetUrl: string;
  itemsExtracted: number;
  status: string;
  method: string;
  notes?: string;
  createdAt: string;
}

export interface DatabaseStats {
  totalProducts: number;
  withImageData?: number;
  categories: { category: string; count: number }[];
  priceStats: {
    avg: number;
    min: number;
    max: number;
  };
}
