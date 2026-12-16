import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileSearch,
  ShieldAlert,
  ShieldCheck,
  Eraser,
  Download,
  RefreshCw,
  AlertTriangle,
  Share2,
  FileCode2,
  Camera,
  Image as ImageIcon,
  Info,
  CheckCircle2,
  Search,
  X,
  FileJson,
  Cpu,
  Layers,
} from 'lucide-react';
import { formatBytes } from '../utils/metadataNormalizer.js';
import {
  MAX_METADATA_FILE_SIZE_BYTES,
  getMetadataCapability,
  inspectFileMetadata,
  removeFileMetadata,
  runBatchMetadataCheck,
} from '../utils/exiftoolService.js';

export function buildCleanedDownloadName(fileName) {
  const safeName = String(fileName || 'file').trim() || 'file';
  return /^cleaned_/i.test(safeName) ? safeName : `cleaned_${safeName}`;
}

function buildStripSummaryFromBatchItem(item) {
  if (!item?.cleanedFile) return null;
  return {
    beforeTagCount: item.tagCount,
    afterTagCount: item.postStripTagCount,
    beforePrivacyWarningCount: item.privacyWarningCount,
    afterPrivacyWarningCount: item.postStripPrivacyCount,
    beforeSha256: item.report?.sha256 || null,
    afterSha256: item.afterReport?.sha256 || null,
    removedTags: item.removedTags || [],
    remainingTags: item.remainingTags || [],
    warnings: item.warnings || [],
    afterReport: item.afterReport || null,
    method: item.stripMethod,
    orientationPreserved: item.orientationPreserved,
    fileName: buildCleanedDownloadName(item.fileName),
  };
}

export function buildCleanedFileForShare(cleanedFile, originalName) {
  if (!cleanedFile) return null;
  const downloadName = buildCleanedDownloadName(originalName || cleanedFile.name);
  if (typeof File !== 'undefined' && cleanedFile instanceof Blob) {
    if (cleanedFile instanceof File && cleanedFile.name === downloadName) {
      return cleanedFile;
    }
    return new File([cleanedFile], downloadName, {
      type: cleanedFile.type || 'application/octet-stream',
      lastModified: cleanedFile.lastModified || Date.now(),
    });
  }
  return cleanedFile;
}

export function triggerBlobDownload(blob, filename, options = {}) {
  const { urlApi = URL, doc = document, onScheduleRevoke } = options;
  const blobUrl = urlApi.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  doc.body.appendChild(link);
  link.click();
  doc.body.removeChild(link);

  if (typeof onScheduleRevoke === 'function') {
    onScheduleRevoke(blobUrl);
  } else {
    setTimeout(() => urlApi.revokeObjectURL(blobUrl), 1000);
  }

  return { filename, blobUrl };
}

function matchesSearchFilter(row, query) {
  if (!query) return true;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    String(row.label || '').toLowerCase().includes(needle) ||
    String(row.key || '').toLowerCase().includes(needle) ||
    String(row.value || '').toLowerCase().includes(needle)
  );
}

export function MetadataSectionCard({
  icon,
  title,
  subtitle,
  rows,
  emptyText,
  accentClass = 'text-sky-400',
  filterText = '',
}) {
  const filteredRows = (rows || []).filter((row) => matchesSearchFilter(row, filterText));
  const isFilteredEmpty = Boolean(filterText?.trim()) && (rows || []).length > 0 && filteredRows.length === 0;

  return (
    <div className="bg-[#111827] border border-gray-800 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-800 bg-[#0d131f] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={accentClass}>{icon}</span>
          <div className="min-w-0">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-200 truncate">
              {title}
            </h4>
            {subtitle && (
              <p className="text-[11px] text-gray-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <span className="text-[11px] font-mono text-gray-500 shrink-0">
          {filterText?.trim()
            ? `${filteredRows.length}/${rows?.length || 0} shown`
            : `${filteredRows.length} ${filteredRows.length === 1 ? 'field' : 'fields'}`}
        </span>
      </div>

      {filteredRows.length > 0 ? (
        <div className="divide-y divide-gray-800/80 max-h-80 overflow-y-auto">
          {filteredRows.map((row) => (
            <div
              key={row.key}
              className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-4 text-xs"
            >
              <div className="flex items-center gap-2 shrink-0 min-w-[160px]">
                <span className="text-gray-300 font-medium">{String(row.label)}</span>
                {row.sensitive && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                      row.sensitive.severity === 'high'
                        ? 'bg-red-500/15 text-red-300 border-red-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {row.sensitive.category}
                  </span>
                )}
              </div>
              <span className="text-gray-200 font-mono text-[11px] break-all whitespace-pre-wrap sm:text-right select-all">
                {String(row.value)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-4 py-4 text-xs text-gray-500 italic">
          {isFilteredEmpty
            ? `No fields matching "${filterText.trim()}" in this section.`
            : emptyText || 'No metadata fields present in this section.'}
        </div>
      )}
    </div>
  );
}

export function MetadataActionControls({
  selectedFile,
  isProcessing,
  isStripping,
  error,
  metadataResult,
  cleanedFile,
  cleanedDownloadUrl = '',
  stripSummary = null,
  warnings = null,
  downloadedNotice,
  mode,
  onInspect,
  onStripAndDownload,
  onDownloadJson,
  onInspectCleaned,
  onSendToShare,
  onReset,
}) {
  const capabilityInfo =
    metadataResult?.capabilityInfo ||
    (selectedFile ? getMetadataCapability(selectedFile) : null);
  const isInspectOnly = Boolean(capabilityInfo && !capabilityInfo.canStrip);
  const downloadFilename = cleanedFile
    ? buildCleanedDownloadName(selectedFile?.name || cleanedFile.name)
    : '';
  const activeWarnings = Array.from(
    new Set([
      ...(Array.isArray(warnings) ? warnings : []),
      ...(Array.isArray(metadataResult?.warnings) ? metadataResult.warnings : []),
      ...(Array.isArray(stripSummary?.warnings) ? stripSummary.warnings : []),
    ])
  );

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-sm text-red-300"
        >
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-red-200">Inspection / Strip Error</p>
            <p className="text-xs leading-relaxed text-red-300/90">{error}</p>
          </div>
        </div>
      )}

      {activeWarnings.length > 0 && (
        <div
          role="status"
          aria-label="ExifTool warnings"
          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-200">
              ExifTool Non-Fatal {activeWarnings.length === 1 ? 'Warning' : `Warnings (${activeWarnings.length})`}
            </p>
            <ul className="space-y-0.5 text-amber-200/90 font-mono text-[11px] list-disc list-inside">
              {activeWarnings.map((warn) => (
                <li key={warn}>{warn}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {selectedFile && (
        <div className="flex flex-wrap items-center gap-3">
          {capabilityInfo && (
            <span
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border ${
                capabilityInfo.label === 'Full Strip'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : capabilityInfo.label === 'PDF Strip'
                  ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              {capabilityInfo.label}
            </span>
          )}

          <button
            type="button"
            onClick={onInspect}
            disabled={isProcessing || isStripping}
            className="px-4 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold flex items-center gap-2 border border-gray-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
            {isProcessing ? 'Reading ExifTool WASM...' : 'Show meta data'}
          </button>

          {metadataResult && (
            <button
              type="button"
              onClick={onDownloadJson}
              disabled={isProcessing || isStripping}
              className="px-4 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-sky-300 text-xs font-semibold flex items-center gap-2 border border-sky-500/30 transition-colors disabled:opacity-50"
            >
              <FileJson className="w-3.5 h-3.5" />
              Download JSON
            </button>
          )}

          <button
            type="button"
            onClick={onStripAndDownload}
            disabled={isStripping || isProcessing || isInspectOnly}
            title={
              isInspectOnly
                ? capabilityInfo?.description ||
                  'Metadata removal is not supported for this inspect-only format.'
                : 'Strip metadata locally in your browser'
            }
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${
              mode === 'remover'
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                : 'bg-sky-600 hover:bg-sky-500 text-white shadow-sky-900/30'
            }`}
          >
            {isStripping ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Eraser className="w-4 h-4" />
            )}
            {isStripping ? 'Stripping Metadata Locally...' : 'Remove meta data'}
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isProcessing || isStripping}
            className="px-3.5 py-2.5 rounded-xl bg-[#0d131f] hover:bg-gray-800 text-gray-400 hover:text-gray-200 text-xs font-medium flex items-center gap-1.5 border border-gray-800 transition-colors disabled:opacity-50 ml-auto"
          >
            <X className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      )}

      {selectedFile && isInspectOnly && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200"
        >
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-200">
              Inspect-only format
              {capabilityInfo?.extension ? ` (.${capabilityInfo.extension})` : ''} — metadata removal disabled
            </p>
            <p className="text-amber-200/80 mt-0.5">
              {capabilityInfo?.description ||
                'ExifTool WebAssembly can inspect metadata locally, but metadata removal is not supported for this file format.'}
            </p>
          </div>
        </div>
      )}

      {cleanedFile && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-emerald-300">
                  {downloadedNotice ? 'Metadata Stripped & Downloaded' : 'Clean File Ready'}
                </h4>
                <p className="text-xs text-emerald-200/80 mt-0.5 font-mono">
                  {downloadFilename} ({formatBytes(cleanedFile.size)})
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onInspectCleaned}
                className="px-3.5 py-2 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <FileSearch className="w-3.5 h-3.5" />
                Inspect Stripped
              </button>
              <a
                href={cleanedDownloadUrl || '#'}
                download={downloadFilename}
                onClick={(e) => {
                  if (!cleanedDownloadUrl && cleanedFile instanceof Blob) {
                    e.preventDefault();
                    triggerBlobDownload(cleanedFile, downloadFilename);
                  } else if (!cleanedDownloadUrl) {
                    e.preventDefault();
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download {downloadFilename}
              </a>
              {onSendToShare && (
                <button
                  type="button"
                  onClick={() =>
                    onSendToShare(
                      buildCleanedFileForShare(cleanedFile, selectedFile?.name)
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Send Cleaned File to PIN Share
                </button>
              )}
            </div>
          </div>

          {stripSummary && (
            <div
              role="region"
              aria-label="Before and after metadata summary"
              className="space-y-3 pt-2 border-t border-emerald-500/20 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                  <p className="text-[11px] text-gray-400">Metadata Tags</p>
                  <p className="font-mono font-semibold text-emerald-200 mt-0.5">
                    Before: {stripSummary.beforeTagCount ?? '—'} → After:{' '}
                    {stripSummary.afterTagCount ?? '—'}
                  </p>
                </div>
                <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                  <p className="text-[11px] text-gray-400">Privacy Warnings</p>
                  <p className="font-mono font-semibold text-emerald-200 mt-0.5">
                    Before: {stripSummary.beforePrivacyWarningCount ?? '—'} → After:{' '}
                    {stripSummary.afterPrivacyWarningCount ?? '—'}
                  </p>
                </div>
                <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2 flex flex-col justify-center">
                  <p className="text-[11px] text-gray-400">Strip Method</p>
                  <p className="font-semibold text-emerald-200 mt-0.5">
                    {stripSummary.method === 'pdf-lib-fallback'
                      ? 'PDF Strip (pdf-lib)'
                      : 'ExifTool WASM'}
                    {stripSummary.orientationPreserved ? ' • Orientation preserved' : ''}
                  </p>
                </div>
              </div>

              {(stripSummary.beforeSha256 || stripSummary.afterSha256) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                  <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                    <p className="text-[11px] text-gray-400">Before SHA-256 (Original)</p>
                    <p className="font-mono text-[11px] text-gray-300 break-all mt-0.5">
                      {stripSummary.beforeSha256 || '—'}
                    </p>
                  </div>
                  <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                    <p className="text-[11px] text-emerald-300">After SHA-256 (Cleaned Output)</p>
                    <p className="font-mono text-[11px] text-emerald-200 break-all mt-0.5">
                      {stripSummary.afterSha256 || '—'}
                    </p>
                  </div>
                </div>
              )}

              {(Array.isArray(stripSummary.removedTags) ||
                Array.isArray(stripSummary.remainingTags)) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                  <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                    <p className="text-[11px] text-emerald-300 font-semibold">
                      Removed Tags ({stripSummary.removedTags?.length || 0})
                    </p>
                    {stripSummary.removedTags?.length > 0 ? (
                      <div className="flex flex-wrap gap-1 mt-1.5 max-h-24 overflow-y-auto">
                        {stripSummary.removedTags.slice(0, 24).map((t) => (
                          <span
                            key={t.key}
                            className="px-1.5 py-0.5 rounded bg-red-950/60 border border-red-500/30 text-[10px] font-mono text-red-200"
                          >
                            {t.key}
                          </span>
                        ))}
                        {stripSummary.removedTags.length > 24 && (
                          <span className="px-1.5 py-0.5 rounded bg-gray-800 text-[10px] text-gray-300">
                            +{stripSummary.removedTags.length - 24} more
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-400 mt-1">No removable tags present.</p>
                    )}
                  </div>

                  <div className="bg-[#0b0f19]/70 border border-emerald-500/20 rounded-lg px-3 py-2">
                    <p className="text-[11px] text-sky-300 font-semibold">
                      Remaining Structural Tags ({stripSummary.remainingTags?.length || 0})
                    </p>
                    {stripSummary.remainingTags?.length > 0 ? (
                      <div className="flex flex-wrap gap-1 mt-1.5 max-h-24 overflow-y-auto">
                        {stripSummary.remainingTags.slice(0, 24).map((t) => (
                          <span
                            key={t.key}
                            className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-500/30 text-[10px] font-mono text-sky-200"
                          >
                            {t.key}
                          </span>
                        ))}
                        {stripSummary.remainingTags.length > 24 && (
                          <span className="px-1.5 py-0.5 rounded bg-gray-800 text-[10px] text-gray-300">
                            +{stripSummary.remainingTags.length - 24} more
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-400 mt-1">None.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MetadataReportView({
  metadataResult,
  isProcessing,
  filterText = '',
  onFilterChange,
  onDownloadJson,
}) {
  if (isProcessing) {
    return (
      <div className="p-6 rounded-xl bg-[#111827] border border-gray-800 flex items-center gap-3 text-sm text-sky-300">
        <Cpu className="w-5 h-5 animate-pulse text-sky-400 shrink-0" />
        <div>
          <p className="font-semibold text-gray-200">Running ExifTool WebAssembly locally...</p>
          <p className="text-xs text-gray-400 mt-0.5">
            Inspecting headers, EXIF, XMP, IPTC, PDF, and media atoms in your browser (zero server upload).
          </p>
        </div>
      </div>
    );
  }

  if (!metadataResult) return null;

  const {
    sections = {},
    privacyWarnings = [],
    hasPrivacyRisk = false,
    hasGpsRisk = false,
    hasCameraOrGps = false,
    isPdf = false,
    hasPdfMetadata = false,
    totalTagCount = 0,
  } = metadataResult;

  return (
    <div className="space-y-4">
      {totalTagCount === 0 && (
        <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-3 text-xs text-sky-200">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p>No embedded metadata tags were detected in this file.</p>
        </div>
      )}
      {hasPrivacyRisk ? (
        <div
          role="region"
          aria-label="Privacy risk alert"
          className={`p-4 rounded-xl border flex flex-col gap-2.5 text-sm ${
            hasGpsRisk
              ? 'bg-red-500/10 border-red-500/35 text-red-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldAlert
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                hasGpsRisk ? 'text-red-400' : 'text-amber-400'
              }`}
            />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold">
                {hasGpsRisk
                  ? `High Privacy Risk: GPS & ${privacyWarnings.length} sensitive metadata ${
                      privacyWarnings.length === 1 ? 'tag' : 'tags'
                    } detected`
                  : `Privacy Warning: ${privacyWarnings.length} identifying metadata ${
                      privacyWarnings.length === 1 ? 'tag' : 'tags'
                    } detected`}
              </p>
              <p className="text-xs opacity-90">
                Sharing this file uncleaned may expose location coordinates, device/camera IDs, serial numbers, or author/software details.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pl-8">
            {privacyWarnings.slice(0, 10).map((item) => (
              <span
                key={item.key}
                className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                  item.severity === 'high'
                    ? 'bg-red-950/60 border-red-500/30 text-red-200'
                    : 'bg-amber-950/60 border-amber-500/30 text-amber-200'
                }`}
              >
                {item.key}: {item.value.length > 42 ? `${item.value.slice(0, 42)}...` : item.value}
              </span>
            ))}
            {privacyWarnings.length > 10 && (
              <span className="px-2 py-0.5 rounded-md text-[11px] text-gray-300 bg-gray-800/80 border border-gray-700">
                +{privacyWarnings.length - 10} more sensitive tags
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-sm text-emerald-300">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">No high-risk privacy tags detected</p>
            <p className="text-xs text-emerald-200/80 mt-0.5">
              ExifTool inspected {totalTagCount} tags locally and found no GPS location, serial number, or author/device identifiers.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between bg-[#111827] border border-gray-800 rounded-xl px-3.5 py-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => onFilterChange?.(e.target.value)}
            placeholder="Search metadata tags, groups, or values (e.g., GPS, Make, PDF, AVIF)..."
            aria-label="Search metadata tags"
            className="w-full bg-[#0b0f19] border border-gray-800 focus:border-sky-500/60 rounded-lg pl-8 pr-8 py-1.5 text-xs text-gray-200 placeholder-gray-500 outline-none"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => onFilterChange?.('')}
              aria-label="Clear search filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {onDownloadJson && (
          <button
            type="button"
            onClick={onDownloadJson}
            className="px-3 py-1.5 rounded-lg bg-[#0b0f19] hover:bg-gray-800 border border-gray-700 text-xs font-medium text-sky-300 flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON Report
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <MetadataSectionCard
          icon={<Info className="w-4 h-4" />}
          title="File Summary"
          subtitle="Format, MIME type, size & SHA-256 digest"
          rows={sections.fileSummary || []}
          accentClass="text-sky-400"
          filterText={filterText}
        />

        <MetadataSectionCard
          icon={<ImageIcon className="w-4 h-4" />}
          title="Image / Media Properties"
          subtitle="Dimensions, color encoding, resolution, AVIF/HEIC/video info"
          rows={sections.mediaProperties || []}
          emptyText="No image or media stream properties reported for this file."
          accentClass="text-indigo-400"
          filterText={filterText}
        />

        <MetadataSectionCard
          icon={<Camera className="w-4 h-4" />}
          title="Camera / EXIF & GPS Tags"
          subtitle="Device make/model, lens, exposure & geolocation"
          rows={sections.cameraExifGps || []}
          emptyText={
            hasCameraOrGps
              ? 'Camera tags listed above.'
              : 'No camera EXIF, IFD0, MakerNotes, or GPS location tags detected in this file.'
          }
          accentClass={hasGpsRisk ? 'text-red-400' : 'text-amber-400'}
          filterText={filterText}
        />

        <MetadataSectionCard
          icon={<FileCode2 className="w-4 h-4" />}
          title="Document / XMP / IPTC & Header Info"
          subtitle="PDF Info, XMP packets, IPTC tags & hex header preview"
          rows={sections.documentAndOther || []}
          emptyText={
            isPdf && !hasPdfMetadata
              ? 'No PDF Info or XMP metadata tags found.'
              : 'No XMP, IPTC, PDF, or document metadata tags present.'
          }
          accentClass="text-emerald-400"
          filterText={filterText}
        />
      </div>
    </div>
  );
}

export function BatchMetadataSummaryTable({
  batchItems = [],
  activeIndex = 0,
  isBatchProcessing = false,
  isStrippingBatch = false,
  onSelectItem,
  onStripAll,
  onDownloadBatchJson,
}) {
  if (!batchItems.length) return null;

  return (
    <div className="bg-[#111827] border border-gray-800 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-800 bg-[#0d131f] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-200">
            Batch Inspection Queue ({batchItems.length} files)
          </h3>
          {(isBatchProcessing || isStrippingBatch) && (
            <span className="text-[11px] text-sky-300 flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" />
              {isStrippingBatch ? 'Stripping batch...' : 'Inspecting batch...'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onDownloadBatchJson && (
            <button
              type="button"
              onClick={onDownloadBatchJson}
              disabled={isBatchProcessing || isStrippingBatch}
              className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-700 text-[11px] font-semibold text-sky-300 flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileJson className="w-3.5 h-3.5" />
              Export Batch JSON
            </button>
          )}
          {onStripAll && (
            <button
              type="button"
              onClick={onStripAll}
              disabled={isBatchProcessing || isStrippingBatch}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Eraser className="w-3.5 h-3.5" />
              Strip All Supported
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#0b0f19] text-gray-400 border-b border-gray-800">
            <tr>
              <th className="px-4 py-2 font-medium">File</th>
              <th className="px-4 py-2 font-medium">Size</th>
              <th className="px-4 py-2 font-medium">Type / MIME</th>
              <th className="px-4 py-2 font-medium">Tags</th>
              <th className="px-4 py-2 font-medium">Privacy</th>
              <th className="px-4 py-2 font-medium">Strip Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/80">
            {batchItems.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <tr
                  key={`${item.fileName}-${idx}`}
                  onClick={() => onSelectItem?.(idx)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-sky-500/10' : 'hover:bg-gray-800/40'
                  }`}
                >
                  <td className="px-4 py-2.5 font-mono text-[11px] text-gray-200 max-w-[180px] truncate">
                    {item.fileName}
                  </td>
                  <td className="px-4 py-2.5 text-gray-400 whitespace-nowrap">
                    {formatBytes(item.fileSize)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-gray-300">
                    {item.fileType} ({item.mimeType})
                  </td>
                  <td className="px-4 py-2.5 font-mono text-gray-300">
                    {item.inspectStatus === 'error' ? '—' : item.tagCount}
                  </td>
                  <td className="px-4 py-2.5">
                    {item.inspectStatus === 'pending' ? (
                      <span className="text-gray-500">Pending...</span>
                    ) : item.inspectStatus === 'error' ? (
                      <span className="text-red-400">Error</span>
                    ) : item.privacyWarningCount > 0 ? (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          item.hasGpsRisk
                            ? 'bg-red-500/15 text-red-300 border-red-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {item.privacyWarningCount} warnings
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        Clean
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-[11px]">
                    {item.stripStatus === 'stripped' && (
                      <span className="text-emerald-300 font-medium">Stripped (WASM)</span>
                    )}
                    {item.stripStatus === 'fallback' && (
                      <span className="text-sky-300 font-medium">Stripped (PDF fallback)</span>
                    )}
                    {item.stripStatus === 'unsupported' && (
                      <span className="text-amber-300 font-medium">Read-only / Unsupported</span>
                    )}
                    {item.stripStatus === 'error' && (
                      <span className="text-red-400 font-medium">Failed</span>
                    )}
                    {(item.stripStatus === 'skipped' || item.stripStatus === 'pending') && (
                      <span className="text-gray-500">Not run</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MetadataTool({ initialMode = 'viewer', onSendToShare }) {
  const [mode, setMode] = useState(initialMode);
  const [selectedFile, setSelectedFile] = useState(null);
  const [metadataResult, setMetadataResult] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStripping, setIsStripping] = useState(false);
  const [error, setError] = useState('');
  const [cleanedFile, setCleanedFile] = useState(null);
  const [cleanedDownloadUrl, setCleanedDownloadUrl] = useState('');
  const [stripSummary, setStripSummary] = useState(null);
  const [downloadedNotice, setDownloadedNotice] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [batchItems, setBatchItems] = useState([]);
  const [activeBatchIndex, setActiveBatchIndex] = useState(0);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [isStrippingBatch, setIsStrippingBatch] = useState(false);
  const fileInputRef = useRef(null);
  const activeFileRef = useRef(null);
  const activeBatchIndexRef = useRef(0);
  const inspectReqIdRef = useRef(0);
  const stripReqIdRef = useRef(0);
  const batchReqIdRef = useRef(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (
      !cleanedFile ||
      cleanedFile === selectedFile ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function' ||
      !(cleanedFile instanceof Blob) ||
      cleanedFile.size <= 0
    ) {
      setCleanedDownloadUrl('');
      return undefined;
    }

    const objectUrl = URL.createObjectURL(cleanedFile);
    setCleanedDownloadUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [cleanedFile, selectedFile]);

  const handleInspect = async (fileToInspect) => {
    if (!fileToInspect) return;
    const reqId = ++inspectReqIdRef.current;
    setIsProcessing(true);
    setError('');
    setMetadataResult(null);

    try {
      const report = await inspectFileMetadata(fileToInspect);
      if (reqId !== inspectReqIdRef.current || activeFileRef.current !== fileToInspect) {
        return;
      }
      setMetadataResult(report);
    } catch (err) {
      if (reqId !== inspectReqIdRef.current || activeFileRef.current !== fileToInspect) {
        return;
      }
      setError(
        err?.message ||
          'Failed to inspect file metadata locally with ExifTool WebAssembly.'
      );
    } finally {
      if (reqId === inspectReqIdRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const handleFileChange = (file) => {
    if (!file) return;
    inspectReqIdRef.current += 1;
    stripReqIdRef.current += 1;
    batchReqIdRef.current += 1;

    if (file.size > MAX_METADATA_FILE_SIZE_BYTES) {
      activeFileRef.current = null;
      setSelectedFile(null);
      setMetadataResult(null);
      setCleanedFile(null);
      setStripSummary(null);
      setDownloadedNotice(false);
      setIsProcessing(false);
      setIsStripping(false);
      setIsBatchProcessing(false);
      setIsStrippingBatch(false);
      setActiveBatchIndex(0);
      activeBatchIndexRef.current = 0;
      setBatchItems([]);
      setError(
        `File "${file.name}" (${formatBytes(file.size)}) exceeds the 250 MB browser limit.`
      );
      return;
    }

    activeFileRef.current = file;
    activeBatchIndexRef.current = 0;
    setBatchItems([]);
    setActiveBatchIndex(0);
    setSelectedFile(file);
    setCleanedFile(null);
    setStripSummary(null);
    setDownloadedNotice(false);
    setIsStripping(false);
    setIsBatchProcessing(false);
    setIsStrippingBatch(false);
    setError('');
    setFilterText('');
    handleInspect(file);
  };

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    if (files.length === 1) {
      handleFileChange(files[0]);
      return;
    }

    const batchReqId = ++batchReqIdRef.current;
    inspectReqIdRef.current += 1;
    stripReqIdRef.current += 1;
    activeFileRef.current = files[0];

    setError('');
    setSelectedFile(files[0]);
    setMetadataResult(null);
    setCleanedFile(null);
    setStripSummary(null);
    setDownloadedNotice(false);
    setIsProcessing(false);
    setIsStripping(false);
    setIsStrippingBatch(false);
    setFilterText('');
    setIsBatchProcessing(true);
    setActiveBatchIndex(0);
    activeBatchIndexRef.current = 0;
    setBatchItems(
      files.map((f, idx) => ({
        index: idx,
        file: f,
        fileName: f.name,
        fileSize: f.size,
        fileType: '...',
        mimeType: f.type || 'application/octet-stream',
        capability: getMetadataCapability(f).label,
        tagCount: 0,
        privacyWarningCount: 0,
        hasGpsRisk: false,
        inspectStatus: 'pending',
        stripStatus: 'pending',
        report: null,
        cleanedFile: null,
        error: null,
      }))
    );

    try {
      const completed = await runBatchMetadataCheck(files, {
        checkStrip: mode === 'remover',
        onItemComplete: (item, idx) => {
          if (batchReqId !== batchReqIdRef.current) return;
          setBatchItems((prev) => {
            const next = [...prev];
            next[idx] = item;
            return next;
          });
          if (idx === activeBatchIndexRef.current) {
            activeFileRef.current = item.file;
            setSelectedFile(item.file);
            setMetadataResult(item.report || null);
            setCleanedFile(item.cleanedFile || null);
            setStripSummary(buildStripSummaryFromBatchItem(item));
            if (item.error) setError(item.error);
          }
        },
      });

      if (batchReqId !== batchReqIdRef.current) return;
      setBatchItems(completed);
      const selectedItem = completed[activeBatchIndexRef.current] || completed[0];
      if (selectedItem) {
        activeFileRef.current = selectedItem.file;
        setSelectedFile(selectedItem.file);
        setMetadataResult(selectedItem.report || null);
        setCleanedFile(selectedItem.cleanedFile || null);
        setStripSummary(buildStripSummaryFromBatchItem(selectedItem));
        setError(selectedItem.error || '');
      }
    } finally {
      if (batchReqId === batchReqIdRef.current) {
        setIsBatchProcessing(false);
      }
    }
  };

  const handleSelectBatchItem = (idx) => {
    const item = batchItems[idx];
    if (!item) return;
    inspectReqIdRef.current += 1;
    stripReqIdRef.current += 1;
    activeFileRef.current = item.file;
    activeBatchIndexRef.current = idx;
    setActiveBatchIndex(idx);
    setSelectedFile(item.file);
    setMetadataResult(item.report || null);
    setCleanedFile(item.cleanedFile || null);
    setStripSummary(buildStripSummaryFromBatchItem(item));
    setDownloadedNotice(false);
    setError(item.error || '');
    setFilterText('');
  };

  const handleStripBatchAll = async () => {
    if (!batchItems.length) return;
    const batchReqId = ++batchReqIdRef.current;
    setIsStrippingBatch(true);
    try {
      const updated = await runBatchMetadataCheck(
        batchItems.map((b) => b.file),
        {
          checkStrip: true,
          onItemComplete: (item, idx) => {
            if (batchReqId !== batchReqIdRef.current) return;
            setBatchItems((prev) => {
              const next = [...prev];
              next[idx] = item;
              return next;
            });
          },
        }
      );
      if (batchReqId !== batchReqIdRef.current) return;
      setBatchItems(updated);
      const current = updated[activeBatchIndexRef.current] || updated[0];
      if (current) {
        activeFileRef.current = current.file;
        setMetadataResult(current.report || null);
        setCleanedFile(current.cleanedFile || null);
        setStripSummary(buildStripSummaryFromBatchItem(current));
        setError(current.error || '');
      }
    } finally {
      if (batchReqId === batchReqIdRef.current) {
        setIsStrippingBatch(false);
      }
    }
  };

  const handleDownloadBatchJson = () => {
    if (!batchItems.length) return;
    const summary = batchItems.map((item) => ({
      fileName: item.fileName,
      fileSize: item.fileSize,
      fileType: item.fileType,
      mimeType: item.mimeType,
      capability: item.capability || null,
      tagCount: item.tagCount,
      privacyWarningCount: item.privacyWarningCount,
      postStripTagCount: item.postStripTagCount ?? null,
      postStripPrivacyCount: item.postStripPrivacyCount ?? null,
      stripStatus: item.stripStatus,
      error: item.error || null,
      rawMetadata: item.report?.rawMetadata || null,
    }));
    const jsonBlob = new Blob([JSON.stringify(summary, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(jsonBlob, 'sync7_batch_metadata_report.json');
  };

  const handleStripAndDownload = async () => {
    if (!selectedFile || isStripping || isProcessing) return;

    const capabilityInfo =
      metadataResult?.capabilityInfo || getMetadataCapability(selectedFile);
    if (!capabilityInfo.canStrip) {
      setError(
        capabilityInfo.description ||
          'Metadata removal is not supported for this inspect-only file format.'
      );
      return;
    }

    const reqId = ++stripReqIdRef.current;
    const targetFile = selectedFile;
    setIsStripping(true);
    setError('');
    setDownloadedNotice(false);

    try {
      const details = await removeFileMetadata(targetFile, {
        preReport: metadataResult || undefined,
      });
      if (reqId !== stripReqIdRef.current || activeFileRef.current !== targetFile) {
        return;
      }

      if (
        !details?.file ||
        !(details.file instanceof Blob) ||
        details.file.size <= 0 ||
        details.file === targetFile
      ) {
        throw new Error(
          'Metadata removal did not produce a valid cleaned output file.'
        );
      }

      if (!metadataResult && details.beforeReport) {
        setMetadataResult(details.beforeReport);
      }

      const downloadName = buildCleanedDownloadName(targetFile.name);
      const cleanFileForDownload = new File([details.file], downloadName, {
        type:
          details.file.type || targetFile.type || 'application/octet-stream',
        lastModified: Date.now(),
      });

      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        console.info('[Sync7 Metadata Verification]', {
          fileName: downloadName,
          beforeSha256: details.beforeReport?.sha256 || null,
          afterSha256: details.afterReport?.sha256 || null,
          removedTags: (details.removedTags || []).map((t) => t.key),
          remainingStructuralTags: (details.remainingTags || []).map((t) => t.key),
        });
      }

      setCleanedFile(cleanFileForDownload);
      setStripSummary({
        beforeTagCount: details.beforeTagCount,
        afterTagCount: details.afterTagCount,
        beforePrivacyWarningCount: details.beforePrivacyWarningCount,
        afterPrivacyWarningCount: details.afterPrivacyWarningCount,
        beforeSha256: details.beforeReport?.sha256 || null,
        afterSha256: details.afterReport?.sha256 || null,
        removedTags: details.removedTags || [],
        remainingTags: details.remainingTags || [],
        warnings: details.warnings || [],
        afterReport: details.afterReport || null,
        method: details.method,
        capability: details.capability,
        orientationPreserved: details.orientationPreserved,
        fileName: downloadName,
      });
      triggerBlobDownload(cleanFileForDownload, downloadName);
      setDownloadedNotice(true);
    } catch (err) {
      if (reqId !== stripReqIdRef.current || activeFileRef.current !== targetFile) {
        return;
      }
      setError(
        err?.message ||
          'Failed to strip metadata locally from this file.'
      );
    } finally {
      if (reqId === stripReqIdRef.current) {
        setIsStripping(false);
      }
    }
  };

  const handleDownloadJson = () => {
    const activeReport = stripSummary?.afterReport || metadataResult;
    if (!activeReport) return;
    const baseName = (activeReport.fileName || 'metadata').replace(/\.[^.]+$/, '');
    const payload = JSON.stringify(activeReport.rawMetadata || {}, null, 2);
    const jsonBlob = new Blob([payload], { type: 'application/json' });
    triggerBlobDownload(jsonBlob, `${baseName}_metadata.json`);
  };

  const handleInspectCleaned = () => {
    if (!cleanedFile) return;
    inspectReqIdRef.current += 1;
    stripReqIdRef.current += 1;
    activeFileRef.current = cleanedFile;
    const nextFile = cleanedFile;
    setSelectedFile(nextFile);
    setCleanedFile(null);
    setStripSummary(null);
    setDownloadedNotice(false);
    setFilterText('');
    handleInspect(nextFile);
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    if (
      nextMode === 'viewer' &&
      selectedFile &&
      !metadataResult &&
      !isProcessing &&
      !isStripping
    ) {
      handleInspect(selectedFile);
    }
  };

  const handleReset = () => {
    inspectReqIdRef.current += 1;
    stripReqIdRef.current += 1;
    batchReqIdRef.current += 1;
    activeFileRef.current = null;
    setIsProcessing(false);
    setIsStripping(false);
    setIsBatchProcessing(false);
    setIsStrippingBatch(false);
    setSelectedFile(null);
    setMetadataResult(null);
    setCleanedFile(null);
    setStripSummary(null);
    setDownloadedNotice(false);
    setBatchItems([]);
    setActiveBatchIndex(0);
    activeBatchIndexRef.current = 0;
    setError('');
    setFilterText('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="bg-[#161e31] border border-gray-800 rounded-2xl shadow-2xl overflow-hidden transition-all duration-300">
      <div className="px-6 py-5 border-b border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#121929]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
              {mode === 'remover' ? (
                <Eraser className="w-5 h-5" />
              ) : (
                <FileSearch className="w-5 h-5" />
              )}
            </span>
            <h2 className="text-lg font-semibold text-white">
              {mode === 'remover' ? 'Remove meta data' : 'Show meta data'}
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
              100% Browser WASM
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Inspect EXIF, GPS, XMP, IPTC, AVIF/HEIC, PDF &amp; media metadata locally with ExifTool WebAssembly (zero upload, up to 250 MB).
          </p>
        </div>

        <div className="flex bg-[#0b0f19] p-1 rounded-xl border border-gray-800 shrink-0">
          <button
            type="button"
            onClick={() => handleModeChange('viewer')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              mode === 'viewer'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Show meta data
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('remover')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              mode === 'remover'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Remove meta data
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              handleFilesSelected(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-700 hover:border-sky-500/60 bg-[#0b0f19]/60 hover:bg-[#0b0f19] rounded-xl p-8 text-center cursor-pointer transition-all group"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                const pickedFiles = Array.from(e.target.files);
                e.target.value = '';
                handleFilesSelected(pickedFiles);
              }
            }}
          />
          <Upload className="w-10 h-10 text-gray-500 group-hover:text-sky-400 mx-auto mb-3 transition-colors" />
          <p className="text-sm font-medium text-gray-200">
            {batchItems.length > 1
              ? `${batchItems.length} files queued (${selectedFile?.name || ''})`
              : selectedFile
              ? selectedFile.name
              : 'Click or drag & drop one or multiple files (JPG, PNG, WebP, AVIF, HEIC, PDF, media, docs)'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} • ${selectedFile.type || 'Unknown MIME type'} • Processed locally in browser`
              : 'Supports multi-file batch inspection up to 250 MB per file — powered by ExifTool WebAssembly'}
          </p>
        </div>

        <BatchMetadataSummaryTable
          batchItems={batchItems}
          activeIndex={activeBatchIndex}
          isBatchProcessing={isBatchProcessing}
          isStrippingBatch={isStrippingBatch}
          onSelectItem={handleSelectBatchItem}
          onStripAll={handleStripBatchAll}
          onDownloadBatchJson={handleDownloadBatchJson}
        />

        <MetadataActionControls
          selectedFile={selectedFile}
          isProcessing={isProcessing}
          isStripping={isStripping}
          error={error}
          metadataResult={metadataResult}
          cleanedFile={cleanedFile}
          cleanedDownloadUrl={cleanedDownloadUrl}
          stripSummary={stripSummary}
          downloadedNotice={downloadedNotice}
          mode={mode}
          onInspect={() => {
            setStripSummary(null);
            handleInspect(selectedFile);
          }}
          onStripAndDownload={handleStripAndDownload}
          onDownloadJson={handleDownloadJson}
          onInspectCleaned={handleInspectCleaned}
          onSendToShare={onSendToShare}
          onReset={handleReset}
        />

        <MetadataReportView
          metadataResult={stripSummary?.afterReport || metadataResult}
          isProcessing={isProcessing}
          filterText={filterText}
          onFilterChange={setFilterText}
          onDownloadJson={handleDownloadJson}
        />
      </div>
    </div>
  );
}
