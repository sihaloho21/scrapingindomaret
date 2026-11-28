import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { optionalAuth, AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  getProducts,
  getProductsByIds,
  updateProductReScrapeResult,
  insertProducts,
  upsertProducts,
  deduplicateProducts,
  updateProductImage,
  deleteProductById,
  deleteProductsByIds,
  updateProductLabelColor,
  bulkUpdateProductLabelColor,
  clearAllProducts,
  getScrapingStats,
  addScrapingLog,
  getScrapingLogs,
  normalizeProductUrlKey,
  normalizeTitleKey
} from './src/db/products.ts';
import {
  scrapeKlikIndomaretUrl,
  parseKlikIndomaretHtmlWithImages,
  downloadImageAsBase64,
  discoverProductUrlsFromListing,
  extractProductUrlsFromHtmlAndText,
  DiscoveredProductUrl
} from './src/services/scraper.ts';
import { pool } from './src/db/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '20mb' }));

  // --- API Endpoints ---

  // User auth synchronization
  app.post('/api/auth/sync', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user) {
        return res.status(200).json({ message: 'Guest session' });
      }
      const user = await getOrCreateUser(req.user.uid, req.user.email || 'unknown@example.com');
      res.json(user);
    } catch (error: any) {
      console.error('Failed to sync user:', error);
      res.status(500).json({ error: error.message || 'Failed to sync user' });
    }
  });

  // Get products with optional search and category filters
  app.get('/api/products', async (req, res) => {
    try {
      const search = req.query.search ? String(req.query.search) : undefined;
      const category = req.query.category ? String(req.query.category) : undefined;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
      const offset = req.query.offset ? parseInt(String(req.query.offset), 10) : 0;

      const items = await getProducts({ search, category, limit, offset });
      res.json(items);
    } catch (error: any) {
      console.error('Failed to get products:', error);
      res.status(500).json({ error: error.message || 'Gagal mengambil data produk' });
    }
  });

  // Serve raw binary image stored in PostgreSQL for a specific product
  app.get('/api/products/:id/image', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).send('Invalid ID');

      const result = await pool.query('SELECT image_data, image_url FROM products WHERE id = $1', [id]);
      const row = result.rows[0];
      if (!row || !row.image_data) {
        return res.status(404).send('Image binary not stored in database');
      }

      const match = String(row.image_data).match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return res.status(422).send('Invalid image data format');
      }

      const contentType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch (error: any) {
      console.error('Failed to serve product binary image:', error);
      res.status(500).send('Failed to load image');
    }
  });

  // Execute Scraping from KlikIndomaret URL (per URL given by admin)
  app.post('/api/scrape', optionalAuth, async (req: AuthRequest, res) => {
    const { url, alwaysDownloadBinary } = req.body;
    const targetUrl = String(url || '').trim() || 'https://www.klikindomaret.com/xpress/susu-uht-steril-slim-8';

    try {
      console.log(`Starting per-URL scrape for: ${targetUrl}`);
      const scrapeResult = await scrapeKlikIndomaretUrl(targetUrl, {
        alwaysDownloadBinary: Boolean(alwaysDownloadBinary),
      });

      if (!scrapeResult.success || scrapeResult.products.length === 0) {
        await addScrapingLog({
          targetUrl,
          itemsExtracted: 0,
          status: 'failed',
          method: scrapeResult.method,
          notes: scrapeResult.message
        });
        return res.status(422).json({
          success: false,
          error: scrapeResult.message,
          method: scrapeResult.method,
        });
      }

      const userTag = req.user ? req.user.email || req.user.uid : 'scraper_engine';
      const productsToSave = scrapeResult.products.map(
        ({ imageAttributeSource: _src, imageCaptureMode: _mode, binaryDownloaded: _dl, ...p }) => ({
          ...p,
          scrapedBy: p.scrapedBy || userTag
        })
      );

      const upsertRes = await upsertProducts(productsToSave);
      const inserted = upsertRes.products;
      const savedProducts = inserted.map((row, idx) => ({
        ...row,
        imageAttributeSource: scrapeResult.products[idx]?.imageAttributeSource,
        imageCaptureMode: scrapeResult.products[idx]?.imageCaptureMode,
        binaryDownloaded: scrapeResult.products[idx]?.binaryDownloaded,
      }));

      const finalMessage =
        upsertRes.updatedCount > 0 && upsertRes.insertedCount === 0
          ? `${scrapeResult.message} Data produk yang sudah ada diperbarui (anti-duplikat).`
          : scrapeResult.message;

      await addScrapingLog({
        targetUrl,
        itemsExtracted: savedProducts.length,
        status: scrapeResult.isCloudflareBlocked ? 'proxy_render' : 'success',
        method: scrapeResult.method,
        notes: finalMessage
      });

      res.json({
        success: true,
        message: finalMessage,
        method: scrapeResult.method,
        isCloudflareBlocked: !!scrapeResult.isCloudflareBlocked,
        totalExtracted: savedProducts.length,
        insertedCount: upsertRes.insertedCount,
        updatedCount: upsertRes.updatedCount,
        products: savedProducts,
      });
    } catch (error: any) {
      console.error('Scraping handler failed:', error);
      await addScrapingLog({
        targetUrl,
        itemsExtracted: 0,
        status: 'error',
        method: 'live_fetch',
        notes: error.message || 'Scraping error'
      });
      res.status(500).json({ error: error.message || 'Gagal melakukan scraping' });
    }
  });

  // Execute Batch Scraping for multiple URLs given by admin (one product per URL)
  app.post('/api/scrape/batch', optionalAuth, async (req: AuthRequest, res) => {
    const { urls, alwaysDownloadBinary } = req.body;
    if (!Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ error: 'Daftar URL tidak boleh kosong' });
    }

    const cleanUrls = urls
      .map((u) => String(u || '').trim())
      .filter((u) => u.length > 0)
      .slice(0, 40);

    try {
      const userTag = req.user ? req.user.email || req.user.uid : 'batch_scraper';
      const allSaved: any[] = [];
      let totalInserted = 0;
      let totalUpdated = 0;
      const results: Array<{ url: string; success: boolean; message: string; title?: string; priceRaw?: string }> = [];

      for (const targetUrl of cleanUrls) {
        const scrapeResult = await scrapeKlikIndomaretUrl(targetUrl, {
          alwaysDownloadBinary: Boolean(alwaysDownloadBinary),
        });

        if (scrapeResult.success && scrapeResult.products.length > 0) {
          const productsToSave = scrapeResult.products.map(
            ({ imageAttributeSource: _src, imageCaptureMode: _mode, binaryDownloaded: _dl, ...p }) => ({
              ...p,
              scrapedBy: p.scrapedBy || userTag
            })
          );
          const upsertRes = await upsertProducts(productsToSave);
          const inserted = upsertRes.products;
          totalInserted += upsertRes.insertedCount;
          totalUpdated += upsertRes.updatedCount;
          inserted.forEach((row, idx) => {
            allSaved.push({
              ...row,
              imageAttributeSource: scrapeResult.products[idx]?.imageAttributeSource,
              imageCaptureMode: scrapeResult.products[idx]?.imageCaptureMode,
              binaryDownloaded: scrapeResult.products[idx]?.binaryDownloaded,
            });
          });
          results.push({
            url: targetUrl,
            success: true,
            message: upsertRes.updatedCount > 0 && upsertRes.insertedCount === 0
              ? `${scrapeResult.message} (Diperbarui, anti-duplikat)`
              : scrapeResult.message,
            title: inserted[0]?.title,
            priceRaw: inserted[0]?.priceRaw,
          });
          await addScrapingLog({
            targetUrl,
            itemsExtracted: inserted.length,
            status: 'success',
            method: scrapeResult.method,
            notes: scrapeResult.message,
          });
        } else {
          results.push({
            url: targetUrl,
            success: false,
            message: scrapeResult.message,
          });
          await addScrapingLog({
            targetUrl,
            itemsExtracted: 0,
            status: 'failed',
            method: scrapeResult.method,
            notes: scrapeResult.message,
          });
        }
      }

      res.json({
        success: allSaved.length > 0,
        message: `Batch selesai: ${totalInserted} produk baru ditambahkan, ${totalUpdated} produk diperbarui (anti-duplikat) dari ${cleanUrls.length} URL.`,
        totalExtracted: allSaved.length,
        insertedCount: totalInserted,
        updatedCount: totalUpdated,
        products: allSaved,
        results,
      });
    } catch (error: any) {
      console.error('Batch scraping failed:', error);
      res.status(500).json({ error: error.message || 'Gagal melakukan batch scraping' });
    }
  });

  // Discover product URLs from a KlikIndomaret category or search page (or pasted listing HTML)
  app.post('/api/scrape/discover-urls', async (req, res) => {
    const { url, html, maxPages, maxUrls } = req.body;
    const rawUrl = String(url || '').trim();
    const rawHtml = typeof html === 'string' ? html.trim() : '';

    if (!rawUrl && !rawHtml) {
      return res.status(400).json({ error: 'Masukkan URL halaman kategori/pencarian atau HTML daftar produk.' });
    }

    try {
      let discovered: DiscoveredProductUrl[] = [];
      let sourceUrl = rawUrl || 'https://www.klikindomaret.com';
      let pagesScanned = 1;
      let method: string = 'html_import';
      let message = '';

      if (rawHtml) {
        discovered = extractProductUrlsFromHtmlAndText(rawHtml, sourceUrl).slice(0, Math.min(Number(maxUrls) || 60, 100));
        message =
          discovered.length > 0
            ? `Berhasil mengekstrak ${discovered.length} URL produk dari HTML daftar produk.`
            : 'Tidak ditemukan URL produk (/xpress/... atau /product/...) pada potongan HTML tersebut.';
      } else {
        const result = await discoverProductUrlsFromListing(rawUrl, {
          maxPages: Number(maxPages) || 1,
          maxUrls: Number(maxUrls) || 60,
        });
        discovered = result.urls;
        sourceUrl = result.sourceUrl;
        pagesScanned = result.pagesScanned;
        method = result.method;
        message = result.message;
      }

      if (discovered.length === 0) {
        await addScrapingLog({
          targetUrl: sourceUrl,
          itemsExtracted: 0,
          status: 'failed',
          method,
          notes: message,
        });
        return res.status(422).json({
          success: false,
          error: message,
          urls: [],
        });
      }

      // Mark which URLs / titles already exist in PostgreSQL so admin can skip duplicates easily
      const existingProducts = await getProducts({ limit: 1000 });
      const existingUrlSet = new Set(
        existingProducts.map((p) => normalizeProductUrlKey(p.sourceUrl)).filter(Boolean)
      );
      const existingTitleSet = new Set(
        existingProducts.map((p) => normalizeTitleKey(p.title)).filter(Boolean)
      );

      const annotated = discovered.map((item) => {
        const uKey = normalizeProductUrlKey(item.url);
        const tKey = normalizeTitleKey(item.suggestedTitle);
        const alreadyInDb = Boolean((uKey && existingUrlSet.has(uKey)) || (tKey && existingTitleSet.has(tKey)));
        return { ...item, alreadyInDb };
      });

      const newCount = annotated.filter((u) => !u.alreadyInDb).length;
      const existingCount = annotated.length - newCount;

      await addScrapingLog({
        targetUrl: sourceUrl,
        itemsExtracted: annotated.length,
        status: 'success',
        method,
        notes: `Scan kategori/pencarian menemukan ${annotated.length} URL produk (${newCount} baru, ${existingCount} sudah di SQL).`,
      });

      res.json({
        success: true,
        sourceUrl,
        pagesScanned,
        method,
        totalFound: annotated.length,
        newCount,
        existingCount,
        urls: annotated,
        message: `${message} (${newCount} baru, ${existingCount} sudah ada di SQL).`,
      });
    } catch (error: any) {
      console.error('URL discovery failed:', error);
      res.status(500).json({ error: error.message || 'Gagal mengekstrak daftar URL dari halaman kategori/pencarian' });
    }
  });

  // Parse Raw HTML (e.g. pasted directly from KlikIndomaret product page) and store images in SQL
  app.post('/api/scrape/html', optionalAuth, async (req: AuthRequest, res) => {
    const { html, sourceUrl, alwaysDownloadBinary } = req.body;
    if (!html || typeof html !== 'string' || html.trim().length === 0) {
      return res.status(400).json({ error: 'HTML konten tidak boleh kosong' });
    }

    try {
      const url = sourceUrl || 'https://www.klikindomaret.com';
      const parsedItems = await parseKlikIndomaretHtmlWithImages(html, url, {
        alwaysDownloadBinary: Boolean(alwaysDownloadBinary),
      });

      if (parsedItems.length === 0) {
        return res.status(422).json({
          error: 'Tidak ditemukan elemen produk pada potongan HTML ini. Pastikan Anda menyalin container produk (.wr-item, .product-detail, atau halaman produk KlikIndomaret).'
        });
      }

      const userTag = req.user ? req.user.email || req.user.uid : 'html_import';
      const itemsToSave = parsedItems.map(
        ({ imageAttributeSource: _src, imageCaptureMode: _mode, binaryDownloaded: _dl, ...p }) => ({
          ...p,
          scrapedBy: p.scrapedBy || userTag
        })
      );

      const upsertRes = await upsertProducts(itemsToSave);
      const inserted = upsertRes.products;
      const saved = inserted.map((row, idx) => ({
        ...row,
        imageAttributeSource: parsedItems[idx]?.imageAttributeSource,
        imageCaptureMode: parsedItems[idx]?.imageCaptureMode,
        binaryDownloaded: parsedItems[idx]?.binaryDownloaded,
      }));

      await addScrapingLog({
        targetUrl: url,
        itemsExtracted: saved.length,
        status: 'success',
        method: 'html_import',
        notes: `Ekstraksi HTML: ${upsertRes.insertedCount} baru, ${upsertRes.updatedCount} diperbarui (anti-duplikat).`
      });

      res.json({
        success: true,
        message: `Berhasil memproses ${saved.length} produk (${upsertRes.insertedCount} baru ditambahkan, ${upsertRes.updatedCount} produk yang sama diperbarui tanpa duplikat).`,
        totalExtracted: saved.length,
        insertedCount: upsertRes.insertedCount,
        updatedCount: upsertRes.updatedCount,
        products: saved
      });
    } catch (error: any) {
      console.error('HTML parsing failed:', error);
      res.status(500).json({ error: error.message || 'Gagal memproses HTML' });
    }
  });

  // Binary Download Fallback endpoint for client-side DOM extractor or broken URLs
  app.post('/api/scrape/download-binary', async (req, res) => {
    try {
      const { imageUrl, title, sourceUrl } = req.body;
      const result = await downloadImageAsBase64(imageUrl, title, sourceUrl);
      if (!result.dataUri) {
        return res.status(404).json({ error: 'Gagal mengunduh biner gambar dari sumber maupun fallback CDN' });
      }
      res.json({
        success: true,
        dataUri: result.dataUri,
        resolvedUrl: result.resolvedUrl,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal mengunduh biner gambar' });
    }
  });

  // Download / Refresh image binary for a specific product and store into SQL database
  app.post('/api/products/:id/download-image', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID tidak valid' });

      const [product] = await pool.query('SELECT * FROM products WHERE id = $1', [id]).then(r => r.rows);
      if (!product) return res.status(404).json({ error: 'Produk tidak ditemukan' });

      const targetImageUrl = req.body?.imageUrl || product.image_url;
      const downloaded = await downloadImageAsBase64(targetImageUrl, product.title, product.source_url);

      if (!downloaded.dataUri) {
        return res.status(502).json({ error: 'Tidak berhasil mengunduh biner gambar untuk produk ini' });
      }

      const updated = await updateProductImage(id, downloaded.dataUri, downloaded.resolvedUrl || targetImageUrl);
      res.json({
        success: true,
        message: 'Biner gambar berhasil didownload dan disimpan ke database PostgreSQL!',
        product: updated
      });
    } catch (error: any) {
      console.error('Failed to download image:', error);
      res.status(500).json({ error: error.message || 'Gagal mendownload gambar' });
    }
  });

  // Upload custom image directly to product in SQL database
  app.post('/api/products/:id/upload-image', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID tidak valid' });

      const { imageData } = req.body;
      if (!imageData || !imageData.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Format data gambar harus Base64 Data URI (data:image/...)' });
      }

      const updated = await updateProductImage(id, imageData);
      res.json({
        success: true,
        message: 'Gambar berhasil diupload dan disimpan ke database SQL!',
        product: updated
      });
    } catch (error: any) {
      console.error('Failed to upload image:', error);
      res.status(500).json({ error: error.message || 'Gagal mengupload gambar' });
    }
  });

  // Backfill/Download images for all existing products in database
  app.post('/api/products/backfill-images', async (_req, res) => {
    try {
      const result = await pool.query('SELECT * FROM products WHERE image_data IS NULL');
      let updatedCount = 0;

      for (const row of result.rows) {
        const downloaded = await downloadImageAsBase64(row.image_url, row.title, row.source_url);
        if (downloaded.dataUri) {
          await updateProductImage(row.id, downloaded.dataUri, downloaded.resolvedUrl || row.image_url);
          updatedCount++;
        }
      }

      res.json({
        success: true,
        message: `Berhasil mengunduh dan menyimpan biner gambar untuk ${updatedCount} produk ke dalam database SQL!`,
        updatedCount
      });
    } catch (error: any) {
      console.error('Failed to backfill images:', error);
      res.status(500).json({ error: error.message || 'Gagal memproses gambar database' });
    }
  });

  // Bulk delete selected products by IDs
  app.post('/api/products/bulk-delete', async (req, res) => {
    try {
      const { ids } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal satu produk untuk dihapus' });
      }
      const validIds = Array.from(
        new Set(ids.map((id) => parseInt(String(id), 10)).filter((id) => !isNaN(id) && id > 0))
      );
      if (validIds.length === 0) {
        return res.status(400).json({ error: 'ID produk tidak valid' });
      }

      const deleted = await deleteProductsByIds(validIds);
      res.json({
        success: true,
        deletedCount: deleted.length,
        deletedIds: deleted.map((d) => d.id),
        message: `${deleted.length} produk terpilih berhasil dihapus dari database.`
      });
    } catch (error: any) {
      console.error('Failed to bulk delete products:', error);
      res.status(500).json({ error: error.message || 'Gagal menghapus produk terpilih' });
    }
  });

  // Bulk download & store image binaries into SQL for selected product IDs
  app.post('/api/products/bulk-download-images', async (req, res) => {
    try {
      const { ids } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal satu produk terlebih dahulu' });
      }
      const validIds = Array.from(
        new Set(ids.map((id) => parseInt(String(id), 10)).filter((id) => !isNaN(id) && id > 0))
      );
      if (validIds.length === 0) {
        return res.status(400).json({ error: 'ID produk tidak valid' });
      }

      const result = await pool.query('SELECT * FROM products WHERE id = ANY($1::int[])', [validIds]);
      let updatedCount = 0;

      for (const row of result.rows) {
        const downloaded = await downloadImageAsBase64(row.image_url, row.title, row.source_url);
        if (downloaded.dataUri) {
          await updateProductImage(row.id, downloaded.dataUri, downloaded.resolvedUrl || row.image_url);
          updatedCount++;
        }
      }

      res.json({
        success: true,
        updatedCount,
        message: `Berhasil mengunduh dan menyimpan biner gambar untuk ${updatedCount} dari ${validIds.length} produk terpilih.`
      });
    } catch (error: any) {
      console.error('Failed to bulk download images:', error);
      res.status(500).json({ error: error.message || 'Gagal mengunduh gambar produk terpilih' });
    }
  });

  // Update label color ('red' | 'green') for a single product
  app.patch('/api/products/:id/label-color', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID tidak valid' });

      const labelColor = req.body?.labelColor;
      if (labelColor !== 'red' && labelColor !== 'green') {
        return res.status(400).json({ error: 'Label warna harus bernilai "red" atau "green"' });
      }

      const updated = await updateProductLabelColor(id, labelColor);
      if (!updated) return res.status(404).json({ error: 'Produk tidak ditemukan' });

      res.json({
        success: true,
        product: updated,
        message: `Label warna produk #${id} diubah menjadi ${labelColor === 'green' ? 'Hijau' : 'Merah'}.`
      });
    } catch (error: any) {
      console.error('Failed to update label color:', error);
      res.status(500).json({ error: error.message || 'Gagal mengubah label warna produk' });
    }
  });

  // Bulk update label color ('red' | 'green') for selected product IDs
  app.post('/api/products/bulk-label-color', async (req, res) => {
    try {
      const { ids, labelColor } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal satu produk terlebih dahulu' });
      }
      if (labelColor !== 'red' && labelColor !== 'green') {
        return res.status(400).json({ error: 'Label warna harus bernilai "red" atau "green"' });
      }

      const validIds = Array.from(
        new Set(ids.map((id) => parseInt(String(id), 10)).filter((id) => !isNaN(id) && id > 0))
      );
      if (validIds.length === 0) {
        return res.status(400).json({ error: 'ID produk tidak valid' });
      }

      const updated = await bulkUpdateProductLabelColor(validIds, labelColor);
      res.json({
        success: true,
        updatedCount: updated.length,
        labelColor,
        products: updated,
        message: `${updated.length} produk terpilih berhasil diberi label warna ${labelColor === 'green' ? 'Hijau' : 'Merah'}.`
      });
    } catch (error: any) {
      console.error('Failed to bulk update label color:', error);
      res.status(500).json({ error: error.message || 'Gagal mengubah label warna secara bulk' });
    }
  });

  // Bulk re-scrape selected products to check & update latest prices and stock availability
  app.post('/api/products/bulk-rescrape', async (req, res) => {
    try {
      const {
        ids,
        fastMode = true,
        setRedOnOutOfStock = true,
        setRedOnPriceChange = false,
      } = req.body || {};

      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal satu produk terlebih dahulu.' });
      }

      const validIds = Array.from(
        new Set(ids.map((id) => parseInt(String(id), 10)).filter((id) => !isNaN(id) && id > 0))
      ).slice(0, 40);

      if (validIds.length === 0) {
        return res.status(400).json({ error: 'ID produk tidak valid.' });
      }

      const isFastMode = Boolean(fastMode);
      const rows = await getProductsByIds(validIds);
      const rowById = new Map(rows.map((r) => [r.id, r]));

      const results: Array<{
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
      }> = [];

      let priceUp = 0;
      let priceDown = 0;
      let priceSame = 0;
      let outOfStock = 0;
      let skipped = 0;
      let failed = 0;

      for (const id of validIds) {
        const product = rowById.get(id);
        if (!product) {
          skipped++;
          results.push({
            id,
            title: `Produk #${id}`,
            sourceUrl: '',
            oldPriceRaw: '-',
            oldPriceNumeric: 0,
            newPriceRaw: '-',
            newPriceNumeric: 0,
            priceDiff: 0,
            changeType: 'skipped',
            status: 'unknown',
            labelColor: 'red',
            message: 'Produk tidak ditemukan di database.',
          });
          continue;
        }

        const normalizedUrlKey = normalizeProductUrlKey(product.sourceUrl);
        if (!normalizedUrlKey) {
          skipped++;
          results.push({
            id: product.id,
            title: product.title,
            sourceUrl: product.sourceUrl || '',
            oldPriceRaw: product.priceRaw,
            oldPriceNumeric: product.priceNumeric,
            newPriceRaw: product.priceRaw,
            newPriceNumeric: product.priceNumeric,
            priceDiff: 0,
            changeType: 'skipped',
            status: product.status || 'available',
            labelColor: product.labelColor || 'red',
            message: 'Dilewati: tidak memiliki URL halaman produk spesifik (/xpress/... atau /product/...).',
          });
          continue;
        }

        // In Mode Cepat (`isFastMode === true`): skipImageDownload is true so images are NEVER downloaded/overwritten
        const scrapeResult = await scrapeKlikIndomaretUrl(product.sourceUrl || '', {
          skipImageDownload: isFastMode,
          alwaysDownloadBinary: false,
        });

        if (scrapeResult.success && scrapeResult.products.length > 0) {
          const scraped = scrapeResult.products[0];
          const isOos = Boolean(
            scrapeResult.outOfStock || scraped.outOfStock || scraped.status === 'out_of_stock'
          );

          if (!isOos && scraped.priceNumeric <= 0) {
            failed++;
            results.push({
              id: product.id,
              title: product.title,
              sourceUrl: product.sourceUrl || '',
              oldPriceRaw: product.priceRaw,
              oldPriceNumeric: product.priceNumeric,
              newPriceRaw: product.priceRaw,
              newPriceNumeric: product.priceNumeric,
              priceDiff: 0,
              changeType: 'error',
              status: product.status || 'available',
              labelColor: product.labelColor || 'red',
              message: 'Harga terbaru tidak terbaca dari halaman KlikIndomaret; harga lama dipertahankan.',
            });
            continue;
          }

          const updated = await updateProductReScrapeResult(product.id, {
            fastMode: isFastMode,
            newTitle: scraped.title,
            newPriceRaw: scraped.priceRaw,
            newPriceNumeric: scraped.priceNumeric,
            newDescription: isFastMode ? undefined : scraped.description,
            newImageUrl: isFastMode ? undefined : scraped.imageUrl,
            newImageData: isFastMode ? undefined : scraped.imageData,
            outOfStock: isOos,
            setRedOnOutOfStock: Boolean(setRedOnOutOfStock),
            setRedOnPriceChange: Boolean(setRedOnPriceChange),
          });

          const newPriceNumeric = updated?.priceNumeric ?? product.priceNumeric;
          const newPriceRaw = updated?.priceRaw ?? product.priceRaw;
          const priceDiff = newPriceNumeric - product.priceNumeric;
          const finalLabel = updated?.labelColor || product.labelColor || 'red';
          const finalStatus = updated?.status || (isOos ? 'out_of_stock' : 'available');

          let changeType: 'up' | 'down' | 'same' | 'out_of_stock' = 'same';
          let msg = 'Harga masih sama.';

          if (isOos) {
            changeType = 'out_of_stock';
            outOfStock++;
            msg =
              priceDiff !== 0
                ? `Stok kosong/tidak tersedia (harga tercatat berubah ${priceDiff > 0 ? '+' : ''}Rp ${priceDiff.toLocaleString('id-ID')}).`
                : 'Stok kosong / tidak tersedia di KlikIndomaret (harga lama dipertahankan).';
          } else if (priceDiff > 0) {
            changeType = 'up';
            priceUp++;
            msg = `Harga naik +Rp ${priceDiff.toLocaleString('id-ID')}`;
          } else if (priceDiff < 0) {
            changeType = 'down';
            priceDown++;
            msg = `Harga turun -Rp ${Math.abs(priceDiff).toLocaleString('id-ID')}`;
          } else {
            changeType = 'same';
            priceSame++;
          }

          results.push({
            id: product.id,
            title: updated?.title || product.title,
            sourceUrl: product.sourceUrl || '',
            oldPriceRaw: product.priceRaw,
            oldPriceNumeric: product.priceNumeric,
            newPriceRaw,
            newPriceNumeric,
            priceDiff,
            changeType,
            status: finalStatus,
            labelColor: finalLabel,
            message: msg,
          });
        } else if (scrapeResult.outOfStock) {
          const updated = await updateProductReScrapeResult(product.id, {
            fastMode: isFastMode,
            outOfStock: true,
            setRedOnOutOfStock: Boolean(setRedOnOutOfStock),
            setRedOnPriceChange: Boolean(setRedOnPriceChange),
          });
          outOfStock++;
          results.push({
            id: product.id,
            title: product.title,
            sourceUrl: product.sourceUrl || '',
            oldPriceRaw: product.priceRaw,
            oldPriceNumeric: product.priceNumeric,
            newPriceRaw: product.priceRaw,
            newPriceNumeric: product.priceNumeric,
            priceDiff: 0,
            changeType: 'out_of_stock',
            status: updated?.status || 'out_of_stock',
            labelColor: updated?.labelColor || product.labelColor || 'red',
            message: scrapeResult.message || 'Stok kosong / produk 404 di KlikIndomaret.',
          });
        } else {
          failed++;
          results.push({
            id: product.id,
            title: product.title,
            sourceUrl: product.sourceUrl || '',
            oldPriceRaw: product.priceRaw,
            oldPriceNumeric: product.priceNumeric,
            newPriceRaw: product.priceRaw,
            newPriceNumeric: product.priceNumeric,
            priceDiff: 0,
            changeType: 'error',
            status: product.status || 'available',
            labelColor: product.labelColor || 'red',
            message: scrapeResult.message || 'Gagal mengambil data terbaru dari KlikIndomaret.',
          });
        }
      }

      const checkedCount = priceUp + priceDown + priceSame + outOfStock;
      const summaryMessage = `Bulk Re-Scrape (${isFastMode ? 'Mode Cepat: Cek Harga Saja' : 'Mode Lengkap'}) selesai: ${checkedCount} dicek (${priceDown} turun, ${priceUp} naik, ${priceSame} tetap, ${outOfStock} stok kosong, ${skipped + failed} dilewati/gagal).`;

      await addScrapingLog({
        targetUrl: `bulk-rescrape (${validIds.length} produk)`,
        itemsExtracted: checkedCount,
        status: checkedCount > 0 ? 'success' : 'failed',
        method: isFastMode ? 'fast_price_check' : 'full_rescrape',
        notes: summaryMessage,
      });

      res.json({
        success: checkedCount > 0 || results.length > 0,
        fastMode: isFastMode,
        summary: {
          total: validIds.length,
          checked: checkedCount,
          priceUp,
          priceDown,
          priceSame,
          outOfStock,
          skipped,
          failed,
        },
        results,
        message: summaryMessage,
      });
    } catch (error: any) {
      console.error('Bulk re-scrape failed:', error);
      res.status(500).json({ error: error.message || 'Gagal menjalankan Bulk Re-Scrape harga' });
    }
  });

  // Deduplicate existing products in PostgreSQL
  app.post('/api/products/deduplicate', async (_req, res) => {
    try {
      const result = await deduplicateProducts();
      res.json({
        success: true,
        ...result,
        message:
          result.removedCount > 0
            ? `Berhasil membersihkan ${result.removedCount} data produk duplikat (${result.groupsCleaned} grup). Tersisa ${result.remainingCount} produk unik.`
            : `Database sudah bersih, tidak ditemukan produk duplikat (${result.remainingCount} produk unik).`
      });
    } catch (error: any) {
      console.error('Failed to deduplicate products:', error);
      res.status(500).json({ error: error.message || 'Gagal membersihkan produk duplikat' });
    }
  });

  // Delete product by ID
  app.delete('/api/products/:id', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID tidak valid' });

      await deleteProductById(id);
      res.json({ success: true, message: 'Produk berhasil dihapus' });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal menghapus produk' });
    }
  });

  // Clear all products
  app.delete('/api/products', async (_req, res) => {
    try {
      await clearAllProducts();
      res.json({ success: true, message: 'Semua produk di database berhasil dibersihkan' });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal membersihkan tabel produk' });
    }
  });

  // Stats and analytics
  app.get('/api/stats', async (_req, res) => {
    try {
      const stats = await getScrapingStats();
      res.json(stats);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat statistik' });
    }
  });

  // Scraping logs history
  app.get('/api/logs', async (_req, res) => {
    try {
      const logs = await getScrapingLogs(25);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat log' });
    }
  });

  // SQL Console / Inspector (Read-Only)
  app.post('/api/sql', async (req, res) => {
    const { query } = req.body;
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'Query SQL harus diisi' });
    }

    const trimmed = query.trim().toUpperCase();
    const isDangerous = /^(DROP|TRUNCATE|ALTER|DELETE|UPDATE|INSERT|GRANT|REVOKE)\b/.test(trimmed);
    if (isDangerous) {
      return res.status(403).json({
        error: 'Hanya query baca (SELECT) dan inspeksi schema yang diizinkan melalui SQL Console untuk mencegah kerusakan data.'
      });
    }

    try {
      const result = await pool.query(query);
      res.json({
        rowCount: result.rowCount,
        fields: result.fields.map(f => f.name),
        rows: result.rows
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Query error' });
    }
  });

  // Production static files or Vite dev server middleware
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Automatically deduplicate any pre-existing duplicate rows on server startup
  try {
    const dedup = await deduplicateProducts();
    if (dedup.removedCount > 0) {
      console.log(`Startup deduplication removed ${dedup.removedCount} duplicate products (${dedup.remainingCount} unique remaining).`);
    }
  } catch (err) {
    console.warn('Startup deduplication skipped:', err);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KlikIndomaret Scraper Server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
