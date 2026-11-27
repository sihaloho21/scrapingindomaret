export interface Product {
  id: number;
  title: string;
  priceRaw: string;
  priceNumeric: number;
  imageUrl: string;
  imageData?: string | null; // Base64 data URI of the image stored directly in SQL
  sourceUrl: string;
  category: string;
  unit: string;
  status: string;
  scrapedBy: string;
  createdAt: string;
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
