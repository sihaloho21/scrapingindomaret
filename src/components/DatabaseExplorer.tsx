import React, { useState, useRef } from 'react';
import {
  Database,
  Search,
  Filter,
  Trash2,
  ExternalLink,
  RefreshCw,
  LayoutGrid,
  List,
  Eye,
  X,
  FileSpreadsheet,
  FileJson,
  Upload,
  HardDriveDownload,
  Image as ImageIcon,
  CheckCircle2,
  Copy,
  Check
} from 'lucide-react';
import { Product } from '../types/index.ts';

interface DatabaseExplorerProps {
  products: Product[];
  loading: boolean;
  onRefresh: () => void;
  onDeleteProduct: (id: number) => void;
  onClearAll: () => void;
}

export const DatabaseExplorer: React.FC<DatabaseExplorerProps> = ({
  products,
  loading,
  onRefresh,
  onDeleteProduct,
  onClearAll
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [selectedPreviewProduct, setSelectedPreviewProduct] = useState<Product | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [copiedBase64, setCopiedBase64] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetUploadId, setTargetUploadId] = useState<number | null>(null);

  const categories = ['Semua', ...Array.from(new Set(products.map((p) => p.category || 'Umum')))];

  const filteredProducts = products.filter((item) => {
    const matchesSearch = item.title.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = selectedCategory === 'Semua' || item.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredProducts.length === 0) return;
    const headers = ['ID', 'Judul Produk', 'Harga Raw', 'Harga Numerik', 'Kategori', 'Satuan', 'URL Gambar', 'Gambar Tersimpan di SQL', 'Waktu Scrape'];
    const rows = filteredProducts.map((p) => [
      p.id,
      `"${p.title.replace(/"/g, '""')}"`,
      `"${p.priceRaw}"`,
      p.priceNumeric,
      `"${p.category}"`,
      `"${p.unit}"`,
      `"${p.imageUrl}"`,
      p.imageData ? '"Ya (Base64)"' : '"Tidak"',
      `"${p.createdAt}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `klikindomaret_products_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export to JSON
  const handleExportJSON = () => {
    if (filteredProducts.length === 0) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(filteredProducts, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `klikindomaret_products_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);
  };

  // Trigger server-side image download and save to SQL
  const handleDownloadImage = async (product: Product) => {
    setDownloadingId(product.id);
    try {
      const res = await fetch(`/api/products/${product.id}/download-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: product.imageUrl })
      });
      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error('Failed to download image:', err);
    } finally {
      setDownloadingId(null);
    }
  };

  // Trigger manual file upload for a product
  const handleUploadClick = (productId: number) => {
    setTargetUploadId(productId);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || targetUploadId === null) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = reader.result as string;
      try {
        const res = await fetch(`/api/products/${targetUploadId}/upload-image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageData: base64Data })
        });
        if (res.ok) {
          onRefresh();
        }
      } catch (err) {
        console.error('Upload failed:', err);
      }
    };
    reader.readAsDataURL(file);
  };

  // Backfill/sync all images to SQL
  const handleBackfillAll = async () => {
    setBackfilling(true);
    try {
      await fetch('/api/products/backfill-images', { method: 'POST' });
      onRefresh();
    } catch (err) {
      console.error('Backfill failed:', err);
    } finally {
      setBackfilling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hidden File Input for Custom Image Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        className="hidden"
      />

      {/* Top Bar / Controls */}
      <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-5 shadow-xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row items-center gap-3 flex-1">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari judul produk..."
              className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="relative w-full sm:w-56">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full pl-8 pr-8 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Actions & View switch */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleBackfillAll}
            disabled={backfilling || products.length === 0}
            title="Download & Simpan Semua Gambar ke Database SQL"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <HardDriveDownload className={`w-3.5 h-3.5 ${backfilling ? 'animate-bounce' : ''}`} />
            <span>{backfilling ? 'Menyimpan ke SQL...' : 'Download Semua Gambar ke SQL'}</span>
          </button>

          <button
            onClick={onRefresh}
            title="Refresh Data"
            disabled={loading}
            className="p-2 bg-slate-750 hover:bg-slate-700 text-slate-300 border border-slate-600/80 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
          </button>

          {/* View Toggle */}
          <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                viewMode === 'table' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Tampilan Tabel"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Tampilan Galeri Kartu"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={handleExportCSV}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-750 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>CSV</span>
          </button>

          <button
            onClick={handleExportJSON}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-750 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileJson className="w-3.5 h-3.5 text-sky-400" />
            <span>JSON</span>
          </button>

          <button
            onClick={() => setShowClearConfirm(true)}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Semua</span>
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Kosongkan Tabel Produk?</h3>
            <p className="text-sm text-slate-300">
              Tindakan ini akan menghapus semua <strong className="text-white">{products.length}</strong> produk beserta data gambar yang tersimpan di tabel PostgreSQL <code className="text-blue-400 font-mono">products</code>. Data yang dihapus tidak dapat dipulihkan.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-medium transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  onClearAll();
                  setShowClearConfirm(false);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-lg shadow-red-600/30"
              >
                Ya, Hapus Semua Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview & Inspector Modal */}
      {selectedPreviewProduct && (
        <div
          onClick={() => setSelectedPreviewProduct(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 relative shadow-2xl space-y-4 cursor-default"
          >
            <button
              onClick={() => setSelectedPreviewProduct(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider block">
                ID #{selectedPreviewProduct.id} • {selectedPreviewProduct.category}
              </span>
              <h4 className="text-sm font-bold text-white pr-8 line-clamp-2">
                {selectedPreviewProduct.title}
              </h4>
            </div>

            {/* Display the image stored in database */}
            <div className="aspect-square bg-white rounded-xl p-4 flex items-center justify-center overflow-hidden border border-slate-700">
              <img
                src={selectedPreviewProduct.imageData || selectedPreviewProduct.imageUrl}
                alt={selectedPreviewProduct.title}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            {/* Image Storage Metadata */}
            <div className="space-y-2 text-xs bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Penyimpanan Gambar:</span>
                {selectedPreviewProduct.imageData ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30 text-[11px]">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    Tersimpan di PostgreSQL (Base64)
                  </span>
                ) : (
                  <span className="text-amber-400 text-[11px]">Hanya URL Eksternal</span>
                )}
              </div>

              {selectedPreviewProduct.imageData && (
                <div className="flex items-center justify-between text-slate-400 text-[11px]">
                  <span>Ukuran Data Gambar:</span>
                  <span className="font-mono text-slate-200">
                    {(selectedPreviewProduct.imageData.length / 1024).toFixed(1)} KB
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <button
                  onClick={() => {
                    if (selectedPreviewProduct.imageData) {
                      navigator.clipboard.writeText(selectedPreviewProduct.imageData);
                      setCopiedBase64(true);
                      setTimeout(() => setCopiedBase64(false), 2000);
                    }
                  }}
                  disabled={!selectedPreviewProduct.imageData}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition-colors cursor-pointer disabled:opacity-40"
                >
                  {copiedBase64 ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBase64 ? 'Tersalin!' : 'Salin Base64'}</span>
                </button>

                <button
                  onClick={() => handleDownloadImage(selectedPreviewProduct)}
                  disabled={downloadingId === selectedPreviewProduct.id}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600/30 hover:bg-blue-600/40 text-blue-300 border border-blue-500/40 text-xs font-medium transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${downloadingId === selectedPreviewProduct.id ? 'animate-spin' : ''}`} />
                  <span>Download Ulang & Simpan SQL</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Content: Table View */}
      {viewMode === 'table' ? (
        <div className="bg-slate-800/80 border border-slate-700 rounded-2xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/90 border-b border-slate-700/80 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4 w-12 text-center">ID</th>
                  <th className="py-3.5 px-4 w-24">GAMBAR (SQL)</th>
                  <th className="py-3.5 px-4">Judul Produk (Title)</th>
                  <th className="py-3.5 px-4 w-32">Harga (Price)</th>
                  <th className="py-3.5 px-4 w-32">Kategori</th>
                  <th className="py-3.5 px-4 w-20">Satuan</th>
                  <th className="py-3.5 px-4 w-32">Status Gambar</th>
                  <th className="py-3.5 px-4 w-28 text-center">Aksi Gambar / Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50 text-slate-200">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <div className="max-w-xs mx-auto space-y-2">
                        <Database className="w-8 h-8 text-slate-600 mx-auto" />
                        <p className="font-medium text-slate-300">Belum ada data produk tersimpan.</p>
                        <p className="text-xs text-slate-500">
                          Jalankan scraping di tab &quot;Scraper Studio&quot; atau &quot;Paste HTML&quot; untuk mengisi database.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const displayImage = p.imageData || p.imageUrl;
                    const hasDatabaseImage = !!p.imageData;

                    return (
                      <tr key={p.id} className="hover:bg-slate-750/50 transition-colors group">
                        <td className="py-3 px-4 text-center font-mono text-slate-400">
                          #{p.id}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            onClick={() => setSelectedPreviewProduct(p)}
                            className="relative w-12 h-12 rounded-lg bg-white p-1 flex items-center justify-center overflow-hidden border border-slate-600 hover:ring-2 hover:ring-blue-500 transition-all cursor-pointer shadow"
                            title="Klik untuk melihat detail & data gambar"
                          >
                            <img
                              src={displayImage}
                              alt={p.title}
                              className="max-h-full max-w-full object-contain"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = 'https://assets.klikindomaret.com/promotions/default-product.png';
                              }}
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                              <Eye className="w-3.5 h-3.5 text-white" />
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white group-hover:text-blue-300 transition-colors line-clamp-2">
                            {p.title}
                          </div>
                          {p.sourceUrl && (
                            <a
                              href={p.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-blue-400/80 hover:text-blue-300 flex items-center gap-1 mt-0.5 inline-block truncate max-w-xs"
                            >
                              <span>Lihat sumber KlikIndomaret</span>
                              <ExternalLink className="w-2.5 h-2.5 inline" />
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-amber-300 font-mono text-sm">
                            {p.priceRaw}
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {p.priceNumeric.toLocaleString('id-ID')} IDR
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 text-[11px] font-medium border border-slate-600">
                            {p.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-xs font-mono">
                          {p.unit}
                        </td>
                        <td className="py-3 px-4">
                          {hasDatabaseImage ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              Tersimpan di DB
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[10px]">
                              External URL
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleDownloadImage(p)}
                              title="Download & Simpan Gambar ke SQL"
                              disabled={downloadingId === p.id}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                            >
                              <HardDriveDownload className={`w-3.5 h-3.5 ${downloadingId === p.id ? 'animate-bounce text-emerald-400' : ''}`} />
                            </button>
                            <button
                              onClick={() => handleUploadClick(p.id)}
                              title="Upload Gambar Kustom ke SQL"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-400 hover:bg-sky-500/10 transition-colors cursor-pointer"
                            >
                              <Upload className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteProduct(p.id)}
                              title="Hapus dari database"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 bg-slate-900/60 border-t border-slate-700/80 text-xs text-slate-400 flex items-center justify-between">
            <span>
              Menampilkan <strong>{filteredProducts.length}</strong> dari <strong>{products.length}</strong> total produk
            </span>
            <span className="font-mono text-[11px]">PostgreSQL Table: public.products (Column: image_data)</span>
          </div>
        </div>
      ) : (
        /* Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredProducts.map((p) => {
            const displayImage = p.imageData || p.imageUrl;
            const hasDatabaseImage = !!p.imageData;

            return (
              <div
                key={p.id}
                className="bg-slate-800/90 border border-slate-700 rounded-xl overflow-hidden shadow-lg hover:border-blue-500/50 transition-all flex flex-col group"
              >
                <div className="relative aspect-square bg-white p-4 flex items-center justify-center cursor-pointer" onClick={() => setSelectedPreviewProduct(p)}>
                  <img
                    src={displayImage}
                    alt={p.title}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://assets.klikindomaret.com/promotions/default-product.png';
                    }}
                  />
                  <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900/80 text-white backdrop-blur">
                    #{p.id}
                  </span>

                  {hasDatabaseImage && (
                    <span className="absolute bottom-2 left-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white shadow flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" /> SQL BLOB
                    </span>
                  )}

                  <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadImage(p);
                      }}
                      title="Download Gambar ke Database"
                      className="p-1 rounded bg-slate-900/80 text-slate-300 hover:text-emerald-400 backdrop-blur"
                    >
                      <HardDriveDownload className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProduct(p.id);
                      }}
                      className="p-1 rounded bg-slate-900/80 text-slate-400 hover:text-red-400 backdrop-blur transition-colors"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 block mb-1">
                      {p.category} • {p.unit}
                    </span>
                    <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-blue-300 transition-colors" title={p.title}>
                      {p.title}
                    </h4>
                  </div>

                  <div className="pt-2 border-t border-slate-700/60 flex items-baseline justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Harga</span>
                      <strong className="text-sm font-extrabold text-amber-300">
                        {p.priceRaw}
                      </strong>
                    </div>
                    {p.sourceUrl && (
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-400 hover:text-blue-400 p-1"
                        title="Buka URL asli KlikIndomaret"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
