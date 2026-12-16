import { parseMetadata, writeMetadata, dispose } from '@colorhythm/exiftool-wasm';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  formatBytes,
  formatJfifVersion,
  formatResolutionUnit,
  formatGpsCoordinates,
  formatHexHeaderPreview,
  buildStrippedFilename,
} from './metadataNormalizer.js';

export const MAX_METADATA_FILE_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB

const EXIFTOOL_WASM_FILENAME = 'zeroperl-nrhse5vr.wasm';

const FULL_STRIP_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'jpe',
  'png',
  'webp',
  'avif',
  'heic',
  'heif',
  'hif',
  'tif',
  'tiff',
  'gif',
  'dng',
  'cr2',
  'cr3',
  'nef',
  'arw',
  'orf',
  'rw2',
  'raf',
  'pef',
  'srw',
  'mp4',
  'm4v',
  'm4a',
  'mov',
  '3gp',
  '3g2',
]);

const PDF_STRIP_EXTENSIONS = new Set(['pdf']);

const FULL_STRIP_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
  'image/tiff',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'audio/mp4',
]);

let exiftoolTaskQueue = Promise.resolve();

function runExiftoolSerialized(task) {
  const run = exiftoolTaskQueue.then(task, task);
  exiftoolTaskQueue = run.catch(() => {});
  return run;
}

function isBrowserEnvironment() {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof globalThis.fetch === 'function'
  );
}

function isRecoverableWasmError(message = '') {
  return /Failed to reset|Can't load module|ZeroPerl|WebAssembly|magic word|fetch|404|NetworkError|CompileError/i.test(
    String(message || '')
  );
}

async function isValidWasmResponse(response) {
  if (!response || !response.ok) return false;
  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) return false;
  try {
    const clone = response.clone();
    const header = new Uint8Array(await clone.arrayBuffer());
    return (
      header.byteLength >= 4 &&
      header[0] === 0x00 &&
      header[1] === 0x61 &&
      header[2] === 0x73 &&
      header[3] === 0x6d
    );
  } catch {
    return false;
  }
}

function createBrowserWasmFetch() {
  if (!isBrowserEnvironment()) return null;

  const basePath =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const origin = window.location?.origin || '';

  const candidates = Array.from(
    new Set([
      `${origin}${normalizedBase}assets/${EXIFTOOL_WASM_FILENAME}`,
      `${origin}${normalizedBase}node_modules/@colorhythm/exiftool-wasm/dist/esm/${EXIFTOOL_WASM_FILENAME}`,
      `${origin}/assets/${EXIFTOOL_WASM_FILENAME}`,
      `${origin}/node_modules/@colorhythm/exiftool-wasm/dist/esm/${EXIFTOOL_WASM_FILENAME}`,
    ])
  );

  return async () => {
    for (const candidateUrl of candidates) {
      try {
        const response = await globalThis.fetch(candidateUrl);
        if (await isValidWasmResponse(response)) {
          const bytes = await response.arrayBuffer();
          return new Response(bytes, {
            status: 200,
            headers: { 'content-type': 'application/wasm' },
          });
        }
      } catch {
        // Try next candidate WASM path
      }
    }
    throw new Error(
      `Unable to load ExifTool WebAssembly binary (${EXIFTOOL_WASM_FILENAME}).`
    );
  };
}

function extractFileExtension(fileOrName) {
  const name =
    typeof fileOrName === 'string'
      ? fileOrName
      : fileOrName?.name || '';
  const trimmed = String(name).trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return '';
  return trimmed.slice(dotIdx + 1).toLowerCase();
}

export function getMetadataCapability(fileOrName, mimeType = '', fileType = '') {
  const extension = extractFileExtension(fileOrName);
  const resolvedMime = String(
    mimeType || (typeof fileOrName === 'object' ? fileOrName?.type : '') || ''
  )
    .trim()
    .toLowerCase();
  const resolvedType = String(fileType || '').trim().toLowerCase();

  let label = 'Inspect-only';

  if (
    PDF_STRIP_EXTENSIONS.has(extension) ||
    resolvedMime === 'application/pdf' ||
    resolvedType === 'pdf'
  ) {
    label = 'PDF Strip';
  } else if (
    FULL_STRIP_EXTENSIONS.has(extension) ||
    (!extension &&
      (FULL_STRIP_MIME_TYPES.has(resolvedMime) ||
        FULL_STRIP_EXTENSIONS.has(resolvedType)))
  ) {
    label = 'Full Strip';
  }

  const stripMethod =
    label === 'Full Strip'
      ? 'exiftool-wasm'
      : label === 'PDF Strip'
      ? 'pdf-lib-fallback'
      : null;

  const description =
    label === 'Full Strip'
      ? 'Supports local metadata inspection and full metadata stripping via ExifTool WebAssembly.'
      : label === 'PDF Strip'
      ? 'Supports local metadata inspection via ExifTool WebAssembly and PDF metadata clearing via pdf-lib.'
      : 'Supports local metadata inspection via ExifTool WebAssembly; metadata writing is unsupported for this format.';

  return {
    label,
    capability: label,
    canStrip: label !== 'Inspect-only',
    stripMethod,
    extension,
    description,
  };
}

export function parseExiftoolStderr(rawText = '', exitCode = 0) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const warnings = [];
  const errors = [];

  for (const line of lines) {
    if (/^warning\s*:/i.test(line)) {
      const cleanWarning = line.replace(/\s+-\s+\/.*$/, '').trim();
      if (cleanWarning && !warnings.includes(cleanWarning)) {
        warnings.push(cleanWarning);
      }
    } else {
      errors.push(line);
    }
  }

  const exitOk = exitCode === 0 || exitCode === undefined || exitCode === null;
  return {
    warnings,
    errors,
    hasFatalError: !exitOk || errors.length > 0,
    isWarningOnly: exitOk && warnings.length > 0 && errors.length === 0,
  };
}

function mergeUniqueWarnings(...lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const item of list || []) {
      const normalized = String(item || '').trim();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        merged.push(normalized);
      }
    }
  }
  return merged;
}

export function hasOrientationTag(metadata) {
  if (!metadata || typeof metadata !== 'object') return false;
  return Object.entries(metadata).some(([key, value]) => {
    if (isEmptyTagValue(value)) return false;
    const { group, tag } = splitExifToolKey(key);
    const g = group.toLowerCase();
    if (['composite', 'file', 'system', 'exiftool'].includes(g)) return false;
    return tag.toLowerCase() === 'orientation';
  });
}

function needsOrientationPreservation(metadata) {
  if (!metadata || typeof metadata !== 'object') return false;
  return Object.entries(metadata).some(([key, value]) => {
    if (isEmptyTagValue(value)) return false;
    const { group, tag } = splitExifToolKey(key);
    const g = group.toLowerCase();
    if (['composite', 'file', 'system', 'exiftool'].includes(g)) return false;
    if (tag.toLowerCase() !== 'orientation') return false;
    const normalized = String(value).trim().toLowerCase();
    // Default upright orientation (1 / Horizontal (normal)) needs no IFD0 retention
    return normalized !== '1' && !normalized.startsWith('horizontal');
  });
}

function extractNonEmptyOutputBytes(data) {
  if (!data) return null;
  if (data instanceof Uint8Array) {
    return data.byteLength > 0 ? data.slice() : null;
  }
  if (ArrayBuffer.isView(data)) {
    return data.byteLength > 0
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
      : null;
  }
  if (data instanceof ArrayBuffer) {
    return data.byteLength > 0 ? new Uint8Array(data).slice() : null;
  }
  return null;
}

function computeRemovedAndRemainingTags(beforeReport, afterReport) {
  const beforeTags = Array.isArray(beforeReport?.allTags) ? beforeReport.allTags : [];
  const afterTags = Array.isArray(afterReport?.allTags) ? afterReport.allTags : [];
  const afterRaw = afterReport?.rawMetadata || {};

  const removedTags = beforeTags.filter((entry) => !(entry.key in afterRaw));
  const remainingTags = afterTags;

  return { removedTags, remainingTags };
}

const INTERNAL_VIRTUAL_KEYS = new Set([
  'SourceFile',
  'File:Directory',
  'System:Directory',
]);

const HIDDEN_SYSTEM_NOISE_KEYS = new Set([
  'System:FilePermissions',
  'System:FileAccessDate',
  'System:FileInodeChangeDate',
  'System:FileModifyDate',
  'System:FileName',
]);

const PRIVACY_GPS_PATTERNS = [
  /^gps/i,
  /latitude/i,
  /longitude/i,
  /altitude/i,
  /geoposition/i,
  /geotag/i,
];

const PRIVACY_DEVICE_PATTERNS = [
  /^make$/i,
  /^model$/i,
  /^uniquecameramodel$/i,
  /^localizedcameramodel$/i,
  /^lensmake$/i,
  /^lensmodel$/i,
  /serial/i,
  /^cameraid$/i,
  /^internalserialnumber$/i,
  /^ownername$/i,
];

const PRIVACY_AUTHOR_PATTERNS = [
  /^author$/i,
  /^creator$/i,
  /^creatortool$/i,
  /^owner$/i,
  /^artist$/i,
  /^company$/i,
  /^software$/i,
  /^producer$/i,
  /^publisher$/i,
  /^by-line$/i,
  /^credit$/i,
  /^historysoftwareagent$/i,
  /^lastmodifiedby$/i,
  /^manager$/i,
  /^usercomment$/i,
];

function isEmptyTagValue(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

export function splitExifToolKey(fullKey) {
  const colonIdx = String(fullKey).indexOf(':');
  if (colonIdx === -1) {
    return { group: 'General', tag: String(fullKey) };
  }
  return {
    group: fullKey.slice(0, colonIdx),
    tag: fullKey.slice(colonIdx + 1),
  };
}

export function formatTagValueAsText(value, tagName = '') {
  if (value === null || value === undefined) return '';

  const lowerTag = String(tagName).toLowerCase();
  if (lowerTag === 'jfifversion' || lowerTag === 'jfif version') {
    const formatted = formatJfifVersion(value);
    if (formatted !== null) return formatted;
  }
  if (lowerTag === 'resolutionunit' || lowerTag === 'resolution unit') {
    if (typeof value === 'number' || /^\d+$/.test(String(value).trim())) {
      return formatResolutionUnit(value);
    }
  }
  if (
    (lowerTag === 'thumbnailoffset' ||
      lowerTag === 'thumbnaillength' ||
      lowerTag === 'jpeginterchangeformat' ||
      lowerTag === 'jpeginterchangeformatlength') &&
    Number(value) === 0
  ) {
    return '0 bytes (No embedded thumbnail)';
  }

  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  if (Array.isArray(value)) {
    const primitivesOnly = value.every(
      (item) => item === null || ['string', 'number', 'boolean'].includes(typeof item)
    );
    if (primitivesOnly) {
      return value.join(', ');
    }
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  return String(value);
}

export function validateMetadataFile(file) {
  if (!file || typeof file !== 'object') {
    throw new Error('Please choose a valid file to inspect.');
  }
  if (typeof file.size === 'number' && file.size <= 0) {
    throw new Error('The selected file is empty (0 bytes) and cannot be inspected.');
  }
  if (typeof file.size === 'number' && file.size > MAX_METADATA_FILE_SIZE_BYTES) {
    throw new Error(
      `File "${file.name || 'selected file'}" (${formatBytes(file.size)}) exceeds the 250 MB browser limit.`
    );
  }
}

export function sanitizeExiftoolMetadata(rawRecord, fileName = '') {
  if (!rawRecord || typeof rawRecord !== 'object') return {};
  const cleaned = {};

  for (const [key, value] of Object.entries(rawRecord)) {
    if (INTERNAL_VIRTUAL_KEYS.has(key)) continue;
    if (HIDDEN_SYSTEM_NOISE_KEYS.has(key)) continue;
    cleaned[key] = value;
  }

  if (fileName) {
    cleaned['File:FileName'] = fileName;
  } else if (rawRecord['System:FileName'] && !cleaned['File:FileName']) {
    cleaned['File:FileName'] = rawRecord['System:FileName'];
  }

  return cleaned;
}

export function classifyPrivacyTag(fullKey, value) {
  if (isEmptyTagValue(value)) return null;
  const { group, tag } = splitExifToolKey(fullKey);
  const groupLower = group.toLowerCase();
  if (groupLower === 'exiftool' || groupLower === 'system') return null;

  const cleanTag = tag.replace(/[\s_-]+/g, '').toLowerCase();

  if (groupLower === 'gps' || PRIVACY_GPS_PATTERNS.some((re) => re.test(cleanTag))) {
    return { category: 'Location / GPS', severity: 'high' };
  }
  if (PRIVACY_DEVICE_PATTERNS.some((re) => re.test(cleanTag))) {
    return { category: 'Device / Serial', severity: 'medium' };
  }
  if (PRIVACY_AUTHOR_PATTERNS.some((re) => re.test(cleanTag))) {
    return { category: 'Author / Software', severity: 'medium' };
  }
  return null;
}

export function detectPrivacyWarnings(metadata) {
  if (!metadata || typeof metadata !== 'object') return [];
  const findings = [];

  for (const [key, value] of Object.entries(metadata)) {
    const match = classifyPrivacyTag(key, value);
    if (!match) continue;
    const { group, tag } = splitExifToolKey(key);
    findings.push({
      key,
      group,
      tag,
      value: formatTagValueAsText(value, tag),
      category: match.category,
      severity: match.severity,
    });
  }

  return findings;
}

function classifySection(group, tag) {
  const g = group.toLowerCase();
  const t = tag.toLowerCase();

  if (
    g === 'exiftool' ||
    (g === 'file' &&
      (t === 'filename' ||
        t === 'filetype' ||
        t === 'filetypeextension' ||
        t === 'mimetype' ||
        t === 'exifbyteorder')) ||
    (g === 'system' && t === 'filesize')
  ) {
    return 'fileSummary';
  }

  if (
    g === 'gps' ||
    g === 'ifd0' ||
    g === 'exififd' ||
    g === 'interopifd' ||
    g === 'exif' ||
    g === 'makernotes' ||
    g === 'canon' ||
    g === 'nikon' ||
    g === 'sony' ||
    g === 'fujifilm' ||
    g === 'olympus' ||
    g === 'panasonic' ||
    g === 'pentax' ||
    g === 'apple' ||
    (g === 'composite' &&
      (/gps|aperture|shutter|fov|hyperfocal|lightvalue|lens|dof|circleofconfusion|scale/i.test(t)))
  ) {
    return 'cameraExifGps';
  }

  if (
    g === 'file' ||
    g === 'jfif' ||
    g === 'png' ||
    g === 'gif' ||
    g === 'bmp' ||
    g === 'webp' ||
    g === 'heif' ||
    g === 'avif' ||
    g === 'quicktime' ||
    g === 'matroska' ||
    g === 'riff' ||
    g === 'mpeg' ||
    g === 'flac' ||
    g === 'ogg' ||
    g === 'icc_profile' ||
    g === 'composite'
  ) {
    return 'mediaProperties';
  }

  return 'documentAndOther';
}

function formatExiftoolRowLabel(group, tag) {
  const spaced = tag
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\bG P S\b/g, 'GPS')
    .replace(/\bJ F I F\b/g, 'JFIF')
    .replace(/\bP D F\b/g, 'PDF')
    .replace(/\bM I M E\b/g, 'MIME');
  return group && group !== 'General' ? `${group} · ${spaced}` : spaced;
}

async function computeSmallFileExtras(file) {
  const extras = {
    sha256: null,
    headerPreview: '',
  };

  try {
    if (typeof file.slice === 'function') {
      const headBuf = await file.slice(0, 32).arrayBuffer();
      extras.headerPreview = formatHexHeaderPreview(new Uint8Array(headBuf));
    }
  } catch {
    extras.headerPreview = '';
  }

  // Only hash files <= 50 MB in memory to keep 250 MB video/ISO inspections fast and safe
  if (
    typeof file.size === 'number' &&
    file.size <= 50 * 1024 * 1024 &&
    typeof file.arrayBuffer === 'function' &&
    globalThis.crypto?.subtle?.digest
  ) {
    try {
      const buf = await file.arrayBuffer();
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
      extras.sha256 = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      extras.sha256 = null;
    }
  }

  return extras;
}

export function buildMetadataReport(sanitizedMetadata, file, extras = {}) {
  const fileName = file?.name || sanitizedMetadata['File:FileName'] || 'uploaded-file';
  const fileSize = typeof file?.size === 'number' ? file.size : null;
  const mimeType =
    sanitizedMetadata['File:MIMEType'] || file?.type || 'application/octet-stream';
  const fileType =
    sanitizedMetadata['File:FileType'] ||
    (fileName.includes('.') ? fileName.split('.').pop().toUpperCase() : 'UNKNOWN');

  const privacyWarnings = detectPrivacyWarnings(sanitizedMetadata);
  const warningByKey = new Map(privacyWarnings.map((w) => [w.key, w]));

  const sections = {
    fileSummary: [],
    mediaProperties: [],
    cameraExifGps: [],
    documentAndOther: [],
  };

  sections.fileSummary.push({
    key: 'File:FileName',
    group: 'File',
    tag: 'FileName',
    label: 'File Name',
    value: fileName,
    sensitive: null,
  });

  if (fileSize !== null) {
    sections.fileSummary.push({
      key: 'File:FileSizeBytes',
      group: 'File',
      tag: 'FileSize',
      label: 'File Size',
      value: `${formatBytes(fileSize)} (${fileSize.toLocaleString()} bytes)`,
      sensitive: null,
    });
  }

  if (extras.sha256) {
    sections.fileSummary.push({
      key: 'File:SHA256',
      group: 'File',
      tag: 'SHA256',
      label: 'SHA-256 Digest',
      value: extras.sha256,
      sensitive: null,
    });
  }

  const allTags = [];

  for (const [key, rawValue] of Object.entries(sanitizedMetadata)) {
    if (key === 'File:FileName' || key === 'System:FileSize') continue;
    const { group, tag } = splitExifToolKey(key);
    const displayValue = formatTagValueAsText(rawValue, tag);
    const sensitive = warningByKey.get(key) || null;

    const entry = {
      key,
      group,
      tag,
      label: formatExiftoolRowLabel(group, tag),
      value: displayValue,
      sensitive,
    };

    allTags.push(entry);
    const bucket = classifySection(group, tag);
    sections[bucket].push(entry);
  }

  if (
    sanitizedMetadata['GPS:GPSLatitude'] !== undefined &&
    sanitizedMetadata['GPS:GPSLongitude'] !== undefined &&
    typeof sanitizedMetadata['GPS:GPSLatitude'] === 'number' &&
    typeof sanitizedMetadata['GPS:GPSLongitude'] === 'number'
  ) {
    const formattedCoords = formatGpsCoordinates(
      sanitizedMetadata['GPS:GPSLatitude'],
      sanitizedMetadata['GPS:GPSLongitude']
    );
    if (formattedCoords) {
      sections.cameraExifGps.unshift({
        key: 'Composite:FormattedGPS',
        group: 'GPS',
        tag: 'Coordinates',
        label: 'GPS Coordinates (Decimal)',
        value: formattedCoords,
        sensitive: { category: 'Location / GPS', severity: 'high' },
      });
    }
  }

  if (extras.headerPreview) {
    sections.documentAndOther.push({
      key: 'File:HexHeaderPreview',
      group: 'File',
      tag: 'HexHeaderPreview',
      label: 'Hex Header Preview (First 32 Bytes)',
      value: extras.headerPreview,
      sensitive: null,
    });
  }

  const hasCameraOrGps =
    sections.cameraExifGps.length > 0 ||
    privacyWarnings.some((w) => w.category === 'Location / GPS' || w.category === 'Device / Serial');

  const isPdf = fileType === 'PDF' || mimeType === 'application/pdf';
  const hasPdfMetadata = Object.keys(sanitizedMetadata).some((k) => k.startsWith('PDF:'));
  const capabilityInfo = getMetadataCapability(file || fileName, mimeType, fileType);
  const hasStrippableMetadata =
    privacyWarnings.length > 0 ||
    Object.keys(sanitizedMetadata).some((k) => {
      const { group } = splitExifToolKey(k);
      const g = group.toLowerCase();
      return !['file', 'system', 'exiftool', 'composite', 'jfif'].includes(g);
    });

  return {
    fileName,
    fileSize,
    fileType,
    mimeType,
    capability: capabilityInfo.label,
    capabilityInfo,
    sha256: extras.sha256 || null,
    headerPreview: extras.headerPreview || '',
    rawMetadata: sanitizedMetadata,
    privacyWarnings,
    hasPrivacyRisk: privacyWarnings.length > 0,
    hasGpsRisk: privacyWarnings.some((w) => w.category === 'Location / GPS'),
    hasCameraOrGps,
    isPdf,
    hasPdfMetadata,
    hasStrippableMetadata,
    warnings: Array.isArray(extras.warnings) ? extras.warnings : [],
    totalTagCount: allTags.length,
    sections,
    allTags,
  };
}

async function runParseMetadataWithRecovery(file, options = {}) {
  const parseFn = options.parseFn || parseMetadata;
  const baseOptions = {
    args: ['-json', '-G1', '-struct'],
    transform: (raw) => JSON.parse(raw),
  };
  if (options.fetch) {
    baseOptions.fetch = options.fetch;
  }

  const execute = () =>
    runExiftoolSerialized(async () => {
      let result;
      let warnings = [];
      try {
        result = await parseFn(file, baseOptions);
      } catch (err) {
        if (!options.parseFn) {
          await dispose().catch(() => {});
          const retryOptions = { ...baseOptions };
          if (!retryOptions.fetch && isRecoverableWasmError(err?.message)) {
            const fallbackFetch = createBrowserWasmFetch();
            if (fallbackFetch) retryOptions.fetch = fallbackFetch;
          }
          result = await parseFn(file, retryOptions);
        } else {
          throw err;
        }
      }

      if (
        result &&
        !result.success &&
        !options.parseFn &&
        isRecoverableWasmError(result.error)
      ) {
        await dispose().catch(() => {});
        const retryOptions = { ...baseOptions };
        if (!retryOptions.fetch) {
          const fallbackFetch = createBrowserWasmFetch();
          if (fallbackFetch) retryOptions.fetch = fallbackFetch;
        }
        result = await parseFn(file, retryOptions);
      }

      if (result && !result.success) {
        const stderrInfo = parseExiftoolStderr(result.error, result.exitCode);
        if (stderrInfo.isWarningOnly) {
          warnings = stderrInfo.warnings;
          result = await parseFn(file, {
            ...baseOptions,
            args: [...baseOptions.args, '-q', '-q'],
          });
        }
      }

      return { result, warnings };
    });

  return execute();
}

export async function inspectMetadataLocal(file, options = {}) {
  validateMetadataFile(file);

  // Pass browser File object directly without converting to ArrayBuffer/Uint8Array first
  const { result, warnings } = await runParseMetadataWithRecovery(file, options);

  if (!result || !result.success) {
    if (result?.error && isRecoverableWasmError(result.error)) {
      await dispose().catch(() => {});
    }
    throw new Error(
      result?.error || 'ExifTool WebAssembly could not parse metadata from this file.'
    );
  }

  const firstRecord = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!firstRecord || typeof firstRecord !== 'object') {
    throw new Error('No readable metadata structure was returned by ExifTool.');
  }

  const sanitized = sanitizeExiftoolMetadata(firstRecord, file.name || '');
  const extras = options.skipExtras ? {} : await computeSmallFileExtras(file);
  extras.warnings = warnings;
  return buildMetadataReport(sanitized, file, extras);
}

async function stripPdfFallbackLocal(file) {
  const bytes = await file.arrayBuffer();
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  pdfDoc.setTitle('');
  pdfDoc.setAuthor('');
  pdfDoc.setSubject('');
  pdfDoc.setKeywords([]);
  pdfDoc.setProducer('');
  pdfDoc.setCreator('');

  const infoRef = pdfDoc.context.trailerInfo.Info;
  if (infoRef) {
    pdfDoc.context.delete(infoRef);
    delete pdfDoc.context.trailerInfo.Info;
  }
  const metadataRef = pdfDoc.catalog.get(PDFName.of('Metadata'));
  if (metadataRef) {
    pdfDoc.context.delete(metadataRef);
    pdfDoc.catalog.delete(PDFName.of('Metadata'));
  }

  const cleanedBytes = await pdfDoc.save({ useObjectStreams: false });
  return new File([cleanedBytes], buildStrippedFilename(file.name || 'document.pdf'), {
    type: 'application/pdf',
    lastModified: Date.now(),
  });
}

async function runWriteMetadataWithRecovery(file, tags, writeOptions, options = {}) {
  const writeFn = options.writeFn || writeMetadata;
  return runExiftoolSerialized(async () => {
    let result;
    let writeError = null;
    try {
      result = await writeFn(file, tags, writeOptions);
    } catch (err) {
      writeError = err;
      if (!options.writeFn) {
        await dispose().catch(() => {});
        if (isRecoverableWasmError(err?.message)) {
          const retryOptions = { ...writeOptions };
          if (!retryOptions.fetch) {
            const fallbackFetch = createBrowserWasmFetch();
            if (fallbackFetch) retryOptions.fetch = fallbackFetch;
          }
          try {
            result = await writeFn(file, tags, retryOptions);
            writeError = null;
          } catch (retryErr) {
            writeError = retryErr;
          }
        }
      }
    }

    if (
      !writeError &&
      result &&
      !result.success &&
      !options.writeFn &&
      isRecoverableWasmError(result.error)
    ) {
      await dispose().catch(() => {});
      const retryOptions = { ...writeOptions };
      if (!retryOptions.fetch) {
        const fallbackFetch = createBrowserWasmFetch();
        if (fallbackFetch) retryOptions.fetch = fallbackFetch;
      }
      result = await writeFn(file, tags, retryOptions);
    }

    let warnings = [];
    if (!writeError && result && !result.success) {
      const stderrInfo = parseExiftoolStderr(result.error, result.exitCode);
      if (
        stderrInfo.isWarningOnly &&
        !/No writable tags set/i.test(result.error || '')
      ) {
        warnings = stderrInfo.warnings;
        result = await writeFn(
          file,
          tags,
          {
            ...writeOptions,
            args: [...(writeOptions.args || []), '-q', '-q'],
          }
        );
      }
    }

    return { result, writeError, warnings };
  });
}

export async function stripMetadataWithDetails(file, options = {}) {
  validateMetadataFile(file);

  const inspectOpts = {
    fetch: options.fetch,
    parseFn: options.parseFn,
    skipExtras: options.skipExtras,
  };

  let beforeReport = options.preReport || null;
  if (!beforeReport && options.verifyPreScan !== false) {
    try {
      beforeReport = await inspectMetadataLocal(file, inspectOpts);
    } catch {
      // Allow stripping to proceed if pre-scan fails on an edge-case container
      beforeReport = null;
    }
  }

  const capabilityInfo =
    beforeReport?.capabilityInfo ||
    getMetadataCapability(file, file?.type || '', beforeReport?.fileType || '');

  const shouldPreserveOrientation =
    options.preserveOrientation !== false &&
    needsOrientationPreservation(beforeReport?.rawMetadata);

  const writeOptions = {};
  if (options.fetch) {
    writeOptions.fetch = options.fetch;
  }
  if (Array.isArray(options.args) && options.args.length > 0) {
    writeOptions.args = [...options.args];
  }

  const isPdf =
    capabilityInfo.label === 'PDF Strip' ||
    file.type === 'application/pdf' ||
    /\.pdf$/i.test(file.name || '');

  let cleanedFile = null;
  let method = null;
  let result = null;
  let writeError = null;
  let writeWarnings = [];

  // For PDFs, use pdf-lib directly unless caller explicitly supplies writeFn or disables fallback
  const tryExiftoolFirst = !isPdf || Boolean(options.writeFn) || Boolean(options.disablePdfFallback);

  if (tryExiftoolFirst) {
    if (shouldPreserveOrientation) {
      const orientationWriteOptions = {
        ...writeOptions,
        args: [...(writeOptions.args || []), '-all=', '-tagsFromFile', '@', '-Orientation'],
      };
      ({ result, writeError, warnings: writeWarnings } = await runWriteMetadataWithRecovery(
        file,
        {},
        orientationWriteOptions,
        options
      ));

      // If Orientation could not be copied back in this container, retry plain -all=
      if (!result || !result.success) {
        ({ result, writeError, warnings: writeWarnings } = await runWriteMetadataWithRecovery(
          file,
          { all: '' },
          writeOptions,
          options
        ));
      }
    } else {
      ({ result, writeError, warnings: writeWarnings } = await runWriteMetadataWithRecovery(
        file,
        { all: '' },
        writeOptions,
        options
      ));
    }

    const outputBytes =
      result && result.success ? extractNonEmptyOutputBytes(result.data) : null;
    if (outputBytes) {
      const cleanName = buildStrippedFilename(file.name || 'file');
      cleanedFile = new File([outputBytes], cleanName, {
        type: file.type || 'application/octet-stream',
        lastModified: Date.now(),
      });
      method = 'exiftool-wasm';
    } else if (result && result.success) {
      writeError = new Error(
        'ExifTool WebAssembly returned an empty output buffer after stripping.'
      );
    } else if (!options.writeFn) {
      // Dispose ZeroPerl if a write attempt failed partway
      await runExiftoolSerialized(() => dispose().catch(() => {}));
    }
  }

  if (!cleanedFile && isPdf && !options.disablePdfFallback) {
    try {
      cleanedFile = await stripPdfFallbackLocal(file);
      method = 'pdf-lib-fallback';
    } catch (pdfErr) {
      const err = new Error(
        pdfErr?.message ||
          writeError?.message ||
          result?.error ||
          'Failed to strip PDF metadata locally.'
      );
      err.stripStatus = 'error';
      throw err;
    }
  }

  if (!cleanedFile || cleanedFile.size <= 0) {
    const reason =
      writeError?.message ||
      result?.error ||
      'ExifTool WebAssembly does not support writing/stripping metadata for this file format.';
    const err = new Error(reason);
    err.stripStatus = /can't (?:currently )?write|writing of .* not supported|not yet supported|can't load module|format error/i.test(
      reason
    )
      ? 'unsupported'
      : 'error';
    throw err;
  }

  let afterReport = null;
  if (options.verifyPostStrip !== false) {
    try {
      afterReport = await inspectMetadataLocal(cleanedFile, inspectOpts);
    } catch (verifyErr) {
      if (!options.writeFn || options.parseFn) {
        const err = new Error(
          verifyErr?.message ||
            'Failed to verify the stripped output file with ExifTool WebAssembly.'
        );
        err.stripStatus = 'error';
        throw err;
      }
      afterReport = null;
    }
  }

  const { removedTags, remainingTags } = computeRemovedAndRemainingTags(
    beforeReport,
    afterReport
  );

  const orientationPreserved = Boolean(
    shouldPreserveOrientation &&
      (afterReport ? hasOrientationTag(afterReport.rawMetadata) : true)
  );

  const warnings = mergeUniqueWarnings(
    beforeReport?.warnings,
    writeWarnings,
    afterReport?.warnings
  );

  return {
    file: cleanedFile,
    method,
    capability: capabilityInfo.label,
    capabilityInfo,
    orientationPreserved,
    warnings,
    beforeTagCount: beforeReport ? beforeReport.totalTagCount : null,
    afterTagCount: afterReport ? afterReport.totalTagCount : null,
    beforePrivacyWarningCount: beforeReport ? beforeReport.privacyWarnings.length : null,
    afterPrivacyWarningCount: afterReport ? afterReport.privacyWarnings.length : null,
    removedTags,
    remainingTags,
    beforeReport,
    afterReport,
  };
}

export async function stripMetadataLocal(file, options = {}) {
  const { file: cleanedFile } = await stripMetadataWithDetails(file, options);
  return cleanedFile;
}

export const inspectFileMetadata = inspectMetadataLocal;
export const removeFileMetadata = stripMetadataWithDetails;

export async function runBatchMetadataCheck(files, options = {}) {
  const fileList = Array.from(files || []);
  const results = [];

  for (let i = 0; i < fileList.length; i += 1) {
    const file = fileList[i];
    const initialCapability = getMetadataCapability(file);
    const item = {
      index: i,
      file,
      fileName: file?.name || `file-${i + 1}`,
      fileSize: typeof file?.size === 'number' ? file.size : 0,
      fileType: 'UNKNOWN',
      mimeType: file?.type || 'application/octet-stream',
      capability: initialCapability.label,
      capabilityInfo: initialCapability,
      tagCount: 0,
      privacyWarningCount: 0,
      hasGpsRisk: false,
      hasPrivacyRisk: false,
      inspectStatus: 'pending',
      stripStatus: options.checkStrip ? 'pending' : 'skipped',
      stripMethod: null,
      orientationPreserved: false,
      cleanedFile: null,
      postStripTagCount: null,
      postStripPrivacyCount: null,
      report: null,
      afterReport: null,
      warnings: [],
      error: null,
    };

    try {
      const report = await inspectMetadataLocal(file, options);
      item.fileType = report.fileType;
      item.mimeType = report.mimeType;
      item.capability = report.capability;
      item.capabilityInfo = report.capabilityInfo;
      item.tagCount = report.totalTagCount;
      item.privacyWarningCount = report.privacyWarnings.length;
      item.hasGpsRisk = report.hasGpsRisk;
      item.hasPrivacyRisk = report.hasPrivacyRisk;
      item.warnings = report.warnings || [];
      item.report = report;
      item.inspectStatus = 'ok';
    } catch (err) {
      item.inspectStatus = 'error';
      item.error = err?.message || 'Failed to inspect metadata.';
      if (options.checkStrip) {
        item.stripStatus = 'skipped';
      }
      results.push(item);
      options.onItemComplete?.(item, i, fileList.length);
      continue;
    }

    if (options.checkStrip) {
      try {
        const stripDetails = await stripMetadataWithDetails(file, {
          ...options,
          preReport: item.report,
        });
        item.cleanedFile = stripDetails.file;
        item.stripMethod = stripDetails.method;
        item.capability = stripDetails.capability;
        item.capabilityInfo = stripDetails.capabilityInfo;
        item.orientationPreserved = stripDetails.orientationPreserved;
        item.stripStatus =
          stripDetails.method === 'pdf-lib-fallback' ? 'fallback' : 'stripped';
        item.postStripTagCount = stripDetails.afterTagCount;
        item.postStripPrivacyCount = stripDetails.afterPrivacyWarningCount;
        item.removedTags = stripDetails.removedTags;
        item.remainingTags = stripDetails.remainingTags;
        item.warnings = mergeUniqueWarnings(item.warnings, stripDetails.warnings);
        item.afterReport = stripDetails.afterReport;
      } catch (err) {
        item.stripStatus = err?.stripStatus === 'unsupported' ? 'unsupported' : 'error';
        item.error = err?.message || 'Stripping unsupported for this format.';
      }
    }

    results.push(item);
    options.onItemComplete?.(item, i, fileList.length);
  }

  return results;
}
