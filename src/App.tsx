/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Globe,
  Database,
  Code,
  Terminal,
  Layers,
  Sparkles,
  ShoppingBag,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { Header } from './components/Header.tsx';
import { ScraperStudio } from './components/ScraperStudio.tsx';
import { HtmlParserTab } from './components/HtmlParserTab.tsx';
import { DatabaseExplorer } from './components/DatabaseExplorer.tsx';
import { SqlConsole } from './components/SqlConsole.tsx';
import { LogsAndSchema } from './components/LogsAndSchema.tsx';
import { Product, DatabaseStats } from './types/index.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<'scraper' | 'html_parser' | 'database' | 'sql_console' | 'logs_schema'>('scraper');
  const [products, setProducts] = useState<Product[]>([]);
  const [stats, setStats] = useState<DatabaseStats | null>(null);
  const [loading, setLoading] = useState(false);

  // Fetch all saved products from Cloud SQL
  const fetchProducts = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/products?limit=200');
      const data = await res.json();
      if (Array.isArray(data)) {
        setProducts(data);
      }
    } catch (err) {
      console.error('Failed to fetch products:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch stats from Cloud SQL
  const fetchStats = async () => {
    try {
      const res = await fetch('/api/stats');
      const data = await res.json();
      if (data && typeof data.totalProducts === 'number') {
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  // Refresh everything
  const handleRefresh = async () => {
    await Promise.all([fetchProducts(), fetchStats()]);
  };

  // Delete product by ID
  const handleDeleteProduct = async (id: number) => {
    try {
      const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setProducts((prev) => prev.filter((p) => p.id !== id));
        fetchStats();
      }
    } catch (err) {
      console.error('Failed to delete product:', err);
    }
  };

  // Bulk delete selected products by IDs
  const handleBulkDelete = async (ids: number[]) => {
    if (!ids.length) return;
    try {
      const res = await fetch('/api/products/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (res.ok) {
        const idSet = new Set(ids);
        setProducts((prev) => prev.filter((p) => !idSet.has(p.id)));
        fetchStats();
      }
    } catch (err) {
      console.error('Failed to bulk delete products:', err);
    }
  };

  // Update label color ('red' | 'green') for a single product
  const handleUpdateLabelColor = async (id: number, labelColor: 'red' | 'green') => {
    try {
      const res = await fetch(`/api/products/${id}/label-color`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labelColor }),
      });
      if (res.ok) {
        const data = await res.json();
        setProducts((prev) =>
          prev.map((p) => (p.id === id ? { ...p, labelColor: data.product?.labelColor || labelColor } : p))
        );
      }
    } catch (err) {
      console.error('Failed to update label color:', err);
    }
  };

  // Bulk update label color ('red' | 'green') for selected product IDs
  const handleBulkLabelColor = async (ids: number[], labelColor: 'red' | 'green') => {
    if (!ids.length) return;
    try {
      const res = await fetch('/api/products/bulk-label-color', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, labelColor }),
      });
      if (res.ok) {
        const idSet = new Set(ids);
        setProducts((prev) =>
          prev.map((p) => (idSet.has(p.id) ? { ...p, labelColor } : p))
        );
      }
    } catch (err) {
      console.error('Failed to bulk update label color:', err);
    }
  };

  // Clear all products
  const handleClearAll = async () => {
    try {
      const res = await fetch('/api/products', { method: 'DELETE' });
      if (res.ok) {
        setProducts([]);
        fetchStats();
      }
    } catch (err) {
      console.error('Failed to clear all products:', err);
    }
  };

  useEffect(() => {
    handleRefresh();
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-blue-600 selection:text-white">
      {/* Header */}
      <Header stats={stats} onRefresh={handleRefresh} />

      {/* Navigation Tabs Bar */}
      <div className="border-b border-slate-800 bg-slate-900/60 sticky top-[69px] z-30 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-1 sm:space-x-4 overflow-x-auto py-2 scrollbar-none" aria-label="Tabs">
            <button
              onClick={() => setActiveTab('scraper')}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'scraper'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Scraper Studio (URL)</span>
            </button>

            <button
              onClick={() => setActiveTab('html_parser')}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'html_parser'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Code className="w-3.5 h-3.5" />
              <span>Paste HTML Parser</span>
            </button>

            <button
              onClick={() => setActiveTab('database')}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'database'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL Database Explorer</span>
              {products.length > 0 && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  activeTab === 'database' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                }`}>
                  {products.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('sql_console')}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'sql_console'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Query Console (Cloud SQL)</span>
            </button>

            <button
              onClick={() => setActiveTab('logs_schema')}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'logs_schema'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Skema & Riwayat Log</span>
            </button>
          </nav>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'scraper' && (
          <ScraperStudio
            onScrapeSuccess={handleRefresh}
            onNavigateToTab={(tab) => setActiveTab(tab as any)}
          />
        )}

        {activeTab === 'html_parser' && (
          <HtmlParserTab
            onSuccess={handleRefresh}
            onNavigateToTab={(tab) => setActiveTab(tab as any)}
          />
        )}

        {activeTab === 'database' && (
          <DatabaseExplorer
            products={products}
            loading={loading}
            onRefresh={handleRefresh}
            onDeleteProduct={handleDeleteProduct}
            onBulkDelete={handleBulkDelete}
            onUpdateLabelColor={handleUpdateLabelColor}
            onBulkLabelColor={handleBulkLabelColor}
            onClearAll={handleClearAll}
          />
        )}

        {activeTab === 'sql_console' && (
          <SqlConsole />
        )}

        {activeTab === 'logs_schema' && (
          <LogsAndSchema />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/80 py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Terhubung ke PostgreSQL Cloud SQL • Drizzle ORM • Cheerio Engine</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <a
              href="https://www.klikindomaret.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-blue-400 flex items-center gap-1 transition-colors"
            >
              <span>KlikIndomaret.com</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
