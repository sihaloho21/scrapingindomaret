import { db } from './index.ts';
import { products, scrapingLogs } from './schema.ts';
import { desc, eq, ilike, and, sql, inArray } from 'drizzle-orm';

export interface InsertProductItem {
  title: string;
  priceRaw: string;
  priceNumeric: number;
  imageUrl: string;
  imageData?: string; // Base64 data URI of the downloaded image
  description?: string; // Deskripsi produk
  sourceUrl?: string;
  category?: string;
  unit?: string;
  status?: string;
  labelColor?: 'red' | 'green';
  scrapedBy?: string;
}

export function normalizeTitleKey(title: string | null | undefined): string {
  return String(title || '')
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeProductUrlKey(rawUrl: string | null | undefined): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    // Ignore root/generic URLs so distinct HTML-imported items aren't falsely merged
    if (!cleanPath || cleanPath === '/') return '';
    return `${parsed.origin.toLowerCase()}${cleanPath}`;
  } catch {
    return '';
  }
}

export interface UpsertProductsResult {
  products: (typeof products.$inferSelect)[];
  insertedCount: number;
  updatedCount: number;
}

function mergeIncomingBatch(items: InsertProductItem[]): InsertProductItem[] {
  const merged: InsertProductItem[] = [];
  const byTitle = new Map<string, number>();
  const byUrl = new Map<string, number>();

  for (const item of items) {
    const tKey = normalizeTitleKey(item.title);
    const uKey = normalizeProductUrlKey(item.sourceUrl);
    if (!tKey && !uKey) continue;

    let existingIdx = uKey ? byUrl.get(uKey) : undefined;
    if (existingIdx === undefined && tKey) {
      existingIdx = byTitle.get(tKey);
    }

    if (existingIdx !== undefined) {
      const prev = merged[existingIdx];
      const useNewPrice = item.priceNumeric > 0 && (prev.priceNumeric <= 0 || item.priceNumeric > 0);
      merged[existingIdx] = {
        ...prev,
        title: (item.priceNumeric > 0 || prev.priceNumeric <= 0) && item.title.trim() ? item.title : prev.title,
        priceRaw: useNewPrice ? item.priceRaw : prev.priceRaw,
        priceNumeric: useNewPrice ? item.priceNumeric : prev.priceNumeric,
        imageUrl: item.imageUrl || prev.imageUrl,
        imageData: item.imageData || prev.imageData,
        description: (item.description && item.description.trim()) ? item.description : prev.description,
        sourceUrl: normalizeProductUrlKey(item.sourceUrl) ? item.sourceUrl : prev.sourceUrl,
        category: item.category || prev.category,
        unit: item.unit || prev.unit,
        labelColor: prev.labelColor === 'green' || item.labelColor === 'green' ? 'green' : (item.labelColor || prev.labelColor),
      };
    } else {
      const idx = merged.length;
      merged.push(item);
      if (tKey) byTitle.set(tKey, idx);
      if (uKey) byUrl.set(uKey, idx);
    }
  }

  return merged;
}

export async function upsertProducts(items: InsertProductItem[]): Promise<UpsertProductsResult> {
  try {
    const uniqueItems = mergeIncomingBatch(items);
    if (!uniqueItems.length) {
      return { products: [], insertedCount: 0, updatedCount: 0 };
    }

    return await db.transaction(async (tx) => {
      // Serialize product upserts across concurrent requests to eliminate race-condition duplicates
      await tx.execute(sql`SELECT pg_advisory_xact_lock(8842101)`);

      const existingRows = await tx.select().from(products).orderBy(desc(products.id));
      const byUrl = new Map<string, typeof products.$inferSelect>();
      const byTitle = new Map<string, typeof products.$inferSelect>();

      for (const row of existingRows) {
        const uKey = normalizeProductUrlKey(row.sourceUrl);
        const tKey = normalizeTitleKey(row.title);
        if (uKey && !byUrl.has(uKey)) byUrl.set(uKey, row);
        if (tKey && !byTitle.has(tKey)) byTitle.set(tKey, row);
      }

      const savedRows: (typeof products.$inferSelect)[] = [];
      let insertedCount = 0;
      let updatedCount = 0;

      for (const item of uniqueItems) {
        const uKey = normalizeProductUrlKey(item.sourceUrl);
        const tKey = normalizeTitleKey(item.title);
        const match = (uKey ? byUrl.get(uKey) : undefined) || (tKey ? byTitle.get(tKey) : undefined);

        if (match) {
          const shouldUseNewPrice = item.priceNumeric > 0 || match.priceNumeric <= 0;
          const nextTitle =
            (item.priceNumeric > 0 || match.priceNumeric <= 0) && item.title.trim()
              ? item.title.trim()
              : match.title;
          const nextPriceRaw = shouldUseNewPrice ? item.priceRaw : match.priceRaw;
          const nextPriceNumeric = shouldUseNewPrice ? item.priceNumeric : match.priceNumeric;
          const nextPreviousPriceNumeric =
            match.priceNumeric > 0 && nextPriceNumeric > 0 && nextPriceNumeric !== match.priceNumeric
              ? match.priceNumeric
              : (match.previousPriceNumeric ?? null);
          const nextImageUrl = item.imageUrl || match.imageUrl;
          const nextImageData = item.imageData || match.imageData || null;
          const nextDescription =
            item.description && item.description.trim().length > 0
              ? item.description.trim()
              : match.description || '';
          const nextSourceUrl = uKey ? (item.sourceUrl || match.sourceUrl) : match.sourceUrl;
          const nextCategory = item.category || match.category || 'Umum';
          const nextUnit = item.unit || match.unit || '1 Pcs';
          const nextStatus = item.status || match.status || 'available';
          const nextScrapedBy = item.scrapedBy || match.scrapedBy || 'scraper_engine';
          // Preserve existing green/red label color set by admin
          const nextLabelColor = match.labelColor === 'green' ? 'green' : (match.labelColor || item.labelColor || 'red');

          const [updated] = await tx
            .update(products)
            .set({
              title: nextTitle,
              priceRaw: nextPriceRaw,
              priceNumeric: nextPriceNumeric,
              previousPriceNumeric: nextPreviousPriceNumeric,
              imageUrl: nextImageUrl,
              imageData: nextImageData,
              description: nextDescription,
              sourceUrl: nextSourceUrl,
              category: nextCategory,
              unit: nextUnit,
              status: nextStatus,
              labelColor: nextLabelColor,
              scrapedBy: nextScrapedBy,
              lastScrapedAt: new Date(),
            })
            .where(eq(products.id, match.id))
            .returning();

          if (updated) {
            savedRows.push(updated);
            updatedCount++;
            const newUKey = normalizeProductUrlKey(updated.sourceUrl);
            const newTKey = normalizeTitleKey(updated.title);
            if (newUKey) byUrl.set(newUKey, updated);
            if (newTKey) byTitle.set(newTKey, updated);
          }
        } else {
          const [inserted] = await tx
            .insert(products)
            .values({
              title: item.title,
              priceRaw: item.priceRaw,
              priceNumeric: item.priceNumeric,
              previousPriceNumeric: null,
              imageUrl: item.imageUrl,
              imageData: item.imageData || null,
              description: item.description || '',
              sourceUrl: item.sourceUrl || 'https://www.klikindomaret.com',
              category: item.category || 'Umum',
              unit: item.unit || '1 Pcs',
              status: item.status || 'available',
              labelColor: item.labelColor || 'red',
              scrapedBy: item.scrapedBy || 'scraper_engine',
              lastScrapedAt: new Date(),
            })
            .returning();

          if (inserted) {
            savedRows.push(inserted);
            insertedCount++;
            if (uKey) byUrl.set(uKey, inserted);
            if (tKey) byTitle.set(tKey, inserted);
          }
        }
      }

      return { products: savedRows, insertedCount, updatedCount };
    });
  } catch (error) {
    console.error('Failed to upsert products:', error);
    throw new Error('Database insertion failed. Please try again.', { cause: error });
  }
}

export async function insertProducts(items: InsertProductItem[]) {
  const result = await upsertProducts(items);
  return result.products;
}

export async function deduplicateProducts(): Promise<{
  removedCount: number;
  remainingCount: number;
  groupsCleaned: number;
}> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(8842101)`);

      const rows = await tx.select().from(products).orderBy(desc(products.id));
      if (rows.length <= 1) {
        return { removedCount: 0, remainingCount: rows.length, groupsCleaned: 0 };
      }

      // Union-Find to group rows that share either normalized source_url OR normalized title
      const parent = rows.map((_, i) => i);
      const find = (i: number): number => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      const union = (a: number, b: number) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[rb] = ra;
      };

      const urlFirstIndex = new Map<string, number>();
      const titleFirstIndex = new Map<string, number>();

      rows.forEach((row, idx) => {
        const uKey = normalizeProductUrlKey(row.sourceUrl);
        const tKey = normalizeTitleKey(row.title);
        if (uKey) {
          const prevIdx = urlFirstIndex.get(uKey);
          if (prevIdx !== undefined) union(prevIdx, idx);
          else urlFirstIndex.set(uKey, idx);
        }
        if (tKey) {
          const prevIdx = titleFirstIndex.get(tKey);
          if (prevIdx !== undefined) union(prevIdx, idx);
          else titleFirstIndex.set(tKey, idx);
        }
      });

      const groups = new Map<number, (typeof products.$inferSelect)[]>();
      rows.forEach((row, idx) => {
        const root = find(idx);
        const list = groups.get(root);
        if (list) list.push(row);
        else groups.set(root, [row]);
      });

      const scoreRow = (r: typeof products.$inferSelect): number => {
        let s = 0;
        if (r.priceNumeric > 0) s += 1000;
        if (r.imageData) s += 100;
        if (r.description && r.description.trim().length > 0) s += 50;
        if (normalizeProductUrlKey(r.sourceUrl)) s += 20;
        if (r.title !== r.title.toUpperCase()) s += 10;
        return s;
      };

      const idsToDelete: number[] = [];
      let groupsCleaned = 0;

      for (const group of groups.values()) {
        if (group.length <= 1) continue;
        groupsCleaned++;

        // Sort highest quality first, then highest id (newest)
        group.sort((a, b) => {
          const diff = scoreRow(b) - scoreRow(a);
          return diff !== 0 ? diff : b.id - a.id;
        });

        const survivor = group[0];
        const duplicates = group.slice(1);

        // Merge best fields from duplicates into survivor
        const mergedLabelColor = group.some((r) => r.labelColor === 'green') ? 'green' : 'red';
        const mergedImageData = survivor.imageData || group.find((r) => r.imageData)?.imageData || null;
        const mergedImageUrl = survivor.imageUrl || group.find((r) => r.imageUrl)?.imageUrl || '';
        const mergedDescription =
          (survivor.description && survivor.description.trim())
            ? survivor.description
            : (group.find((r) => r.description && r.description.trim())?.description || '');
        const mergedSourceUrl =
          normalizeProductUrlKey(survivor.sourceUrl)
            ? survivor.sourceUrl
            : (group.find((r) => normalizeProductUrlKey(r.sourceUrl))?.sourceUrl || survivor.sourceUrl);

        if (
          mergedLabelColor !== survivor.labelColor ||
          mergedImageData !== survivor.imageData ||
          mergedImageUrl !== survivor.imageUrl ||
          mergedDescription !== survivor.description ||
          mergedSourceUrl !== survivor.sourceUrl
        ) {
          await tx
            .update(products)
            .set({
              labelColor: mergedLabelColor,
              imageData: mergedImageData,
              imageUrl: mergedImageUrl,
              description: mergedDescription,
              sourceUrl: mergedSourceUrl,
            })
            .where(eq(products.id, survivor.id));
        }

        for (const dup of duplicates) {
          idsToDelete.push(dup.id);
        }
      }

      if (idsToDelete.length > 0) {
        await tx.delete(products).where(inArray(products.id, idsToDelete));
      }

      return {
        removedCount: idsToDelete.length,
        remainingCount: rows.length - idsToDelete.length,
        groupsCleaned,
      };
    });
  } catch (error) {
    console.error('Failed to deduplicate products:', error);
    throw new Error('Failed to deduplicate products in database.', { cause: error });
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

export async function getProductsByIds(ids: number[]) {
  try {
    if (!ids.length) return [];
    return await db.select().from(products).where(inArray(products.id, ids));
  } catch (error) {
    console.error('Failed to fetch products by IDs:', error);
    throw new Error('Failed to fetch selected products.', { cause: error });
  }
}

export async function updateProductReScrapeResult(
  id: number,
  params: {
    fastMode: boolean;
    newTitle?: string;
    newPriceRaw?: string;
    newPriceNumeric?: number;
    newDescription?: string;
    newImageUrl?: string;
    newImageData?: string;
    outOfStock: boolean;
    setRedOnOutOfStock?: boolean;
    setRedOnPriceChange?: boolean;
  }
) {
  try {
    const existing = await db.select().from(products).where(eq(products.id, id));
    const current = existing[0];
    if (!current) return null;

    const incomingPriceNumeric = params.newPriceNumeric ?? 0;
    const hasValidNewPrice = incomingPriceNumeric > 0;
    const priceChanged = hasValidNewPrice && incomingPriceNumeric !== current.priceNumeric;

    // Never overwrite a valid existing price with Rp 0 when out of stock or missing price
    const nextPriceNumeric = hasValidNewPrice ? incomingPriceNumeric : current.priceNumeric;
    const nextPriceRaw =
      hasValidNewPrice && params.newPriceRaw
        ? params.newPriceRaw
        : current.priceRaw;

    const nextPreviousPriceNumeric =
      priceChanged && current.priceNumeric > 0
        ? current.priceNumeric
        : current.previousPriceNumeric;

    const nextStatus = params.outOfStock ? 'out_of_stock' : 'available';

    // Label color automation based on Admin Control checkboxes
    let nextLabelColor = current.labelColor || 'red';
    if (params.outOfStock && params.setRedOnOutOfStock) {
      nextLabelColor = 'red';
    } else if (priceChanged && params.setRedOnPriceChange) {
      nextLabelColor = 'red';
    }

    const updateFields: Partial<typeof products.$inferInsert> = {
      priceRaw: nextPriceRaw,
      priceNumeric: nextPriceNumeric,
      previousPriceNumeric: nextPreviousPriceNumeric,
      status: nextStatus,
      labelColor: nextLabelColor,
      lastScrapedAt: new Date(),
    };

    // In Mode Cepat (fastMode === true): strictly check price & stock ONLY — do NOT update images or description.
    if (!params.fastMode) {
      if (params.newTitle && params.newTitle.trim().length > 0 && hasValidNewPrice) {
        updateFields.title = params.newTitle.trim();
      }
      if (params.newDescription && params.newDescription.trim().length > 0) {
        updateFields.description = params.newDescription.trim();
      }
      if (params.newImageUrl && params.newImageUrl.trim().length > 0) {
        updateFields.imageUrl = params.newImageUrl.trim();
      }
      if (params.newImageData && params.newImageData.trim().length > 0) {
        updateFields.imageData = params.newImageData;
      }
    }

    const [updated] = await db
      .update(products)
      .set(updateFields)
      .where(eq(products.id, id))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Failed to update product re-scrape result:', error);
    throw new Error('Failed to update product after re-scrape.', { cause: error });
  }
}

export async function deleteProductsByIds(ids: number[]) {
  try {
    if (!ids.length) return [];
    return await db.delete(products).where(inArray(products.id, ids)).returning();
  } catch (error) {
    console.error('Failed to bulk delete products:', error);
    throw new Error('Failed to bulk delete products from database.', { cause: error });
  }
}

export async function updateProductLabelColor(id: number, labelColor: 'red' | 'green') {
  try {
    const updated = await db.update(products)
      .set({ labelColor })
      .where(eq(products.id, id))
      .returning();
    return updated[0];
  } catch (error) {
    console.error('Failed to update product label color:', error);
    throw new Error('Failed to update product label color in database.', { cause: error });
  }
}

export async function bulkUpdateProductLabelColor(ids: number[], labelColor: 'red' | 'green') {
  try {
    if (!ids.length) return [];
    return await db.update(products)
      .set({ labelColor })
      .where(inArray(products.id, ids))
      .returning();
  } catch (error) {
    console.error('Failed to bulk update product label color:', error);
    throw new Error('Failed to bulk update product label color in database.', { cause: error });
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
