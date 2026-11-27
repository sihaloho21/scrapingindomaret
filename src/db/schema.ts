import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

// Users table linked with Firebase Auth
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Products table storing KlikIndomaret scraped data
export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(), // Judul produk
  priceRaw: text('price_raw').notNull(), // Harga produk (string format: e.g. Rp 14.500)
  priceNumeric: integer('price_numeric').notNull(), // Harga numerik untuk sorting/querying
  imageUrl: text('image_url').notNull(), // GAMBAR produk (URL)
  imageData: text('image_data'), // Data biner Base64 gambar yang didownload & disimpan langsung ke database SQL
  sourceUrl: text('source_url').default('https://www.klikindomaret.com'),
  category: text('category').default('Umum'),
  unit: text('unit').default('1 Pcs'),
  status: text('status').default('available'),
  scrapedBy: text('scraped_by').default('system'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Scraping execution history and logs
export const scrapingLogs = pgTable('scraping_logs', {
  id: serial('id').primaryKey(),
  targetUrl: text('target_url').notNull(),
  itemsExtracted: integer('items_extracted').notNull().default(0),
  status: text('status').notNull(), // 'success' | 'failed' | 'cf_challenge'
  method: text('method').notNull(), // 'live_fetch' | 'html_import' | 'catalog_sync'
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, () => ({}));
