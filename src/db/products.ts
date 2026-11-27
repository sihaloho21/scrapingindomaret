import { db } from './index.ts';
import { products, scrapingLogs } from './schema.ts';
import { desc, eq, ilike, and, sql } from 'drizzle-orm';

export interface InsertProductItem {
  title: string;
  priceRaw: string;
  priceNumeric: number;
  imageUrl: string;
  imageData?: string; // Base64 data URI of the downloaded image
  sourceUrl?: string;
  category?: string;
  unit?: string;
  status?: string;
  scrapedBy?: string;
}

export async function insertProducts(items: InsertProductItem[]) {
  try {
    if (!items.length) return [];
    const inserted = await db.insert(products)
      .values(items.map(item => ({
        title: item.title,
        priceRaw: item.priceRaw,
        priceNumeric: item.priceNumeric,
        imageUrl: item.imageUrl,
        imageData: item.imageData || null,
        sourceUrl: item.sourceUrl || 'https://www.klikindomaret.com',
        category: item.category || 'Umum',
        unit: item.unit || '1 Pcs',
        status: item.status || 'available',
        scrapedBy: item.scrapedBy || 'scraper_engine',
      })))
      .returning();
    return inserted;
  } catch (error) {
    console.error('Failed to insert products:', error);
    throw new Error('Database insertion failed. Please try again.', { cause: error });
  }
}

export async function updateProductImage(id: number, imageData: string, imageUrl?: string) {
  try {
    const updateData: { imageData: string; imageUrl?: string } = { imageData };
    if (imageUrl) updateData.imageUrl = imageUrl;

    const updated = await db.update(products)
      .set(updateData)
      .where(eq(products.id, id))
      .returning();
    return updated[0];
  } catch (error) {
    console.error('Failed to update product image in database:', error);
    throw new Error('Failed to update image in database.', { cause: error });
  }
}

export async function getProducts(options?: {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  limit?: number;
  offset?: number;
}) {
  try {
    let query = db.select().from(products);
    const conditions = [];

    if (options?.search) {
      conditions.push(ilike(products.title, `%${options.search}%`));
    }
    if (options?.category && options.category !== 'Semua') {
      conditions.push(eq(products.category, options.category));
    }
    if (options?.minPrice !== undefined) {
      conditions.push(sql`${products.priceNumeric} >= ${options.minPrice}`);
    }
    if (options?.maxPrice !== undefined) {
      conditions.push(sql`${products.priceNumeric} <= ${options.maxPrice}`);
    }

    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }

    query = query.orderBy(desc(products.id)) as any;

    if (options?.limit) {
      query = query.limit(options.limit) as any;
    }
    if (options?.offset) {
      query = query.offset(options.offset) as any;
    }

    return await query;
  } catch (error) {
    console.error('Failed to fetch products:', error);
    throw new Error('Database query for products failed.', { cause: error });
  }
}

export async function deleteProductById(id: number) {
  try {
    return await db.delete(products).where(eq(products.id, id)).returning();
  } catch (error) {
    console.error('Failed to delete product:', error);
    throw new Error('Failed to delete product from database.', { cause: error });
  }
}

export async function clearAllProducts() {
  try {
    return await db.delete(products).returning();
  } catch (error) {
    console.error('Failed to clear products:', error);
    throw new Error('Failed to clear products table.', { cause: error });
  }
}

export async function getScrapingStats() {
  try {
    const totalCount = await db.select({ count: sql<number>`count(*)` }).from(products);
    const categoriesCount = await db.select({
      category: products.category,
      count: sql<number>`count(*)`
    }).from(products).groupBy(products.category);

    const avgPrice = await db.select({
      avg: sql<number>`round(avg(${products.priceNumeric}))`,
      min: sql<number>`min(${products.priceNumeric})`,
      max: sql<number>`max(${products.priceNumeric})`,
    }).from(products);

    const withImageDataCount = await db.select({
      count: sql<number>`count(*) filter (where ${products.imageData} is not null)`
    }).from(products);

    return {
      totalProducts: Number(totalCount[0]?.count || 0),
      withImageData: Number(withImageDataCount[0]?.count || 0),
      categories: categoriesCount,
      priceStats: {
        avg: Number(avgPrice[0]?.avg || 0),
        min: Number(avgPrice[0]?.min || 0),
        max: Number(avgPrice[0]?.max || 0),
      }
    };
  } catch (error) {
    console.error('Failed to get stats:', error);
    throw new Error('Failed to calculate database statistics.', { cause: error });
  }
}

export async function addScrapingLog(log: {
  targetUrl: string;
  itemsExtracted: number;
  status: string;
  method: string;
  notes?: string;
}) {
  try {
    const res = await db.insert(scrapingLogs).values({
      targetUrl: log.targetUrl,
      itemsExtracted: log.itemsExtracted,
      status: log.status,
      method: log.method,
      notes: log.notes || '',
    }).returning();
    return res[0];
  } catch (error) {
    console.error('Failed to add scraping log:', error);
    return null;
  }
}

export async function getScrapingLogs(limit: number = 20) {
  try {
    return await db.select().from(scrapingLogs).orderBy(desc(scrapingLogs.id)).limit(limit);
  } catch (error) {
    console.error('Failed to get scraping logs:', error);
    return [];
  }
}
