/**
 * Client-side metadata formatting and normalization utilities for Sync 7.
 * Organizes raw exifr / pdf-lib / backend JSON metadata into structured sections.
 */

export const formatBytes = (bytes, decimals = 2) => {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes))) return '0 Bytes';
  const num = Number(bytes);
  if (num === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(num) / Math.log(k));
  return `${parseFloat((num / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

export const formatJfifVersion = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const major = (value >> 8) & 0xff;
    const minor = value & 0xff;
    return `${major}.${String(minor).padStart(2, '0')}`;
  }
  if (Array.isArray(value) && value.length >= 2) {
    return `${value[0]}.${String(value[1]).padStart(2, '0')}`;
  }
  const str = String(value).trim();
  if (/^0x[0-9a-f]+$/i.test(str)) {
    const parsed = parseInt(str, 16);
    const major = (parsed >> 8) & 0xff;
    const minor = parsed & 0xff;
    return `${major}.${String(minor).padStart(2, '0')}`;
  }
  if (/^\d{3,4}$/.test(str)) {
    const num = parseInt(str, 10);
    if (num >= 256) {
      return `${(num >> 8) & 0xff}.${String(num & 0xff).padStart(2, '0')}`;
    }
  }
  return str;
};

export const formatResolutionUnit = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'none' || lower === '0') return 'None';
    if (lower === 'inches' || lower === 'inch' || lower === 'in' || lower === '1') return 'inches';
    if (lower === 'cm' || lower === 'centimeter' || lower === 'centimeters' || lower === '2') {
      return 'centimeters';
    }
    return value;
  }
  const map = {
    0: 'None',
    1: 'inches',
    2: 'centimeters',
    3: 'centimeters',
  };
  return map[Number(value)] ?? String(value);
};

const dmsToDecimal = (dms, ref) => {
  if (!Array.isArray(dms) || dms.length < 3) return null;
  const dec = Number(dms[0]) + Number(dms[1]) / 60 + Number(dms[2]) / 3600;
  if (Number.isNaN(dec)) return null;
  const negative = ref === 'S' || ref === 'W';
  return negative ? -Math.abs(dec) : Math.abs(dec);
};

export const formatGpsCoordinates = (raw = {}) => {
  const lat =
    typeof raw.latitude === 'number'
      ? raw.latitude
      : dmsToDecimal(raw.GPSLatitude, raw.GPSLatitudeRef);
  const lon =
    typeof raw.longitude === 'number'
      ? raw.longitude
      : dmsToDecimal(raw.GPSLongitude, raw.GPSLongitudeRef);

  if (typeof lat !== 'number' || typeof lon !== 'number' || Number.isNaN(lat) || Number.isNaN(lon)) {
    return null;
  }

  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(6)}° ${latDir}, ${Math.abs(lon).toFixed(6)}° ${lonDir} (${lat.toFixed(6)}, ${lon.toFixed(6)})`;
};

export const formatHexHeaderPreview = (uint8Array, maxBytes = 48) => {
  if (!uint8Array || uint8Array.length === 0) return '';
  const slice = uint8Array.slice(0, maxBytes);
  const lines = [];
  for (let offset = 0; offset < slice.length; offset += 16) {
    const chunk = slice.slice(offset, offset + 16);
    const hexParts = Array.from(chunk, (b) => b.toString(16).padStart(2, '0').toUpperCase());
    const ascii = Array.from(chunk, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
    const addr = offset.toString(16).padStart(4, '0').toUpperCase();
    lines.push(`${addr}: ${hexParts.join(' ').padEnd(47, ' ')}  |${ascii}|`);
  }
  return lines.join('\n');
};

export const formatRawValue = (value) => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.join(', ');
  if (value instanceof Uint8Array) return `[Binary ${value.length} bytes]`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

export const buildStrippedFilename = (originalName, targetExtension) => {
  const safeName = originalName || 'file';
  const lastDot = safeName.lastIndexOf('.');
  const rawBase = lastDot > 0 ? safeName.slice(0, lastDot) : safeName;
  const origExt = lastDot > 0 ? safeName.slice(lastDot + 1) : '';
  const cleanBase = rawBase.replace(/(?:_stripped|_clean)+$/i, '');
  const ext = targetExtension || origExt;
  return ext ? `${cleanBase}_stripped.${ext}` : `${cleanBase}_stripped`;
};

const MEDIA_KEYS = new Set([
  'ImageWidth',
  'ImageHeight',
  'ExifImageWidth',
  'ExifImageHeight',
  'PixelXDimension',
  'PixelYDimension',
  'ColorSpace',
  'BitDepth',
  'BitsPerSample',
  'SamplesPerPixel',
  'ColorType',
  'Compression',
  'EncodingProcess',
  'JFIFVersion',
  'XResolution',
  'YResolution',
  'ResolutionUnit',
  'ThumbnailWidth',
  'ThumbnailHeight',
  'ThumbnailLength',
  'ThumbnailOffset',
]);

const GPS_KEYS = new Set([
  'latitude',
  'longitude',
  'GPSLatitude',
  'GPSLatitudeRef',
  'GPSLongitude',
  'GPSLongitudeRef',
  'GPSAltitude',
  'GPSAltitudeRef',
  'GPSTimeStamp',
  'GPSDateStamp',
  'GPSProcessingMethod',
]);

const SKIP_ZERO_THUMBNAIL_KEYS = new Set([
  'ThumbnailWidth',
  'ThumbnailHeight',
  'ThumbnailLength',
]);

/**
 * Normalize raw metadata into 4 structured sections matching Sync 7 UI cards.
 */
export const normalizeMetadataSections = ({
  fileInfo,
  rawMedia = {},
  rawExif = {},
  rawPdf = null,
  headerHex = '',
}) => {
  const fileSummary = [
    { label: 'FileName', value: fileInfo.fileName },
    {
      label: 'FileSize',
      value: `${formatBytes(fileInfo.fileSize)} (${Number(fileInfo.fileSize || 0).toLocaleString()} bytes)`,
    },
    { label: 'FileType', value: fileInfo.fileType || 'Unknown' },
    { label: 'MIMEType', value: fileInfo.mimeType || 'application/octet-stream' },
    ...(fileInfo.checksum ? [{ label: 'Checksum (SHA-256)', value: fileInfo.checksum }] : []),
  ];

  // Build Image / Media Properties
  const mediaProps = [];
  const width =
    rawMedia.ImageWidth ??
    rawExif.ImageWidth ??
    rawExif.ExifImageWidth ??
    rawExif.PixelXDimension ??
    null;
  const height =
    rawMedia.ImageHeight ??
    rawExif.ImageHeight ??
    rawExif.ExifImageHeight ??
    rawExif.PixelYDimension ??
    null;

  if (width && height) {
    mediaProps.push({ label: 'ImageWidth', value: `${width} px` });
    mediaProps.push({ label: 'ImageHeight', value: `${height} px` });
    mediaProps.push({ label: 'ImageSize', value: `${width} × ${height}` });
    const mp = ((Number(width) * Number(height)) / 1_000_000).toFixed(2);
    mediaProps.push({ label: 'Megapixels', value: `${mp} MP` });
  }

  const seenMedia = new Set(['ImageWidth', 'ImageHeight', 'ExifImageWidth', 'ExifImageHeight', 'PixelXDimension', 'PixelYDimension']);

  Object.entries(rawExif).forEach(([key, val]) => {
    if (!MEDIA_KEYS.has(key) || seenMedia.has(key)) return;
    if (SKIP_ZERO_THUMBNAIL_KEYS.has(key) && Number(val) === 0) {
      return;
    }

    let formatted = formatRawValue(val);
    if (key === 'JFIFVersion') {
      formatted = formatJfifVersion(val);
    } else if (key === 'ResolutionUnit') {
      formatted = formatResolutionUnit(val);
    }

    if (formatted !== null && formatted !== '') {
      seenMedia.add(key);
      mediaProps.push({ label: key, value: formatted });
    }
  });

  if (
    Number(rawExif.ThumbnailWidth) === 0 &&
    Number(rawExif.ThumbnailHeight) === 0 &&
    (rawExif.ThumbnailWidth !== undefined || rawExif.ThumbnailHeight !== undefined)
  ) {
    mediaProps.push({ label: 'EmbeddedThumbnail', value: 'None (no embedded thumbnail)' });
  }

  // Build Camera / EXIF & GPS Tags
  const cameraAndGps = [];
  const formattedGps = formatGpsCoordinates(rawExif);
  if (formattedGps) {
    cameraAndGps.push({ label: 'GPSCoordinates', value: formattedGps });
  }

  Object.entries(rawExif).forEach(([key, val]) => {
    if (MEDIA_KEYS.has(key) || SKIP_ZERO_THUMBNAIL_KEYS.has(key)) return;
    if (key === 'latitude' || key === 'longitude') return;
    if (GPS_KEYS.has(key) && formattedGps && (key === 'GPSLatitude' || key === 'GPSLongitude')) {
      return;
    }
    const formatted = formatRawValue(val);
    if (formatted !== '') {
      cameraAndGps.push({ label: key, value: formatted });
    }
  });

  // Build Header / PDF Info
  const pdfInfo = [];
  if (rawPdf) {
    Object.entries(rawPdf).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== false) {
        pdfInfo.push({ label: key, value: formatRawValue(val) });
      }
    });
  }

  return {
    fileSummary,
    mediaProps,
    cameraAndGps,
    pdfInfo,
    headerHex,
    hasGps: Boolean(formattedGps || rawExif.GPSLatitude !== undefined),
    totalTagCount: mediaProps.length + cameraAndGps.length + pdfInfo.length,
  };
};
