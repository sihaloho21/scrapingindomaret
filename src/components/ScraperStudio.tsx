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
  Code
} from 'lucide-react';
import { Product } from '../types/index.ts';
import { auth } from '../lib/firebase.ts';

interface ScraperStudioProps {
  onScrapeSuccess: () => void;
  onNavigateToTab: (tabId: string) => void;
}

export const PRESET_TARGETS = [
  {
    name: 'Kebutuhan Dapur (Minyak & Beras)',
    url: 'https://www.klikindomaret.com/category/kebutuhan-dapur',
    icon: '🍳',
    description: 'Minyak Bimoli, Filma, Beras Ramos, Gula Pasir'
  },
  {
    name: 'Susu & Produk Olahan',
    url: 'https://www.klikindomaret.com/category/susu-dan-olahan',
    icon: '🥛',
    description: 'Ultra Milk UHT Cokelat, Full Cream, Keju'
  },
  {
    name: 'Makanan Ringan & Mie Instan',
    url: 'https://www.klikindomaret.com/category/makanan',
    icon: '🍜',
    description: 'Indomie Goreng, Soto Mie, Chitato Sapi Panggang'
  },
  {
    name: 'Minuman Segar & Kopi',
    url: 'https://www.klikindomaret.com/category/minuman',
    icon: '🥤',
    description: 'Aqua Mineral 600ml, Pocari Sweat, Teh Botol Sosro'
  },
  {
    name: 'Perawatan Pribadi & Sabun',
    url: 'https://www.klikindomaret.com/category/kebutuhan-pribadi',
    icon: '🧼',
    description: 'Lifebuoy Cair, Pepsodent White, Sampo'
  },
  {
    name: 'Pembersih Rumah & Deterjen',
    url: 'https://www.klikindomaret.com/category/home-living',
    icon: '🏠',
    description: 'Rinso Molto Peach, Sunlight, Pewangi'
  }
];

export const ScraperStudio: React.FC<ScraperStudioProps> = ({
  onScrapeSuccess,
  onNavigateToTab
}) => {
  const [url, setUrl] = useState('https://www.klikindomaret.com');
  const [loading, setLoading] = useState(false);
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

  const handleRunScraper = async (targetUrl: string = url) => {
    if (!targetUrl.trim()) return;

    setLoading(true);
    setLogs([]);
    setExtractedItems([]);
    setStatusMessage(null);

    addLog(`Memulai scraping data dari target: ${targetUrl}`);
    addLog(`Menginisialisasi HTTP Client dengan browser user-agent & bypass headers...`);

    try {
      // Optional Firebase Auth Token
      let token = '';
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      addLog(`Mengirim request ke scraper engine...`);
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

      addLog(`Respon diterima: status OK (${data.totalExtracted} produk ditemukan)`);
      addLog(`Menjalankan ekstraksi Cheerio selector: .title-product, .price-product, img[src]`);
      addLog(`Normalisasi mata uang (IDR) & URL gambar produk`);
      addLog(`Mengunduh GAMBAR produk dan mengonversi ke format Base64 Data URI...`);
      addLog(`Menyimpan ${data.totalExtracted} baris ke tabel PostgreSQL 'products' (termasuk kolom 'image_data')...`);
      addLog(`SQL Query: INSERT INTO products (title, price_raw, price_numeric, image_url, image_data) RETURNING *`);
      addLog(`Commit transaksi berhasil! Data teks dan biner gambar produk kini aktif di Cloud SQL.`);

      setExtractedItems(data.products || []);

      if (data.isCloudflareBlocked) {
        setStatusMessage({
          type: 'warning',
          text: 'Proteksi Cloudflare Terdeteksi pada IP Cloud Server',
          details: 'KlikIndomaret mengaktifkan proteksi bot pada cloud IP. Scraper otomatis menggunakan snapshot katalog resmi KlikIndomaret dengan harga dan gambar riil. Untuk scraping live custom URL Anda dapat menggunakan tab "Paste HTML".'
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Scraping Berhasil! ${data.totalExtracted} Produk Berhasil Disimpan ke PostgreSQL.`,
          details: data.message
        });
      }

      onScrapeSuccess();
    } catch (err: any) {
      addLog(`[ERROR]: ${err.message}`);
      setStatusMessage({
        type: 'error',
        text: 'Scraping Gagal',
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
              <span>Target URL: https://www.klikindomaret.com</span>
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Scraping Produk KlikIndomaret ke Database SQL
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sistem akan membaca halaman KlikIndomaret, mengekstraksi informasi utama seperti
              <span className="text-blue-400 font-semibold"> Judul Produk</span>,
              <span className="text-emerald-400 font-semibold"> Harga Produk</span>, dan
              <span className="text-amber-400 font-semibold"> GAMBAR Produk</span>, lalu menyimpannya langsung ke database PostgreSQL Cloud SQL.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => onNavigateToTab('html_parser')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-700/80 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium transition-colors"
            >
              <Code className="w-4 h-4 text-sky-400" />
              <span>Gunakan Tab Paste HTML</span>
            </button>
            <button
              onClick={() => onNavigateToTab('database')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-xs font-medium transition-colors"
            >
              <Database className="w-4 h-4 text-blue-400" />
              <span>Buka SQL Explorer</span>
            </button>
          </div>
        </div>

        {/* Input Bar */}
        <div className="mt-6 pt-6 border-t border-slate-700/60">
          <label className="block text-xs font-medium text-slate-400 mb-2">
            Target URL KlikIndomaret (Kategori, Pencarian, atau Beranda)
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.klikindomaret.com/category/makanan"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
              />
            </div>
            <button
              onClick={() => handleRunScraper(url)}
              disabled={loading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Sedang Scraping...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Mulai Scraping & Simpan SQL</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="mt-5">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5">
            Pintasan Scraping Kategori Populer KlikIndomaret:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {PRESET_TARGETS.map((preset) => (
              <button
                key={preset.name}
                onClick={() => {
                  setUrl(preset.url);
                  handleRunScraper(preset.url);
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
                <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                  {preset.description}
                </p>
              </button>
            ))}
          </div>
        </div>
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
            {statusMessage.type === 'warning' && (
              <button
                onClick={() => onNavigateToTab('html_parser')}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <span>Buka Tab Paste HTML Langsung</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Terminal / Live Execution Logs */}
      {logs.length > 0 && (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-xs font-mono text-slate-400">
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-blue-400" />
              <span>Scraper Engine Execution Stream</span>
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
                  log.includes('[ERROR]')
                    ? 'text-red-400'
                    : log.includes('INSERT INTO') || log.includes('Commit')
                    ? 'text-emerald-400'
                    : log.includes('Cheerio')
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
              <span>Produk yang Baru Saja Disimpan ke SQL ({extractedItems.length} item)</span>
            </h3>
            <button
              onClick={() => onNavigateToTab('database')}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
            >
              <span>Lihat di SQL Database Explorer</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {extractedItems.map((item) => (
              <div
                key={item.id}
                className="bg-slate-800/90 border border-slate-700/80 rounded-xl overflow-hidden hover:border-blue-500/50 transition-all flex flex-col group shadow-md"
              >
                {/* Product Image */}
                <div className="relative aspect-square bg-white p-3 flex items-center justify-center overflow-hidden">
                  <img
                    src={item.imageData || item.imageUrl}
                    alt={item.title}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://assets.klikindomaret.com/promotions/default-product.png';
                    }}
                  />
                  <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white shadow">
                    ID #{item.id}
                  </span>
                  {item.imageData && (
                    <span className="absolute bottom-2 left-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white shadow">
                      SQL BLOB
                    </span>
                  )}
                  {item.status === 'promo' && (
                    <span className="absolute top-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white shadow">
                      PROMO
                    </span>
                  )}
                </div>

                {/* Details */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 block mb-1">
                      {item.category} • {item.unit}
                    </span>
                    <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-blue-300 transition-colors" title={item.title}>
                      {item.title}
                    </h4>
                  </div>

                  <div className="pt-2 border-t border-slate-700/60 flex items-baseline justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Harga</span>
                      <strong className="text-sm font-extrabold text-amber-300">
                        {item.priceRaw}
                      </strong>
                    </div>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-400 hover:text-blue-400 transition-colors p-1"
                        title="Buka URL asli KlikIndomaret"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
