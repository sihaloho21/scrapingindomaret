import React, { useState } from 'react';
import { Code, Play, CheckCircle2, AlertCircle, Copy, Sparkles, Database, FileText } from 'lucide-react';
import { Product } from '../types/index.ts';
import { auth } from '../lib/firebase.ts';

interface HtmlParserTabProps {
  onSuccess: () => void;
  onNavigateToTab: (tabId: string) => void;
}

const SAMPLE_KLIKINDOMARET_HTML = `
<!-- Contoh HTML Cuplikan Halaman Produk KlikIndomaret (data-src, _next/image, dan atribut kosong) -->
<div class="product-collection">
  <div class="wr-item" data-product-id="20129841">
    <div class="item-img">
      <a href="/product/indomaret-mi-goreng-pedas-cup-92g">
        <img class="lazy product-img"
             data-src="https://cdn-klik.klikindomaret.com/klik-catalog/product/20129841_meta.jpg"
             src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
             alt="Indomaret Mi Goreng Pedas Cup 92g" />
      </a>
    </div>
    <div class="item-title">
      <a href="/product/indomaret-mi-goreng-pedas-cup-92g" class="title-product">
        Indomaret Mi Goreng Pedas Cup 92g
      </a>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 5.200</span>
    </div>
  </div>

  <div class="wr-item" data-product-id="20129831">
    <div class="item-img">
      <a href="/product/indomaret-minyak-goreng-pouch-2l">
        <img src="/_next/image?url=https%3A%2F%2Fcdn-klik.klikindomaret.com%2Fklik-catalog%2Fproduct%2F20129831_thumb.jpg&w=640&q=75"
             alt="Indomaret Minyak Goreng Pouch 2L" class="product-img" />
      </a>
    </div>
    <div class="item-title">
      <a href="/product/indomaret-minyak-goreng-pouch-2l" class="title-product">
        Indomaret Minyak Goreng Pouch 2L
      </a>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 34.500</span>
    </div>
  </div>

  <div class="wr-item" data-product-id="20142940">
    <div class="item-img">
      <a href="/product/indomaret-air-mineral-600ml">
        <img data-src="" src="" alt="Indomaret Air Mineral Botol 600ml" class="product-img" />
      </a>
    </div>
    <div class="item-title">
      <a href="/product/indomaret-air-mineral-600ml" class="title-product">
        Indomaret Air Mineral Botol 600ml
      </a>
    </div>
    <div class="item-price">
      <span class="price-product">Rp 3.000</span>
    </div>
  </div>
</div>
`.trim();

export const HtmlParserTab: React.FC<HtmlParserTabProps> = ({ onSuccess, onNavigateToTab }) => {
  const [htmlContent, setHtmlContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('https://www.klikindomaret.com');
  const [loading, setLoading] = useState(false);
  const [savedProducts, setSavedProducts] = useState<Product[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleLoadSample = () => {
    setHtmlContent(SAMPLE_KLIKINDOMARET_HTML);
    setMessage(null);
  };

  const handleParseAndSave = async () => {
    if (!htmlContent.trim()) {
      setMessage({ type: 'error', text: 'Masukkan kode HTML KlikIndomaret terlebih dahulu.' });
      return;
    }

    setLoading(true);
    setMessage(null);
    setSavedProducts([]);

    try {
      let token = '';
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      const res = await fetch('/api/scrape/html', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          html: htmlContent,
          sourceUrl: sourceUrl.trim() || 'https://www.klikindomaret.com'
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses HTML');
      }

      setSavedProducts(data.products || []);
      setMessage({
        type: 'success',
        text: `Sukses! ${data.totalExtracted} produk berhasil diekstrak menggunakan parser Cheerio dan disimpan ke PostgreSQL.`
      });
      onSuccess();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Gagal memproses kode HTML' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro card */}
      <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-400 text-xs font-semibold mb-2">
              <Code className="w-3.5 h-3.5" />
              <span>Cheerio DOM Parser Engine</span>
            </div>
            <h2 className="text-xl font-bold text-white">
              Parser Raw HTML KlikIndomaret
            </h2>
            <p className="text-sm text-slate-300 mt-1 max-w-2xl">
              Tempelkan (paste) potongan kode HTML dari halaman KlikIndomaret. Parser Cheerio di server akan mengekstrak <strong className="text-blue-400">judul produk</strong>, <strong className="text-emerald-400">harga produk</strong>, dan <strong className="text-amber-400">gambar produk</strong> secara presisi, lalu menyimpannya ke database PostgreSQL.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-650 text-slate-200 border border-slate-600 text-xs font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Muat Contoh HTML DOM</span>
            </button>
            <button
              onClick={() => setHtmlContent('')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-400 hover:text-slate-300 border border-slate-700 text-xs transition-colors cursor-pointer"
            >
              Kosongkan
            </button>
          </div>
        </div>

        {/* Instructions Collapsible / Help */}
        <div className="mt-4 p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/60 text-xs text-slate-300 flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-400 shrink-0" />
            <span>
              <strong>Tips Menyalin dari Browser:</strong> Buka <em>https://www.klikindomaret.com</em> di browser, tekan F12 (Inspect Element), klik kanan pada kontainer produk (<code className="text-sky-300">.wr-item</code> atau grid produk), pilih <strong>Copy &rarr; Copy outerHTML</strong>, lalu tempel di bawah.
            </span>
          </div>
        </div>

        {/* Input Form */}
        <div className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              URL Sumber Referensi (Opsional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://www.klikindomaret.com"
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-400">
                Kode HTML (.wr-item, .product-collection, atau seluruh halaman)
              </label>
              <span className="text-[11px] text-slate-500 font-mono">
                {htmlContent.length} karakter
              </span>
            </div>
            <textarea
              rows={9}
              value={htmlContent}
              onChange={(e) => setHtmlContent(e.target.value)}
              placeholder="<div class=&quot;wr-item&quot;>&#10;  <div class=&quot;title-product&quot;>Indomie Mi Goreng Spesial Plus 85g</div>&#10;  <div class=&quot;price-product&quot;>Rp 3.200</div>&#10;  <img src=&quot;https://assets.klikindomaret.com/...&quot; />&#10;</div>"
              className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-emerald-300 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono leading-relaxed"
            />
          </div>

          <button
            onClick={handleParseAndSave}
            disabled={loading || !htmlContent.trim()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Memproses Cheerio & Menyimpan ke SQL...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Ekstrak HTML & Simpan ke PostgreSQL</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Feedback Message */}
      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
              : 'bg-red-950/40 border-red-500/30 text-red-200'
          }`}
        >
          <div className="flex items-center gap-3">
            {message.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>

          {message.type === 'success' && (
            <button
              onClick={() => onNavigateToTab('database')}
              className="px-3 py-1 bg-emerald-600/30 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              Lihat di Database Explorer &rarr;
            </button>
          )}
        </div>
      )}

      {/* Extracted preview */}
      {savedProducts.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-400" />
            <span>Hasil Ekstraksi HTML yang Berhasil Disimpan ({savedProducts.length} item)</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {savedProducts.map((p) => (
              <div
                key={p.id}
                className="bg-slate-800/90 border border-slate-700 rounded-xl p-3 flex gap-3 items-center shadow"
              >
                <div className="w-16 h-16 bg-white rounded-lg p-1.5 flex items-center justify-center shrink-0 overflow-hidden relative border border-slate-700">
                  <img
                    src={p.imageData || p.imageUrl || `/api/products/${p.id}/image`}
                    alt={p.title}
                    className="max-h-full max-w-full object-contain"
                    onError={(e) => {
                      const img = e.target as HTMLImageElement;
                      if (!img.dataset.fallbackAttempted) {
                        img.dataset.fallbackAttempted = 'true';
                        img.src = `/api/products/${p.id}/image`;
                      }
                    }}
                  />
                  {p.imageData && (
                    <span className="absolute bottom-0.5 right-0.5 text-[8px] bg-emerald-600 text-white font-bold px-1 rounded">
                      SQL
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-[10px] text-slate-400 block font-mono">ID #{p.id} • {p.category}</span>
                  <h5 className="text-xs font-bold text-white truncate" title={p.title}>{p.title}</h5>
                  <div className="text-xs font-extrabold text-amber-300">{p.priceRaw}</div>
                  {p.description && (
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">{p.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
