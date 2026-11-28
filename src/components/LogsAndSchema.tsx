import React, { useEffect, useState } from 'react';
import { Database, Clock, RefreshCw, Key, Layers, CheckCircle2, ShieldCheck } from 'lucide-react';
import { ScrapingLog } from '../types/index.ts';

export const LogsAndSchema: React.FC = () => {
  const [logs, setLogs] = useState<ScrapingLog[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/logs');
      const data = await res.json();
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  return (
    <div className="space-y-6">
      {/* Schema Architecture Cards */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-400" />
          <span>Skema Relasional Database PostgreSQL (Cloud SQL)</span>
        </h3>
        <p className="text-xs text-slate-400">
          Struktur tabel yang digunakan untuk menyimpan data hasil scraping produk KlikIndomaret dan log operasional.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-3">
          {/* Table: products */}
          <div className="bg-slate-800/90 border border-slate-700 rounded-xl p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-400" />
                <span className="font-bold text-white text-xs font-mono">public.products</span>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30">
                Core Table
              </span>
            </div>
            <div className="space-y-1.5 text-[11px] font-mono">
              <div className="flex justify-between items-center text-slate-300">
                <span className="flex items-center gap-1 font-semibold text-amber-300">
                  <Key className="w-2.5 h-2.5" /> id
                </span>
                <span className="text-slate-500">SERIAL (PK)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">title</span>
                <span className="text-slate-500">TEXT (Judul Produk)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">price_raw</span>
                <span className="text-slate-500">TEXT (Format Rp)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">price_numeric</span>
                <span className="text-slate-500">INTEGER (Nilai IDR)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-amber-300">previous_price_numeric</span>
                <span className="text-slate-500">INTEGER (Harga Sebelumnya)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">image_url</span>
                <span className="text-slate-500">TEXT (URL Gambar)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-emerald-400">image_data</span>
                <span className="text-emerald-400/80">TEXT (BLOB Base64 Gambar di SQL)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">description</span>
                <span className="text-slate-500">TEXT (Deskripsi Produk)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">label_color</span>
                <span className="text-slate-500">TEXT (&apos;red&apos; | &apos;green&apos;)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>source_url</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>category</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>unit</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>status</span>
                <span className="text-slate-500">TEXT (available | out_of_stock)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>last_scraped_at</span>
                <span className="text-slate-500">TIMESTAMP</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>created_at</span>
                <span className="text-slate-500">TIMESTAMP</span>
              </div>
            </div>
          </div>

          {/* Table: scraping_logs */}
          <div className="bg-slate-800/90 border border-slate-700 rounded-xl p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-white text-xs font-mono">public.scraping_logs</span>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Audit Table
              </span>
            </div>
            <div className="space-y-1.5 text-[11px] font-mono">
              <div className="flex justify-between items-center text-slate-300">
                <span className="flex items-center gap-1 font-semibold text-amber-300">
                  <Key className="w-2.5 h-2.5" /> id
                </span>
                <span className="text-slate-500">SERIAL (PK)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">target_url</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">items_extracted</span>
                <span className="text-slate-500">INTEGER</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">status</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>method</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>notes</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>created_at</span>
                <span className="text-slate-500">TIMESTAMP</span>
              </div>
            </div>
          </div>

          {/* Table: users */}
          <div className="bg-slate-800/90 border border-slate-700 rounded-xl p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <span className="font-bold text-white text-xs font-mono">public.users</span>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30">
                Auth Table
              </span>
            </div>
            <div className="space-y-1.5 text-[11px] font-mono">
              <div className="flex justify-between items-center text-slate-300">
                <span className="flex items-center gap-1 font-semibold text-amber-300">
                  <Key className="w-2.5 h-2.5" /> id
                </span>
                <span className="text-slate-500">SERIAL (PK)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-sky-300">uid</span>
                <span className="text-slate-500">TEXT (UNIQUE / UID)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span className="font-semibold text-white">email</span>
                <span className="text-slate-500">TEXT</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>created_at</span>
                <span className="text-slate-500">TIMESTAMP</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-slate-800/80 border border-slate-700 rounded-2xl overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            <h4 className="font-bold text-white text-sm">Riwayat Eksekusi Scraping (Audit Log)</h4>
          </div>
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="p-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-lg border border-slate-700 text-xs transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 border-b border-slate-700/80 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4 w-12">ID</th>
                <th className="py-3 px-4">Target URL</th>
                <th className="py-3 px-4 w-28">Jumlah Item</th>
                <th className="py-3 px-4 w-28">Metode</th>
                <th className="py-3 px-4 w-28">Status</th>
                <th className="py-3 px-4">Catatan</th>
                <th className="py-3 px-4 w-32">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 text-slate-300 font-mono text-[11px]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Belum ada riwayat aktivitas scraping.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-750/50 transition-colors">
                    <td className="py-2.5 px-4 text-slate-500">#{log.id}</td>
                    <td className="py-2.5 px-4 text-slate-200 truncate max-w-xs" title={log.targetUrl}>
                      {log.targetUrl}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-emerald-400">
                      {log.itemsExtracted} item
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-[10px]">
                        {log.method}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          log.status === 'success'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : log.status === 'cf_mitigated'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-red-500/20 text-red-300 border border-red-500/40'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 max-w-sm truncate" title={log.notes}>
                      {log.notes || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 text-[10px]">
                      {log.createdAt ? new Date(log.createdAt).toLocaleTimeString('id-ID') : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
