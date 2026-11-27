import React, { useState } from 'react';
import { Terminal, Play, CheckCircle2, AlertCircle, Copy, Sparkles, Database } from 'lucide-react';

const PRESET_QUERIES = [
  {
    label: 'Semua Produk (Diurutkan dari Termahal)',
    query: `SELECT id, title, price_raw, price_numeric, category, unit FROM products ORDER BY price_numeric DESC;`
  },
  {
    label: 'Agregasi Kategori & Rata-rata Harga',
    query: `SELECT category, count(*) AS total_produk, round(avg(price_numeric)) AS rata_rata_harga, min(price_numeric) AS harga_terendah, max(price_numeric) AS harga_tertinggi FROM products GROUP BY category ORDER BY total_produk DESC;`
  },
  {
    label: 'Produk Murah Meriah (< Rp 20.000)',
    query: `SELECT id, title, price_raw, category, image_url FROM products WHERE price_numeric < 20000 ORDER BY price_numeric ASC;`
  },
  {
    label: 'Riwayat Eksekusi Scraping (Logs)',
    query: `SELECT id, target_url, items_extracted, status, method, created_at FROM scraping_logs ORDER BY id DESC LIMIT 10;`
  },
  {
    label: 'Inspeksi Data Gambar SQL (Base64 Byte Size)',
    query: `SELECT id, title, price_raw, length(image_data) AS ukuran_gambar_bytes, substring(image_data, 1, 35) AS format_data_sql FROM products ORDER BY id ASC LIMIT 10;`
  },
  {
    label: 'Struktur Tabel & Kolom (Information Schema)',
    query: `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position;`
  }
];

export const SqlConsole: React.FC = () => {
  const [query, setQuery] = useState(PRESET_QUERIES[0].query);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    rowCount: number;
    fields: string[];
    rows: any[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [executionTime, setExecutionTime] = useState<number | null>(null);

  const handleExecute = async (queryToRun: string = query) => {
    if (!queryToRun.trim()) return;

    setLoading(true);
    setError(null);
    const start = performance.now();

    try {
      const res = await fetch('/api/sql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryToRun })
      });

      const data = await res.json();
      const end = performance.now();
      setExecutionTime(Math.round(end - start));

      if (!res.ok) {
        throw new Error(data.error || 'Eksekusi query SQL gagal');
      }

      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Gagal menjalankan query SQL');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold mb-2">
              <Database className="w-3.5 h-3.5" />
              <span>PostgreSQL Direct Query Console</span>
            </div>
            <h2 className="text-xl font-bold text-white">
              Cloud SQL Query Console
            </h2>
            <p className="text-sm text-slate-300 mt-0.5">
              Jalankan query SQL relasional langsung ke tabel PostgreSQL yang menyimpan hasil scraping KlikIndomaret.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 font-mono">Dialect: PostgreSQL</span>
          </div>
        </div>

        {/* Preset Query Chips */}
        <div className="space-y-2 mb-4">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
            Pintasan Query SQL Siap Pakai:
          </span>
          <div className="flex flex-wrap gap-2">
            {PRESET_QUERIES.map((p, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setQuery(p.query);
                  handleExecute(p.query);
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-750 text-slate-300 hover:text-white border border-slate-700 hover:border-blue-500/50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Query Input Editor */}
        <div className="space-y-3">
          <div className="relative">
            <textarea
              rows={4}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="SELECT * FROM products LIMIT 10;"
              className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-emerald-400 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              *Hanya query baca (SELECT) yang diizinkan untuk keamanan data.
            </span>

            <button
              onClick={() => handleExecute(query)}
              disabled={loading || !query.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Mengeksekusi...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Jalankan Query SQL (Execute)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Error display */}
      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-red-200 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          <span className="font-mono text-xs">{error}</span>
        </div>
      )}

      {/* Results Table */}
      {result && (
        <div className="bg-slate-800/80 border border-slate-700 rounded-2xl overflow-hidden shadow-xl">
          <div className="px-5 py-3 bg-slate-900 border-b border-slate-700/80 flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold text-white">
                Hasil Query: <strong className="font-mono text-emerald-400">{result.rowCount}</strong> baris ditemukan
              </span>
            </div>
            {executionTime !== null && (
              <span className="font-mono text-[11px] text-slate-400">
                Waktu eksekusi: {executionTime}ms
              </span>
            )}
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 sticky top-0 border-b border-slate-700 font-mono text-slate-400 uppercase text-[10px] tracking-wider">
                <tr>
                  {result.fields.map((col, i) => (
                    <th key={i} className="py-2.5 px-4 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50 font-mono text-[11px] text-slate-300">
                {result.rows.length === 0 ? (
                  <tr>
                    <td colSpan={result.fields.length} className="py-8 text-center text-slate-500">
                      Query berhasil dieksekusi tetapi mengembalikan 0 baris data.
                    </td>
                  </tr>
                ) : (
                  result.rows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-slate-750/50 transition-colors">
                      {result.fields.map((col, colIdx) => {
                        const val = row[col];
                        const isImageUrl = typeof val === 'string' && (val.startsWith('http') && (val.includes('.jpg') || val.includes('.png') || val.includes('.jpeg')));
                        return (
                          <td key={colIdx} className="py-2.5 px-4 max-w-xs truncate">
                            {isImageUrl ? (
                              <div className="flex items-center gap-2">
                                <img src={val} alt="preview" className="w-7 h-7 object-contain bg-white rounded p-0.5" />
                                <span className="truncate text-slate-400" title={val}>{val}</span>
                              </div>
                            ) : val !== null && val !== undefined ? (
                              String(val)
                            ) : (
                              <span className="text-slate-600 italic">null</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
