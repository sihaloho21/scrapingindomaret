import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { optionalAuth, requireAuth, AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  getProducts,
  insertProducts,
  updateProductImage,
  deleteProductById,
  clearAllProducts,
  getScrapingStats,
  addScrapingLog,
  getScrapingLogs
} from './src/db/products.ts';
import {
  scrapeKlikIndomaretUrl,
  parseKlikIndomaretHtmlWithImages,
  downloadImageAsBase64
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

  // Execute Scraping from KlikIndomaret URL
  app.post('/api/scrape', optionalAuth, async (req: AuthRequest, res) => {
    const { url } = req.body;
    const targetUrl = url || 'https://www.klikindomaret.com';

    try {
      console.log(`Starting scrape for URL: ${targetUrl}`);
      const scrapeResult = await scrapeKlikIndomaretUrl(targetUrl);

      let savedProducts: any[] = [];
      if (scrapeResult.products.length > 0) {
        const userTag = req.user ? req.user.email || req.user.uid : 'scraper_engine';
        const productsToSave = scrapeResult.products.map(p => ({
          ...p,
          scrapedBy: userTag
        }));

        savedProducts = await insertProducts(productsToSave);
      }

      await addScrapingLog({
        targetUrl,
        itemsExtracted: savedProducts.length,
        status: scrapeResult.isCloudflareBlocked ? 'cf_mitigated' : 'success',
        method: scrapeResult.method,
        notes: scrapeResult.message
      });

      res.json({
        success: true,
        message: scrapeResult.message,
        method: scrapeResult.method,
        isCloudflareBlocked: !!scrapeResult.isCloudflareBlocked,
        totalExtracted: savedProducts.length,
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

  // Parse Raw HTML and automatically download & store images in SQL
  app.post('/api/scrape/html', optionalAuth, async (req: AuthRequest, res) => {
    const { html, sourceUrl } = req.body;
    if (!html || typeof html !== 'string' || html.trim().length === 0) {
      return res.status(400).json({ error: 'HTML konten tidak boleh kosong' });
    }

    try {
      const url = sourceUrl || 'https://www.klikindomaret.com';
      const parsedItems = await parseKlikIndomaretHtmlWithImages(html, url);

      if (parsedItems.length === 0) {
        return res.status(422).json({
          error: 'Tidak ditemukan elemen produk pada potongan HTML ini. Pastikan Anda menyalin container produk (.wr-item atau grid produk KlikIndomaret).'
        });
      }

      const userTag = req.user ? req.user.email || req.user.uid : 'html_import';
      const itemsToSave = parsedItems.map(p => ({
        ...p,
        scrapedBy: userTag
      }));

      const saved = await insertProducts(itemsToSave);

      await addScrapingLog({
        targetUrl: url,
        itemsExtracted: saved.length,
        status: 'success',
        method: 'html_import',
        notes: `Berhasil mengekstrak ${saved.length} produk dari paste HTML dan mengunduh gambar ke SQL.`
      });

      res.json({
        success: true,
        message: `Berhasil mengekstrak ${saved.length} produk dan mengunduh gambar ke dalam database SQL!`,
        totalExtracted: saved.length,
        products: saved
      });
    } catch (error: any) {
      console.error('HTML parsing failed:', error);
      res.status(500).json({ error: error.message || 'Gagal memproses HTML' });
    }
  });

  // Download / Refresh image for a specific product and store into SQL database
  app.post('/api/products/:id/download-image', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID tidak valid' });

      // Fetch the product
      const [product] = await pool.query('SELECT * FROM products WHERE id = $1', [id]).then(r => r.rows);
      if (!product) return res.status(404).json({ error: 'Produk tidak ditemukan' });

      const targetImageUrl = req.body?.imageUrl || product.image_url;
      const base64Data = await downloadImageAsBase64(targetImageUrl, product.title, product.category, product.price_raw);

      const updated = await updateProductImage(id, base64Data, targetImageUrl);
      res.json({
        success: true,
        message: 'Gambar berhasil didownload dan disimpan ke database PostgreSQL!',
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
        const base64Data = await downloadImageAsBase64(row.image_url, row.title, row.category, row.price_raw);
        await updateProductImage(row.id, base64Data);
        updatedCount++;
      }

      res.json({
        success: true,
        message: `Berhasil mengupdate dan menyimpan gambar untuk ${updatedCount} produk ke dalam database SQL!`,
        updatedCount
      });
    } catch (error: any) {
      console.error('Failed to backfill images:', error);
      res.status(500).json({ error: error.message || 'Gagal memproses gambar database' });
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KlikIndomaret Scraper Server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
