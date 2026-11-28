import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  CheckCircle2,
  Copy,
  Check,
  CheckSquare,
  Square,
  FileCode2,
  Download,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Zap,
  Minus,
  Clock,
  Loader2
} from 'lucide-react';
import { Product, BulkReScrapeResponse } from '../types/index.ts';

interface DatabaseExplorerProps {
  products: Product[];
  loading: boolean;
  onRefresh: () => void;
  onDeleteProduct: (id: number) => void;
  onBulkDelete: (ids: number[]) => Promise<void> | void;
  onUpdateLabelColor: (id: number, labelColor: 'red' | 'green') => Promise<void> | void;
  onBulkLabelColor: (ids: number[], labelColor: 'red' | 'green') => Promise<void> | void;
  onClearAll: () => void;
}

function sanitizePipeField(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/\|/g, '/')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const DatabaseExplorer: React.FC<DatabaseExplorerProps> = ({
  products,
  loading,
  onRefresh,
  onDeleteProduct,
  onBulkDelete,
  onUpdateLabelColor,
  onBulkLabelColor,
  onClearAll
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [selectedLabelFilter, setSelectedLabelFilter] = useState<'all' | 'red' | 'green' | 'price_changed' | 'out_of_stock'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [selectedPreviewProduct, setSelectedPreviewProduct] = useState<Product | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [copiedBase64, setCopiedBase64] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetUploadId, setTargetUploadId] = useState<number | null>(null);

  // Bulk checklist & action states
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDownloadingImages, setBulkDownloadingImages] = useState(false);
  const [bulkUpdatingLabel, setBulkUpdatingLabel] = useState(false);
  const [updatingLabelId, setUpdatingLabelId] = useState<number | null>(null);
  const [showConverterModal, setShowConverterModal] = useState(false);
  const [defaultStock, setDefaultStock] = useState<string>('20');
  const [priceMode, setPriceMode] = useState<'numeric' | 'raw'>('numeric');
  const [includeFormatHeader, setIncludeFormatHeader] = useState(false);
  const [copiedConverted, setCopiedConverted] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);
  const [dedupFeedback, setDedupFeedback] = useState<string | null>(null);

  // Bulk Re-Scrape (Cek & Update Harga Terbaru) states
  const [showReScrapeModal, setShowReScrapeModal] = useState(false);
  const [reScrapeFastMode, setReScrapeFastMode] = useState(true); // Default: Mode Cepat (cek harga saja tanpa download ulang gambar)
  const [setRedOnOutOfStock, setSetRedOnOutOfStock] = useState(true);
  const [setRedOnPriceChange, setSetRedOnPriceChange] = useState(false);
  const [reScraping, setReScraping] = useState(false);
  const [reScrapeError, setReScrapeError] = useState<string | null>(null);
  const [reScrapeReport, setReScrapeReport] = useState<BulkReScrapeResponse | null>(null);

  // Keep selectedIds valid when products list changes
  useEffect(() => {
    const validIdSet = new Set(products.map((p) => p.id));
    setSelectedIds((prev) => prev.filter((id) => validIdSet.has(id)));
  }, [products]);

  const categories = ['Semua', ...Array.from(new Set(products.map((p) => p.category || 'Umum')))];

  const labelCounts = useMemo(() => {
    let red = 0;
    let green = 0;
    let priceChanged = 0;
    let outOfStock = 0;
    for (const p of products) {
      if (p.labelColor === 'green') green++;
      else red++;
      if (p.previousPriceNumeric && p.previousPriceNumeric > 0 && p.previousPriceNumeric !== p.priceNumeric) {
        priceChanged++;
      }
      if (p.status === 'out_of_stock') {
        outOfStock++;
      }
    }
    return { red, green, priceChanged, outOfStock };
  }, [products]);

  const duplicateCount = useMemo(() => {
    const seenTitles = new Set<string>();
    const seenUrls = new Set<string>();
    let dups = 0;
    for (const p of products) {
      const tKey = (p.title || '').toLowerCase().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      let uKey = '';
      if (p.sourceUrl) {
        try {
          const parsed = new URL(p.sourceUrl.trim());
          const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
          if (cleanPath && cleanPath !== '/') {
            uKey = `${parsed.origin.toLowerCase()}${cleanPath}`;
          }
        } catch {
          uKey = '';
        }
      }
      const isDup = (uKey && seenUrls.has(uKey)) || (tKey && seenTitles.has(tKey));
      if (isDup) {
        dups++;
      } else {
        if (uKey) seenUrls.add(uKey);
        if (tKey) seenTitles.add(tKey);
      }
    }
    return dups;
  }, [products]);

  const filteredProducts = products.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.description || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = selectedCategory === 'Semua' || item.category === selectedCategory;
    const effectiveLabel = item.labelColor === 'green' ? 'green' : 'red';
    const hasPriceChange = Boolean(
      item.previousPriceNumeric && item.previousPriceNumeric > 0 && item.previousPriceNumeric !== item.priceNumeric
    );
    const isOos = item.status === 'out_of_stock';

    let matchesFilter = true;
    if (selectedLabelFilter === 'red' || selectedLabelFilter === 'green') {
      matchesFilter = effectiveLabel === selectedLabelFilter;
    } else if (selectedLabelFilter === 'price_changed') {
      matchesFilter = hasPriceChange;
    } else if (selectedLabelFilter === 'out_of_stock') {
      matchesFilter = isOos;
    }

    return matchesSearch && matchesCat && matchesFilter;
  });

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedProducts = useMemo(
    () => products.filter((p) => selectedIdSet.has(p.id)),
    [products, selectedIdSet]
  );

  const selectedRescrapeCounts = useMemo(() => {
    let validUrlCount = 0;
    let skippedUrlCount = 0;
    for (const p of selectedProducts) {
      if (p.sourceUrl && /\/(xpress|product)\/[^/?#]+/i.test(p.sourceUrl)) {
        validUrlCount++;
      } else {
        skippedUrlCount++;
      }
    }
    return { validUrlCount, skippedUrlCount };
  }, [selectedProducts]);

  const allFilteredSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedIdSet.has(p.id));

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProducts.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredProducts.map((p) => p.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const clearSelection = () => setSelectedIds([]);

  // Convert selected products into: nama|harga|stok|kategori|deskripsi|gambar1
  const convertedPipeText = useMemo(() => {
    const stockValue = defaultStock.trim() === '' ? '20' : defaultStock.trim();
    const lines = selectedProducts.map((p) => {
      const nama = sanitizePipeField(p.title);
      const harga = priceMode === 'numeric' ? String(p.priceNumeric ?? 0) : sanitizePipeField(p.priceRaw);
      const stok = sanitizePipeField(stockValue);
      const kategori = sanitizePipeField(p.category || 'Umum');
      const deskripsi = sanitizePipeField(p.description || '');
      const gambar1 =
        sanitizePipeField(p.imageUrl) ||
        (p.imageData && typeof window !== 'undefined'
          ? `${window.location.origin}/api/products/${p.id}/image`
          : '');
      return `${nama}|${harga}|${stok}|${kategori}|${deskripsi}|${gambar1}`;
    });

    if (includeFormatHeader) {
      return ['nama|harga|stok|kategori|deskripsi|gambar1', ...lines].join('\n');
    }
    return lines.join('\n');
  }, [selectedProducts, defaultStock, priceMode, includeFormatHeader]);

  const handleCopyConverted = () => {
    if (!convertedPipeText) return;
    navigator.clipboard.writeText(convertedPipeText);
    setCopiedConverted(true);
    setTimeout(() => setCopiedConverted(false), 2000);
  };

  const handleDownloadConvertedTxt = () => {
    if (!convertedPipeText) return;
    const blob = new Blob([convertedPipeText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `klikindomaret_bulk_format_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Export to CSV (can export specific list or all filtered)
  const handleExportCSV = (itemsToExport: Product[] = filteredProducts, suffix: string = 'all') => {
    if (itemsToExport.length === 0) return;
    const headers = [
      'ID',
      'Label Warna',
      'Judul Produk',
      'Harga Raw',
      'Harga Numerik',
      'Stok Default',
      'Deskripsi Produk',
      'Kategori',
      'Satuan',
      'URL Gambar',
      'Gambar Tersimpan di SQL',
      'Waktu Scrape'
    ];
    const rows = itemsToExport.map((p) => [
      p.id,
      p.labelColor === 'green' ? '"Hijau"' : '"Merah"',
      `"${p.title.replace(/"/g, '""')}"`,
      `"${p.priceRaw}"`,
      p.priceNumeric,
      defaultStock.trim() || '20',
      `"${(p.description || '').replace(/"/g, '""')}"`,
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
    link.setAttribute('download', `klikindomaret_products_${suffix}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export to JSON
  const handleExportJSON = (itemsToExport: Product[] = filteredProducts, suffix: string = 'all') => {
    if (itemsToExport.length === 0) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(itemsToExport, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `klikindomaret_products_${suffix}_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);
  };

  // Bulk delete confirmed
  const handleConfirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      await onBulkDelete(selectedIds);
      setSelectedIds([]);
      setShowBulkDeleteConfirm(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  // Bulk download images into SQL for selected products
  const handleBulkDownloadImages = async () => {
    if (selectedIds.length === 0) return;
    setBulkDownloadingImages(true);
    try {
      const res = await fetch('/api/products/bulk-download-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds })
      });
      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error('Bulk download images failed:', err);
    } finally {
      setBulkDownloadingImages(false);
    }
  };

  // Toggle single product label color ('red' <-> 'green')
  const handleToggleSingleLabel = async (product: Product) => {
    const current = product.labelColor === 'green' ? 'green' : 'red';
    const next: 'red' | 'green' = current === 'green' ? 'red' : 'green';
    setUpdatingLabelId(product.id);
    try {
      await onUpdateLabelColor(product.id, next);
      if (selectedPreviewProduct && selectedPreviewProduct.id === product.id) {
        setSelectedPreviewProduct({ ...selectedPreviewProduct, labelColor: next });
      }
    } finally {
      setUpdatingLabelId(null);
    }
  };

  // Bulk set label color for all selected products
  const handleBulkSetLabel = async (labelColor: 'red' | 'green') => {
    if (selectedIds.length === 0) return;
    setBulkUpdatingLabel(true);
    try {
      await onBulkLabelColor(selectedIds, labelColor);
    } finally {
      setBulkUpdatingLabel(false);
    }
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

  // Deduplicate any duplicate products in PostgreSQL
  const handleDeduplicate = async () => {
    setDeduplicating(true);
    setDedupFeedback(null);
    try {
      const res = await fetch('/api/products/deduplicate', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setDedupFeedback(data.message || 'Pengecekan duplikat selesai.');
        onRefresh();
        setTimeout(() => setDedupFeedback(null), 5000);
      }
    } catch (err) {
      console.error('Deduplicate failed:', err);
    } finally {
      setDeduplicating(false);
    }
  };

  // Bulk Re-Scrape: Cek & Update Harga Terbaru for selected products
  const handleStartBulkReScrape = async () => {
    if (selectedIds.length === 0) return;
    setReScraping(true);
    setReScrapeError(null);
    try {
      const res = await fetch('/api/products/bulk-rescrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: selectedIds.slice(0, 40),
          fastMode: reScrapeFastMode,
          setRedOnOutOfStock,
          setRedOnPriceChange,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReScrapeError(data.error || 'Gagal menjalankan cek harga terbaru.');
        return;
      }
      setShowReScrapeModal(false);
      setReScrapeReport(data as BulkReScrapeResponse);
      await onRefresh();
    } catch (err: any) {
      setReScrapeError(err?.message || 'Koneksi gagal saat melakukan cek harga.');
    } finally {
      setReScraping(false);
    }
  };

  return (
    <div className="space-y-4">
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
              placeholder="Cari judul atau deskripsi..."
              className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="relative w-full sm:w-48">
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

          <div className="relative w-full sm:w-52">
            <span
              className={`absolute left-3 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ${
                selectedLabelFilter === 'green'
                  ? 'bg-emerald-400'
                  : selectedLabelFilter === 'red' || selectedLabelFilter === 'out_of_stock'
                    ? 'bg-red-500'
                    : selectedLabelFilter === 'price_changed'
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-red-500 to-emerald-400'
              }`}
            />
            <select
              value={selectedLabelFilter}
              onChange={(e) => setSelectedLabelFilter(e.target.value as any)}
              className="w-full pl-8 pr-8 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer"
            >
              <option value="all">Semua Label & Status ({products.length})</option>
              <option value="red">Label Merah ({labelCounts.red})</option>
              <option value="green">Label Hijau ({labelCounts.green})</option>
              <option value="price_changed">Harga Berubah ({labelCounts.priceChanged})</option>
              <option value="out_of_stock">Stok Kosong ({labelCounts.outOfStock})</option>
            </select>
          </div>
        </div>

        {/* Actions & View switch */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={toggleSelectAllFiltered}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-750 text-slate-200 border border-slate-600 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {allFilteredSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-blue-400" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{allFilteredSelected ? 'Batal Pilih Semua' : 'Pilih Semua'}</span>
          </button>

          <button
            onClick={handleDeduplicate}
            disabled={deduplicating || products.length === 0}
            title="Pastikan tidak ada produk duplikat di database PostgreSQL"
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
              duplicateCount > 0
                ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                : 'bg-slate-900 hover:bg-slate-750 text-emerald-300 border-emerald-500/30'
            }`}
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${deduplicating ? 'animate-pulse' : ''}`} />
            <span>
              {deduplicating
                ? 'Membersihkan...'
                : duplicateCount > 0
                  ? `Hapus ${duplicateCount} Duplikat`
                  : 'Anti-Duplikat (0)'}
            </span>
          </button>

          <button
            onClick={handleBackfillAll}
            disabled={backfilling || products.length === 0}
            title="Download & Simpan Semua Gambar ke Database SQL"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <HardDriveDownload className={`w-3.5 h-3.5 ${backfilling ? 'animate-bounce' : ''}`} />
            <span>{backfilling ? 'Menyimpan...' : 'Download Semua Gambar'}</span>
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
            onClick={() => handleExportCSV(filteredProducts, 'all')}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-750 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>CSV</span>
          </button>

          <button
            onClick={() => handleExportJSON(filteredProducts, 'all')}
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

      {dedupFeedback && (
        <div className="bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{dedupFeedback}</span>
          </div>
          <button
            onClick={() => setDedupFeedback(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Bulk Action Bar (Visible whenever 1 or more products are checked) */}
      {selectedProducts.length > 0 && (
        <div className="bg-blue-950/70 border border-blue-500/50 rounded-2xl p-4 shadow-xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold shadow">
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{selectedProducts.length} Produk Dipilih</span>
            </span>
            <button
              onClick={clearSelection}
              className="text-xs text-slate-300 hover:text-white underline cursor-pointer"
            >
              Batal Pilih
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bulk Label Color Actions: Hijau / Merah */}
            <button
              onClick={() => handleBulkSetLabel('green')}
              disabled={bulkUpdatingLabel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/25 transition-colors cursor-pointer disabled:opacity-50"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white ring-2 ring-emerald-200/70" />
              <span>Label Hijau ({selectedProducts.length})</span>
            </button>

            <button
              onClick={() => handleBulkSetLabel('red')}
              disabled={bulkUpdatingLabel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold shadow-lg shadow-red-600/25 transition-colors cursor-pointer disabled:opacity-50"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white ring-2 ring-red-200/70" />
              <span>Label Merah ({selectedProducts.length})</span>
            </button>

            {/* Bulk Re-Scrape: Cek & Update Harga Terbaru */}
            <button
              onClick={() => {
                setReScrapeError(null);
                setShowReScrapeModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/25 transition-all cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Cek &amp; Update Harga ({selectedProducts.length})</span>
            </button>

            {/* Bulk Convert: nama|harga|stok|kategori|deskripsi|gambar1 */}
            <button
              onClick={() => setShowConverterModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Konversi Format Bulk ({selectedProducts.length})</span>
            </button>

            {/* Bulk Download Images to SQL */}
            <button
              onClick={handleBulkDownloadImages}
              disabled={bulkDownloadingImages}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <HardDriveDownload className={`w-3.5 h-3.5 ${bulkDownloadingImages ? 'animate-bounce' : ''}`} />
              <span>{bulkDownloadingImages ? 'Mengunduh...' : 'Download Gambar Terpilih ke SQL'}</span>
            </button>

            {/* Bulk Export CSV / JSON */}
            <button
              onClick={() => handleExportCSV(selectedProducts, 'selected')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>CSV Terpilih</span>
            </button>

            <button
              onClick={() => handleExportJSON(selectedProducts, 'selected')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-medium transition-colors cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-sky-400" />
              <span>JSON Terpilih</span>
            </button>

            {/* Bulk Delete Selected */}
            <button
              onClick={() => setShowBulkDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-lg shadow-red-600/30 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih ({selectedProducts.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Bulk Re-Scrape Admin Control Modal */}
      {showReScrapeModal && (
        <div
          onClick={() => !reScraping && setShowReScrapeModal(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <RefreshCw className={`w-5 h-5 text-amber-400 ${reScraping ? 'animate-spin' : ''}`} />
                  <span>Cek &amp; Update Harga Terbaru (Bulk Re-Scrape)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Memeriksa harga &amp; ketersediaan stok terbaru di KlikIndomaret untuk{' '}
                  <strong className="text-white">{Math.min(selectedProducts.length, 40)}</strong> produk terpilih berdasarkan <code className="text-sky-300 font-mono">source_url</code> masing-masing.
                </p>
              </div>
              {!reScraping && (
                <button
                  onClick={() => setShowReScrapeModal(false)}
                  className="text-slate-400 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {selectedProducts.length > 40 && (
              <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Maksimal 40 produk diproses per eksekusi. 40 produk pertama yang dicentang akan dicek.</span>
              </div>
            )}

            {selectedRescrapeCounts.skippedUrlCount > 0 && (
              <div className="bg-slate-800/90 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  <strong className="text-white">{selectedRescrapeCounts.validUrlCount}</strong> produk memiliki URL KlikIndomaret spesifik;{' '}
                  <strong className="text-amber-300">{selectedRescrapeCounts.skippedUrlCount}</strong> produk tanpa URL produk spesifik akan otomatis dilewati.
                </span>
              </div>
            )}

            {/* Mode Pemilihan */}
            <div className="space-y-2.5">
              <span className="text-xs font-semibold text-slate-300 block">
                Mode Pemeriksaan (Kontrol Admin)
              </span>

              <label
                onClick={() => !reScraping && setReScrapeFastMode(true)}
                className={`flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                  reScrapeFastMode
                    ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/40'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="rescrape-mode"
                  checked={reScrapeFastMode}
                  onChange={() => setReScrapeFastMode(true)}
                  disabled={reScraping}
                  className="mt-1 text-amber-500 focus:ring-amber-500"
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-xs font-bold text-white">
                      Mode Cepat — Cek Harga &amp; Stok Saja (Tanpa Download Ulang Gambar)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Direkomendasikan
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Hanya mengecek harga terbaru dan status stok kosong di KlikIndomaret. Gambar (<code className="text-slate-300">image_url</code> / <code className="text-slate-300">image_data</code>) dan deskripsi yang sudah ada di SQL <strong>tidak diunduh ulang</strong>.
                  </p>
                </div>
              </label>

              <label
                onClick={() => !reScraping && setReScrapeFastMode(false)}
                className={`flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                  !reScrapeFastMode
                    ? 'bg-blue-500/10 border-blue-500/60 ring-1 ring-blue-500/40'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="rescrape-mode"
                  checked={!reScrapeFastMode}
                  onChange={() => setReScrapeFastMode(false)}
                  disabled={reScraping}
                  className="mt-1 text-blue-500 focus:ring-blue-500"
                />
                <div className="space-y-1">
                  <span className="text-xs font-bold text-white block">
                    Mode Lengkap — Perbarui Harga, Deskripsi &amp; Gambar
                  </span>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Memperbarui harga, status stok, deskripsi produk, serta URL/biner gambar jika ada perubahan di halaman produk KlikIndomaret.
                  </p>
                </div>
              </label>
            </div>

            {/* Otomatisasi Label Merah / Hijau */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <span className="text-xs font-semibold text-slate-300 block">
                Aturan Otomatis Label Warna
              </span>
              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={setRedOnOutOfStock}
                  onChange={(e) => setSetRedOnOutOfStock(e.target.checked)}
                  disabled={reScraping}
                  className="rounded border-slate-600 bg-slate-900 text-red-500 focus:ring-red-500"
                />
                <span>
                  Otomatis ubah ke <strong className="text-red-400">Label Merah</strong> jika produk terdeteksi <strong className="text-red-300">Stok Kosong / 404</strong>
                </span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={setRedOnPriceChange}
                  onChange={(e) => setSetRedOnPriceChange(e.target.checked)}
                  disabled={reScraping}
                  className="rounded border-slate-600 bg-slate-900 text-red-500 focus:ring-red-500"
                />
                <span>
                  Otomatis ubah ke <strong className="text-red-400">Label Merah</strong> jika harga naik/turun (perlu ditinjau ulang)
                </span>
              </label>
            </div>

            {reScrapeError && (
              <div className="bg-red-950/60 border border-red-500/40 text-red-200 rounded-xl px-3.5 py-2.5 text-xs">
                {reScrapeError}
              </div>
            )}

            {reScraping && (
              <div className="bg-blue-950/50 border border-blue-500/40 text-blue-200 rounded-xl px-4 py-3 text-xs flex items-center gap-3">
                <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
                <div>
                  <div className="font-semibold text-white">Sedang mengecek harga terbaru secara berurutan...</div>
                  <div className="text-[11px] text-blue-300/80 mt-0.5">
                    Mohon tunggu, sistem sedang membaca setiap halaman produk KlikIndomaret ({reScrapeFastMode ? 'Mode Cepat — tanpa unduh gambar' : 'Mode Lengkap'}).
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                onClick={() => setShowReScrapeModal(false)}
                disabled={reScraping}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={handleStartBulkReScrape}
                disabled={reScraping || selectedRescrapeCounts.validUrlCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/25 transition-all cursor-pointer disabled:opacity-50"
              >
                {reScraping ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memeriksa {selectedRescrapeCounts.validUrlCount} Produk...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Mulai Cek Harga ({selectedRescrapeCounts.validUrlCount} Produk)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Re-Scrape Comparison Report Modal */}
      {reScrapeReport && (
        <div
          onClick={() => setReScrapeReport(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <RefreshCw className="w-5 h-5 text-amber-400" />
                  <span>Laporan Hasil Cek &amp; Update Harga Terbaru</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {reScrapeReport.message}
                </p>
              </div>
              <button
                onClick={() => setReScrapeReport(null)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-3">
                <span className="text-[10px] text-emerald-300/80 uppercase font-semibold block">Harga Turun</span>
                <strong className="text-lg font-extrabold text-emerald-400 flex items-center gap-1 mt-0.5">
                  <TrendingDown className="w-4 h-4" />
                  {reScrapeReport.summary.priceDown}
                </strong>
              </div>
              <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-3">
                <span className="text-[10px] text-rose-300/80 uppercase font-semibold block">Harga Naik</span>
                <strong className="text-lg font-extrabold text-rose-400 flex items-center gap-1 mt-0.5">
                  <TrendingUp className="w-4 h-4" />
                  {reScrapeReport.summary.priceUp}
                </strong>
              </div>
              <div className="bg-slate-950/80 border border-slate-700 rounded-xl p-3">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Harga Tetap</span>
                <strong className="text-lg font-extrabold text-slate-200 flex items-center gap-1 mt-0.5">
                  <Minus className="w-4 h-4 text-slate-400" />
                  {reScrapeReport.summary.priceSame}
                </strong>
              </div>
              <div className="bg-red-950/50 border border-red-500/40 rounded-xl p-3">
                <span className="text-[10px] text-red-300/80 uppercase font-semibold block">Stok Kosong</span>
                <strong className="text-lg font-extrabold text-red-400 flex items-center gap-1 mt-0.5">
                  <AlertTriangle className="w-4 h-4" />
                  {reScrapeReport.summary.outOfStock}
                </strong>
              </div>
              <div className="bg-slate-950/80 border border-slate-700 rounded-xl p-3">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Dilewati / Gagal</span>
                <strong className="text-lg font-extrabold text-amber-300 mt-0.5 block">
                  {reScrapeReport.summary.skipped + reScrapeReport.summary.failed}
                </strong>
              </div>
            </div>

            {/* Detailed Before vs After Table */}
            <div className="overflow-y-auto border border-slate-800 rounded-xl bg-slate-950/60 flex-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 border-b border-slate-800 text-[10px] uppercase text-slate-400 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Produk</th>
                    <th className="py-2.5 px-3 w-28">Harga Lama</th>
                    <th className="py-2.5 px-3 w-28">Harga Baru</th>
                    <th className="py-2.5 px-3 w-44">Status / Selisih</th>
                    <th className="py-2.5 px-3 w-20 text-center">Label</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {reScrapeReport.results.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-900/60">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-white line-clamp-1">
                          #{r.id} • {r.title}
                        </div>
                        <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">{r.message}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {r.oldPriceRaw}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">
                        {r.newPriceRaw}
                      </td>
                      <td className="py-2.5 px-3">
                        {r.changeType === 'down' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                            <TrendingDown className="w-3 h-3" />
                            Turun -Rp {Math.abs(r.priceDiff).toLocaleString('id-ID')}
                          </span>
                        )}
                        {r.changeType === 'up' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                            <TrendingUp className="w-3 h-3" />
                            Naik +Rp {r.priceDiff.toLocaleString('id-ID')}
                          </span>
                        )}
                        {r.changeType === 'same' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[10px]">
                            Tetap
                          </span>
                        )}
                        {r.changeType === 'out_of_stock' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            Stok Kosong
                          </span>
                        )}
                        {(r.changeType === 'skipped' || r.changeType === 'error') && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                            {r.changeType === 'skipped' ? 'Dilewati' : 'Gagal Cek'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.labelColor === 'green'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-red-500/20 text-red-300 border border-red-500/40'
                          }`}
                        >
                          {r.labelColor === 'green' ? 'Hijau' : 'Merah'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-400">
                {reScrapeReport.fastMode
                  ? 'Mode Cepat aktif: hanya harga & stok diperbarui; gambar SQL tetap utuh.'
                  : 'Mode Lengkap aktif: harga, stok, deskripsi, dan gambar diperbarui.'}
              </span>
              <div className="flex items-center gap-2">
                {reScrapeReport.summary.outOfStock > 0 && (
                  <button
                    onClick={() => {
                      setSelectedLabelFilter('out_of_stock');
                      setReScrapeReport(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/40 text-xs font-semibold cursor-pointer"
                  >
                    Filter Stok Kosong
                  </button>
                )}
                {(reScrapeReport.summary.priceUp > 0 || reScrapeReport.summary.priceDown > 0) && (
                  <button
                    onClick={() => {
                      setSelectedLabelFilter('price_changed');
                      setReScrapeReport(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-semibold cursor-pointer"
                  >
                    Filter Harga Berubah
                  </button>
                )}
                <button
                  onClick={() => setReScrapeReport(null)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Format Converter Modal: nama|harga|stok|kategori|deskripsi|gambar1 */}
      {showConverterModal && (
        <div
          onClick={() => setShowConverterModal(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileCode2 className="w-5 h-5 text-blue-400" />
                  <span>Konversi Data Bulk ({selectedProducts.length} Produk Terpilih)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Format per baris: <code className="text-sky-300 font-mono">nama|harga|stok|kategori|deskripsi|gambar1</code>
                </p>
              </div>
              <button
                onClick={() => setShowConverterModal(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Format Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Stok Default
                </label>
                <input
                  type="number"
                  min={0}
                  value={defaultStock}
                  onChange={(e) => setDefaultStock(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Format Harga
                </label>
                <select
                  value={priceMode}
                  onChange={(e) => setPriceMode(e.target.value as 'numeric' | 'raw')}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="numeric">Angka Numerik (mis. 8300)</option>
                  <option value="raw">Format Teks (mis. Rp 8.300)</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeFormatHeader}
                    onChange={(e) => setIncludeFormatHeader(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Sertakan baris header</span>
                </label>
              </div>
            </div>

            {/* Converted Output Textarea */}
            <div>
              <textarea
                readOnly
                rows={10}
                value={convertedPipeText}
                className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-emerald-300 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 whitespace-pre"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-slate-400">
                Karakter <code className="text-slate-300">|</code> dan baris baru di dalam teks otomatis dirapikan agar struktur kolom tetap presisi.
              </span>

              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleDownloadConvertedTxt}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  <span>Download .TXT</span>
                </button>
                <button
                  onClick={handleCopyConverted}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition-colors cursor-pointer"
                >
                  {copiedConverted ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedConverted ? 'Berhasil Disalin!' : 'Salin Semua Baris'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {showBulkDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Hapus {selectedProducts.length} Produk Terpilih?</h3>
            <p className="text-sm text-slate-300">
              Anda akan menghapus <strong className="text-white">{selectedProducts.length}</strong> produk yang dicentang dari database PostgreSQL secara bersamaan. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowBulkDeleteConfirm(false)}
                disabled={bulkDeleting}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-medium transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmBulkDelete}
                disabled={bulkDeleting}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-lg shadow-red-600/30 disabled:opacity-50"
              >
                {bulkDeleting ? 'Menghapus...' : `Ya, Hapus ${selectedProducts.length} Produk`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Confirmation Modal */}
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
                  setSelectedIds([]);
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

            <div className="pr-8 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                  ID #{selectedPreviewProduct.id} • {selectedPreviewProduct.category}
                </span>
                <button
                  onClick={() => handleToggleSingleLabel(selectedPreviewProduct)}
                  disabled={updatingLabelId === selectedPreviewProduct.id}
                  title="Klik untuk ubah label antara Merah dan Hijau"
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    selectedPreviewProduct.labelColor === 'green'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                      : 'bg-red-500/20 text-red-300 border-red-500/40 hover:bg-red-500/30'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      selectedPreviewProduct.labelColor === 'green' ? 'bg-emerald-400' : 'bg-red-500'
                    }`}
                  />
                  <span>{selectedPreviewProduct.labelColor === 'green' ? 'Label Hijau' : 'Label Merah'}</span>
                </button>
              </div>
              <h4 className="text-sm font-bold text-white line-clamp-2">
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

            {/* Product Description in Preview Modal */}
            {selectedPreviewProduct.description && (
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Deskripsi Produk
                </span>
                <p className="text-xs text-slate-200 leading-relaxed max-h-28 overflow-y-auto">
                  {selectedPreviewProduct.description}
                </p>
              </div>
            )}

            {/* Image Storage & Price/Stock Metadata */}
            <div className="space-y-2 text-xs bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Harga &amp; Ketersediaan:</span>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {selectedPreviewProduct.previousPriceNumeric &&
                    selectedPreviewProduct.previousPriceNumeric > 0 &&
                    selectedPreviewProduct.previousPriceNumeric !== selectedPreviewProduct.priceNumeric && (
                      <span className="text-[11px] text-slate-500 line-through font-mono">
                        Rp {selectedPreviewProduct.previousPriceNumeric.toLocaleString('id-ID')}
                      </span>
                    )}
                  <span className="font-mono font-bold text-amber-300">
                    {selectedPreviewProduct.priceRaw}
                  </span>
                  {selectedPreviewProduct.status === 'out_of_stock' ? (
                    <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">
                      Stok Kosong
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">
                      Tersedia
                    </span>
                  )}
                </div>
              </div>

              {selectedPreviewProduct.lastScrapedAt && (
                <div className="flex items-center justify-between text-slate-400 text-[11px]">
                  <span>Terakhir Dicek:</span>
                  <span className="font-mono text-slate-300">
                    {new Date(selectedPreviewProduct.lastScrapedAt).toLocaleString('id-ID')}
                  </span>
                </div>
              )}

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

              {selectedPreviewProduct.imageUrl && (
                <div className="flex items-center justify-between gap-3 text-slate-400 text-[11px]">
                  <span className="shrink-0">URL Gambar:</span>
                  <a
                    href={selectedPreviewProduct.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-sky-300 hover:text-sky-200 truncate"
                    title={selectedPreviewProduct.imageUrl}
                  >
                    {selectedPreviewProduct.imageUrl}
                  </a>
                </div>
              )}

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
                  <th className="py-3.5 px-4 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      title="Pilih semua produk yang tampil"
                      className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-3 w-12 text-center">ID</th>
                  <th className="py-3.5 px-3 w-28">Label</th>
                  <th className="py-3.5 px-4 w-20">GAMBAR</th>
                  <th className="py-3.5 px-4">Judul &amp; Deskripsi Produk</th>
                  <th className="py-3.5 px-4 w-32">Harga</th>
                  <th className="py-3.5 px-4 w-32">Kategori</th>
                  <th className="py-3.5 px-4 w-20">Satuan</th>
                  <th className="py-3.5 px-4 w-32">Status Gambar</th>
                  <th className="py-3.5 px-4 w-28 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50 text-slate-200">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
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
                    const displayImage = p.imageData || p.imageUrl || `/api/products/${p.id}/image`;
                    const hasDatabaseImage = !!p.imageData;
                    const isChecked = selectedIdSet.has(p.id);
                    const isGreenLabel = p.labelColor === 'green';

                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors group border-l-4 ${
                          isGreenLabel ? 'border-l-emerald-500' : 'border-l-red-500'
                        } ${
                          isChecked ? 'bg-blue-950/35 hover:bg-blue-950/50' : 'hover:bg-slate-750/50'
                        }`}
                      >
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectOne(p.id)}
                            aria-label={`Pilih ${p.title}`}
                            className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">
                          #{p.id}
                        </td>
                        <td className="py-3 px-3">
                          <button
                            onClick={() => handleToggleSingleLabel(p)}
                            disabled={updatingLabelId === p.id}
                            title={isGreenLabel ? 'Klik untuk ubah ke Label Merah' : 'Klik untuk ubah ke Label Hijau'}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                              isGreenLabel
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                                : 'bg-red-500/15 text-red-300 border-red-500/40 hover:bg-red-500/25'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isGreenLabel ? 'bg-emerald-400' : 'bg-red-500'
                              }`}
                            />
                            <span>{isGreenLabel ? 'Hijau' : 'Merah'}</span>
                          </button>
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
                                const img = e.target as HTMLImageElement;
                                if (!img.dataset.fallbackAttempted) {
                                  img.dataset.fallbackAttempted = 'true';
                                  if (p.imageData) {
                                    img.src = `/api/products/${p.id}/image`;
                                  } else {
                                    handleDownloadImage(p);
                                  }
                                }
                              }}
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                              <Eye className="w-3.5 h-3.5 text-white" />
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="font-semibold text-white group-hover:text-blue-300 transition-colors line-clamp-2">
                              {p.title}
                            </div>
                            {p.status === 'out_of_stock' && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                Stok Kosong
                              </span>
                            )}
                          </div>
                          {p.description && (
                            <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-snug max-w-md">
                              {p.description}
                            </p>
                          )}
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
                          {p.previousPriceNumeric && p.previousPriceNumeric > 0 && p.previousPriceNumeric !== p.priceNumeric ? (
                            <div className="mt-0.5 space-y-0.5">
                              <div className="text-[10px] text-slate-500 line-through font-mono">
                                Rp {p.previousPriceNumeric.toLocaleString('id-ID')}
                              </div>
                              {p.priceNumeric < p.previousPriceNumeric ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                                  <TrendingDown className="w-2.5 h-2.5" />
                                  Turun -Rp {(p.previousPriceNumeric - p.priceNumeric).toLocaleString('id-ID')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                                  <TrendingUp className="w-2.5 h-2.5" />
                                  Naik +Rp {(p.priceNumeric - p.previousPriceNumeric).toLocaleString('id-ID')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-mono">
                              {p.priceNumeric.toLocaleString('id-ID')} IDR
                            </span>
                          )}
                          {p.lastScrapedAt && (
                            <div className="text-[9px] text-slate-500 flex items-center gap-1 mt-0.5" title={`Terakhir dicek: ${new Date(p.lastScrapedAt).toLocaleString('id-ID')}`}>
                              <Clock className="w-2.5 h-2.5" />
                              <span>{new Date(p.lastScrapedAt).toLocaleDateString('id-ID')}</span>
                            </div>
                          )}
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
            const displayImage = p.imageData || p.imageUrl || `/api/products/${p.id}/image`;
            const hasDatabaseImage = !!p.imageData;
            const isChecked = selectedIdSet.has(p.id);
            const isGreenLabel = p.labelColor === 'green';

            return (
              <div
                key={p.id}
                className={`bg-slate-800/90 border rounded-xl overflow-hidden shadow-lg transition-all flex flex-col group ${
                  isChecked
                    ? 'border-blue-500 ring-2 ring-blue-500/40'
                    : isGreenLabel
                      ? 'border-emerald-500/50 hover:border-emerald-400'
                      : 'border-red-500/40 hover:border-red-400'
                }`}
              >
                <div className="relative aspect-square bg-white p-4 flex items-center justify-center cursor-pointer" onClick={() => setSelectedPreviewProduct(p)}>
                  <img
                    src={displayImage}
                    alt={p.title}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                    onError={(e) => {
                      const img = e.target as HTMLImageElement;
                      if (!img.dataset.fallbackAttempted) {
                        img.dataset.fallbackAttempted = 'true';
                        if (p.imageData) {
                          img.src = `/api/products/${p.id}/image`;
                        } else {
                          handleDownloadImage(p);
                        }
                      }
                    }}
                  />

                  {/* Card Bulk Checkbox & Label Badge */}
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectOne(p.id);
                    }}
                    className="absolute top-2 left-2 z-10 p-1 rounded-lg bg-slate-900/85 backdrop-blur cursor-pointer flex items-center gap-1.5"
                    title="Centang produk untuk aksi bulk"
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}}
                      className="w-4 h-4 rounded border-slate-500 bg-slate-800 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="text-[10px] font-bold text-white pr-0.5">#{p.id}</span>
                  </div>

                  {/* Clickable Red/Green Label Badge on Grid Card */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleSingleLabel(p);
                    }}
                    disabled={updatingLabelId === p.id}
                    title={isGreenLabel ? 'Klik untuk ubah ke Label Merah' : 'Klik untuk ubah ke Label Hijau'}
                    className={`absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shadow cursor-pointer border transition-colors ${
                      isGreenLabel
                        ? 'bg-emerald-600 text-white border-emerald-400 hover:bg-emerald-500'
                        : 'bg-red-600 text-white border-red-400 hover:bg-red-500'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    <span>{isGreenLabel ? 'Hijau' : 'Merah'}</span>
                  </button>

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
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[10px] font-semibold text-slate-400">
                        {p.category} • {p.unit}
                      </span>
                      {p.status === 'out_of_stock' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[9px] font-bold">
                          Stok Kosong
                        </span>
                      )}
                    </div>
                    <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-blue-300 transition-colors" title={p.title}>
                      {p.title}
                    </h4>
                    {p.description && (
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-snug">
                        {p.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-700/60 flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Harga</span>
                      <strong className="text-sm font-extrabold text-amber-300">
                        {p.priceRaw}
                      </strong>
                      {p.previousPriceNumeric && p.previousPriceNumeric > 0 && p.previousPriceNumeric !== p.priceNumeric && (
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="text-[10px] text-slate-500 line-through font-mono">
                            Rp {p.previousPriceNumeric.toLocaleString('id-ID')}
                          </span>
                          {p.priceNumeric < p.previousPriceNumeric ? (
                            <span className="text-[10px] font-bold text-emerald-400">
                              (-Rp {(p.previousPriceNumeric - p.priceNumeric).toLocaleString('id-ID')})
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-rose-400">
                              (+Rp {(p.priceNumeric - p.previousPriceNumeric).toLocaleString('id-ID')})
                            </span>
                          )}
                        </div>
                      )}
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
