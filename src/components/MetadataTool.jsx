import React, { useState, useEffect, useRef } from 'react';
import exifr from 'exifr';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  FileSearch,
  Sparkles,
  Upload,
  FileCheck,
  AlertTriangle,
  CheckCircle,
  Download,
  Send,
  Trash2,
  Shield,
  RefreshCw,
  XCircle,
} from 'lucide-react';

const formatBytes = (bytes, decimals = 2) => {
  if (!bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

const isPdfFile = (file) =>
  file &&
  (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));

const isImageFile = (file) =>
  file &&
  (file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|tiff?|gif|bmp|avif|heic|heif)$/i.test(file.name));

const formatMetadataValue = (value) => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.join(', ');
  if (value instanceof Uint8Array) return `[Binary ${value.length} bytes]`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const extractMetadataFromFile = async (file) => {
  if (isPdfFile(file)) {
    const buffer = await file.arrayBuffer();
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const entries = {};

    const fields = {
      PageCount: pdfDoc.getPageCount(),
      Encrypted: pdfDoc.isEncrypted ? 'Yes (Password-protected)' : undefined,
      Title: pdfDoc.getTitle(),
      Author: pdfDoc.getAuthor(),
      Subject: pdfDoc.getSubject(),
      Keywords: pdfDoc.getKeywords(),
      Creator: pdfDoc.getCreator(),
      Producer: pdfDoc.getProducer(),
      CreationDate: pdfDoc.getCreationDate(),
      ModificationDate: pdfDoc.getModificationDate(),
      HasXmpMetadata: pdfDoc.catalog.has(PDFName.of('Metadata')),
    };

    Object.entries(fields).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== false) {
        entries[key] = formatMetadataValue(val);
      }
    });

    return { kind: 'pdf', entries, hasGps: false, isEncrypted: pdfDoc.isEncrypted };
  }

  if (isImageFile(file)) {
    const parsed = await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      iptc: true,
      xmp: true,
      jfif: true,
      icc: false,
    });

    const entries = {};
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([key, val]) => {
        const formatted = formatMetadataValue(val);
        if (formatted) {
          entries[key] = formatted;
        }
      });
    }

    const hasGps = Boolean(
      parsed && (parsed.latitude !== undefined || parsed.longitude !== undefined || parsed.GPSLatitude)
    );

    return { kind: 'image', entries, hasGps, isEncrypted: false };
  }

  throw new Error('Unsupported file format. Please select an image (JPEG, PNG, WebP, TIFF) or PDF.');
};

const stripPdfMetadata = async (file) => {
  const buffer = await file.arrayBuffer();
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });

  if (pdfDoc.isEncrypted) {
    throw new Error('This PDF is password-protected/encrypted. Please unlock the PDF before stripping metadata.');
  }

  pdfDoc.setTitle('');
  pdfDoc.setAuthor('');
  pdfDoc.setSubject('');
  pdfDoc.setKeywords([]);
  pdfDoc.setCreator('');
  pdfDoc.setProducer('');
  pdfDoc.setCreationDate(new Date(0));
  pdfDoc.setModificationDate(new Date(0));

  if (pdfDoc.catalog.has(PDFName.of('Metadata'))) {
    pdfDoc.catalog.delete(PDFName.of('Metadata'));
  }

  const cleanedBytes = await pdfDoc.save();
  const cleanedName = file.name.startsWith('cleaned_') ? file.name : `cleaned_${file.name}`;
  return new File([cleanedBytes], cleanedName, { type: 'application/pdf' });
};

const stripImageMetadata = async (file) => {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('Browser could not decode this image format for client-side re-encoding.'));
      image.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error('Image dimensions could not be determined for metadata stripping.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0);

    const lowerName = file.name.toLowerCase();
    let outputMime = 'image/png';
    let ext = 'png';
    if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(lowerName)) {
      outputMime = 'image/jpeg';
      ext = 'jpg';
    } else if (file.type === 'image/webp' || /\.webp$/i.test(lowerName)) {
      outputMime = 'image/webp';
      ext = 'webp';
    }

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Failed to export sanitized image from canvas.'));
        },
        outputMime,
        0.95
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const cleanedName = baseName.startsWith('cleaned_') ? `${baseName}.${ext}` : `cleaned_${baseName}.${ext}`;
    return new File([blob], cleanedName, { type: outputMime });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

function MetadataTool({ initialMode = 'viewer', onSendToShare }) {
  const [mode, setMode] = useState(initialMode); // 'viewer' | 'remover'
  const [selectedFile, setSelectedFile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState(null);

  const [metadataResult, setMetadataResult] = useState(null); // { kind, entries, hasGps, isEncrypted }
  const [cleanedFile, setCleanedFile] = useState(null);
  const [filterText, setFilterText] = useState('');

  const fileInputRef = useRef(null);
  const requestIdRef = useRef(0);
  const activeUrlsRef = useRef(new Set());
  const revokeTimersRef = useRef(new Set());

  const revokeAllTrackedUrls = () => {
    revokeTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    revokeTimersRef.current.clear();
    activeUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    activeUrlsRef.current.clear();
  };

  useEffect(() => () => revokeAllTrackedUrls(), []);

  const processFile = async (file, targetMode) => {
    const reqId = ++requestIdRef.current;
    setIsProcessing(true);
    setError(null);
    setMetadataResult(null);
    setCleanedFile(null);

    try {
      const inspected = await extractMetadataFromFile(file);
      if (reqId !== requestIdRef.current) return;
      setMetadataResult(inspected);

      if (targetMode === 'remover') {
        const sanitized = isPdfFile(file)
          ? await stripPdfMetadata(file)
          : await stripImageMetadata(file);
        if (reqId !== requestIdRef.current) return;
        setCleanedFile(sanitized);
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err?.message || 'Failed to process file metadata.');
    } finally {
      if (reqId === requestIdRef.current) {
        setIsProcessing(false);
      }
    }
  };

  useEffect(() => {
    setMode(initialMode);
    if (selectedFile) {
      processFile(selectedFile, initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSelectedFile(file);
    setFilterText('');
    processFile(file, mode);
  };

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    if (selectedFile) {
      processFile(selectedFile, nextMode);
    }
  };

  const handleRemoveNow = () => {
    if (!selectedFile) return;
    setMode('remover');
    processFile(selectedFile, 'remover');
  };

  const handleDownloadCleaned = () => {
    if (!cleanedFile) return;
    const url = URL.createObjectURL(cleanedFile);
    activeUrlsRef.current.add(url);

    const link = document.createElement('a');
    link.href = url;
    link.download = cleanedFile.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const timerId = setTimeout(() => {
      URL.revokeObjectURL(url);
      activeUrlsRef.current.delete(url);
      revokeTimersRef.current.delete(timerId);
    }, 1000);
    revokeTimersRef.current.add(timerId);
  };

  const handleClear = () => {
    requestIdRef.current += 1;
    revokeAllTrackedUrls();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setSelectedFile(null);
    setMetadataResult(null);
    setCleanedFile(null);
    setError(null);
    setIsProcessing(false);
    setFilterText('');
  };

  const entriesList = metadataResult
    ? Object.entries(metadataResult.entries).filter(([key, val]) => {
        if (!filterText.trim()) return true;
        const q = filterText.toLowerCase();
        return key.toLowerCase().includes(q) || String(val).toLowerCase().includes(q);
      })
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center space-x-2 bg-blue-500/10 border border-blue-500/20 text-blue-400 px-3 py-1 rounded-full text-xs font-semibold">
              <Shield className="h-3.5 w-3.5" />
              <span>100% Client-Side Processing</span>
            </div>
            <h2 className="text-2xl font-outfit font-extrabold text-white pt-1">
              {mode === 'viewer' ? 'Metadata Viewer' : 'Metadata Remover'}
            </h2>
            <p className="text-xs text-gray-400">
              Inspect EXIF/GPS/PDF metadata or strip hidden tags locally in your browser before sharing.
            </p>
          </div>

          <div className="flex space-x-2 bg-gray-900/60 p-1 rounded-xl border border-gray-800 self-start">
            <button
              type="button"
              onClick={() => handleModeSwitch('viewer')}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'viewer' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <FileSearch className="h-3.5 w-3.5" />
              <span>Viewer</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('remover')}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'remover' ? 'bg-emerald-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Remover</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload & Actions */}
        <div className="lg:col-span-5 bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Select Image or PDF</h3>
            {selectedFile && (
              <button
                type="button"
                onClick={handleClear}
                className="text-xs text-gray-400 hover:text-red-400 flex items-center space-x-1 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="relative h-40 border-2 border-dashed border-gray-800 hover:border-blue-500/50 bg-gray-900/20 rounded-2xl flex flex-col items-center justify-center p-4 transition-colors">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,application/pdf"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            {selectedFile ? (
              <div className="text-center space-y-1.5">
                <FileCheck className="h-8 w-8 text-emerald-400 mx-auto" />
                <p className="text-xs text-white font-semibold truncate max-w-[220px]">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-gray-500">
                  {formatBytes(selectedFile.size)} • {selectedFile.type || 'Unknown type'}
                </p>
              </div>
            ) : (
              <div className="text-center space-y-1.5">
                <Upload className="h-8 w-8 text-gray-500 mx-auto" />
                <span className="text-xs text-gray-300 font-medium block">
                  Click or drop an image or PDF
                </span>
                <span className="text-[11px] text-gray-500 block">
                  JPEG, PNG, WebP, TIFF, or PDF (never uploaded during scan)
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl flex items-start space-x-2">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isProcessing && (
            <div className="flex items-center justify-center space-x-2 text-xs text-blue-400 py-2">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>Analyzing file locally...</span>
            </div>
          )}

          {/* Action Buttons */}
          {selectedFile && !isProcessing && mode === 'viewer' && !metadataResult?.isEncrypted && (
            <button
              type="button"
              onClick={handleRemoveNow}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
            >
              <Sparkles className="h-4 w-4" />
              <span>Strip All Metadata</span>
            </button>
          )}

          {cleanedFile && !isProcessing && (
            <div className="bg-[#0b0f19] border border-emerald-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold">
                <CheckCircle className="h-4 w-4 shrink-0" />
                <span>Metadata Removed Successfully</span>
              </div>
              <div className="text-[11px] text-gray-400 space-y-1">
                <p className="truncate">
                  Output: <span className="text-white font-medium">{cleanedFile.name}</span>
                </p>
                <p>
                  Original: {formatBytes(selectedFile?.size)} → Cleaned: {formatBytes(cleanedFile.size)}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadCleaned}
                  className="bg-gray-800 hover:bg-gray-700 text-white font-semibold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center space-x-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                {onSendToShare && (
                  <button
                    type="button"
                    onClick={() => onSendToShare(cleanedFile)}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center space-x-1.5"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Share via PIN</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Inspection Table */}
        <div className="lg:col-span-7 bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl min-h-[340px]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-semibold text-white">Detected Metadata Tags</h3>
              {metadataResult && (
                <span className="text-[11px] bg-gray-900 border border-gray-800 text-gray-300 px-2 py-0.5 rounded-full">
                  {Object.keys(metadataResult.entries).length} tags
                </span>
              )}
            </div>

            {metadataResult && Object.keys(metadataResult.entries).length > 0 && (
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter tags..."
                className="bg-[#0b0f19] border border-gray-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:border-blue-500 outline-none"
              />
            )}
          </div>

          {metadataResult?.hasGps && (
            <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs p-3 rounded-xl flex items-start space-x-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                GPS coordinates detected in this file. Stripping metadata is recommended before sharing publicly.
              </span>
            </div>
          )}

          {metadataResult?.isEncrypted && (
            <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs p-3 rounded-xl flex items-start space-x-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                This PDF is password-protected/encrypted. Basic header fields are shown, and metadata removal requires unlocking the PDF first.
              </span>
            </div>
          )}

          {!metadataResult && !isProcessing && (
            <div className="h-56 flex flex-col items-center justify-center text-center text-gray-500 text-xs space-y-2 border border-dashed border-gray-800/80 rounded-2xl p-6">
              <FileSearch className="h-8 w-8 text-gray-600" />
              <p>Select an image or PDF on the left to inspect its embedded metadata.</p>
            </div>
          )}

          {metadataResult && entriesList.length === 0 && (
            <div className="h-56 flex flex-col items-center justify-center text-center text-emerald-400 text-xs space-y-2 border border-gray-800/80 bg-[#0b0f19]/50 rounded-2xl p-6">
              <CheckCircle className="h-8 w-8" />
              <p>
                {Object.keys(metadataResult.entries).length === 0
                  ? 'No embedded EXIF, XMP, IPTC, or PDF Info metadata found.'
                  : 'No metadata tags match your filter.'}
              </p>
            </div>
          )}

          {entriesList.length > 0 && (
            <div className="max-h-[380px] overflow-y-auto border border-gray-800 rounded-2xl divide-y divide-gray-800/80 bg-[#0b0f19]">
              {entriesList.map(([key, val]) => (
                <div key={key} className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-blue-400 break-all">{key}</span>
                  <span className="sm:col-span-2 text-gray-300 break-all font-mono text-[11px]">
                    {val}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default MetadataTool;
