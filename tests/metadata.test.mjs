import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import esbuild from 'esbuild';
import { dispose as disposeExiftoolWasm } from '@colorhythm/exiftool-wasm';
import { PDFDocument } from 'pdf-lib';
import {
  formatBytes,
  formatJfifVersion,
  formatResolutionUnit,
  formatGpsCoordinates,
  buildStrippedFilename,
} from '../src/utils/metadataNormalizer.js';
import {
  MAX_METADATA_FILE_SIZE_BYTES,
  validateMetadataFile,
  sanitizeExiftoolMetadata,
  detectPrivacyWarnings,
  getMetadataCapability,
  hasOrientationTag,
  parseExiftoolStderr,
  inspectMetadataLocal,
  inspectFileMetadata,
  stripMetadataLocal,
  stripMetadataWithDetails,
  removeFileMetadata,
} from '../src/utils/exiftoolService.js';
import { writeMetadata } from '@colorhythm/exiftool-wasm';

// Enable ZeroPerl browser-style fetch branch in Node on Windows (avoids /C:/ leading slash bug)
globalThis.importScripts = globalThis.importScripts || (() => {});
const WASM_PATH = path.resolve(
  'node_modules/@colorhythm/exiftool-wasm/dist/esm/zeroperl-nrhse5vr.wasm'
);
async function nodeWasmFetch() {
  const bytes = await fs.readFile(WASM_PATH);
  return new Response(bytes, { headers: { 'content-type': 'application/wasm' } });
}

function buildValidJpegWithExifAndGps() {
  const pushU16 = (arr, v) => arr.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32 = (arr, v) =>
    arr.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);

  const app0Payload = [
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, // 1.01
    0x01, // inches
    0x00, 0x48,
    0x00, 0x48,
    0x00, 0x00,
  ];
  const app0 = [0xff, 0xe0, 0x00, app0Payload.length + 2, ...app0Payload];

  const tiff = [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
  const entries = [
    { tag: 0x010f, type: 2, count: 6, str: 'Canon\0' },
    { tag: 0x0128, type: 3, count: 1, inline: 2 },
    { tag: 0x8825, type: 4, count: 1, isGpsPtr: true },
  ];

  const ifd0Size = 2 + entries.length * 12 + 4;
  let dataOffset = 8 + ifd0Size;
  const extraBytes = [];

  pushU16(tiff, entries.length);
  for (const e of entries) {
    pushU16(tiff, e.tag);
    pushU16(tiff, e.type);
    pushU32(tiff, e.count);
    if (e.str) {
      pushU32(tiff, dataOffset);
      for (const ch of e.str) extraBytes.push(ch.charCodeAt(0));
      if (extraBytes.length % 2 === 1) extraBytes.push(0);
      dataOffset = 8 + ifd0Size + extraBytes.length;
    } else if (e.isGpsPtr) {
      pushU32(tiff, dataOffset);
    } else {
      pushU32(tiff, e.inline);
    }
  }
  pushU32(tiff, 0);
  tiff.push(...extraBytes);

  const gpsOffset = tiff.length;
  const gpsIfdSize = 2 + 4 * 12 + 4;
  const latValOffset = gpsOffset + gpsIfdSize;
  const lonValOffset = latValOffset + 24;

  pushU16(tiff, 4);
  pushU16(tiff, 0x0001); pushU16(tiff, 2); pushU32(tiff, 2); tiff.push(0x4e, 0, 0, 0);
  pushU16(tiff, 0x0002); pushU16(tiff, 5); pushU32(tiff, 3); pushU32(tiff, latValOffset);
  pushU16(tiff, 0x0003); pushU16(tiff, 2); pushU32(tiff, 2); tiff.push(0x45, 0, 0, 0);
  pushU16(tiff, 0x0004); pushU16(tiff, 5); pushU32(tiff, 3); pushU32(tiff, lonValOffset);
  pushU32(tiff, 0);

  pushU32(tiff, 23); pushU32(tiff, 1);
  pushU32(tiff, 2); pushU32(tiff, 1);
  pushU32(tiff, 0); pushU32(tiff, 1);

  pushU32(tiff, 72); pushU32(tiff, 1);
  pushU32(tiff, 35); pushU32(tiff, 1);
  pushU32(tiff, 0); pushU32(tiff, 1);

  const app1Payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const app1 = [
    0xff,
    0xe1,
    ((app1Payload.length + 2) >> 8) & 0xff,
    (app1Payload.length + 2) & 0xff,
    ...app1Payload,
  ];

  // Valid 1x1 JPEG baseline body so ExifTool writeMetadata succeeds cleanly
  const body = [
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x09,
    0xff, 0xc4, 0x00, 0x14, 0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0xd2, 0xcf, 0x20,
    0xff, 0xd9,
  ];

  return new Uint8Array([0xff, 0xd8, ...app0, ...app1, ...body]);
}

test('normalizer helpers format JFIF, ResolutionUnit, GPS, sizes, and filenames cleanly', () => {
  assert.equal(formatJfifVersion(257), '1.01');
  assert.equal(formatJfifVersion(0x0102), '1.02');
  assert.equal(formatResolutionUnit(0), 'None');
  assert.equal(formatResolutionUnit(1), 'inches');
  assert.equal(formatResolutionUnit(2), 'centimeters');
  assert.equal(
    formatGpsCoordinates({ latitude: 23.033333, longitude: 72.583333 }),
    '23.033333° N, 72.583333° E (23.033333, 72.583333)'
  );
  assert.equal(buildStrippedFilename('photo.avif'), 'photo_stripped.avif');
  assert.equal(buildStrippedFilename('photo_stripped.jpg'), 'photo_stripped.jpg');
  assert.equal(formatBytes(0), '0 Bytes');
  assert.equal(formatBytes(1536), '1.5 KB');
});

test('validateMetadataFile enforces non-empty and 250 MB size cap', () => {
  assert.throws(() => validateMetadataFile(null), /valid file/);
  assert.throws(() => validateMetadataFile({ name: 'empty.png', size: 0 }), /0 bytes/);
  assert.throws(
    () =>
      validateMetadataFile({
        name: 'huge.mov',
        size: MAX_METADATA_FILE_SIZE_BYTES + 1,
      }),
    /250 MB/
  );
  assert.doesNotThrow(() =>
    validateMetadataFile({ name: 'ok.heic', size: MAX_METADATA_FILE_SIZE_BYTES })
  );
});

test('sanitizeExiftoolMetadata strips internal path fields and sets File:FileName from file.name', () => {
  const sanitized = sanitizeExiftoolMetadata(
    {
      SourceFile: '/virtual_tmp_path/secret.jpg',
      'File:Directory': '/tmp/internal',
      'System:Directory': '/',
      'System:FileName': 'wrong.jpg',
      'File:FileType': 'JPEG',
      'IFD0:Make': 'Sony',
    },
    'real-user-name.jpg'
  );

  assert.equal('SourceFile' in sanitized, false);
  assert.equal('File:Directory' in sanitized, false);
  assert.equal('System:Directory' in sanitized, false);
  assert.equal('System:FileName' in sanitized, false);
  assert.equal(sanitized['File:FileName'], 'real-user-name.jpg');
  assert.equal(sanitized['IFD0:Make'], 'Sony');
});

test('detectPrivacyWarnings flags GPS, Make/Model/Serial, and Author/Creator/Software tags', () => {
  const warnings = detectPrivacyWarnings({
    'ExifTool:ExifToolVersion': 13.65,
    'File:FileName': 'sample.jpg',
    'GPS:GPSLatitude': 37.7749,
    'GPS:GPSLongitude': -122.4194,
    'IFD0:Make': 'Apple',
    'IFD0:Model': 'iPhone 15 Pro',
    'ExifIFD:SerialNumber': 'SN-998877',
    'XMP:Author': 'Jane Doe',
    'PDF:Creator': 'Adobe Acrobat',
    'IFD0:Software': 'Photoshop 25.0',
    'PNG:ImageWidth': 800,
  });

  const keys = warnings.map((w) => w.key);
  assert.ok(keys.includes('GPS:GPSLatitude'));
  assert.ok(keys.includes('GPS:GPSLongitude'));
  assert.ok(keys.includes('IFD0:Make'));
  assert.ok(keys.includes('IFD0:Model'));
  assert.ok(keys.includes('ExifIFD:SerialNumber'));
  assert.ok(keys.includes('XMP:Author'));
  assert.ok(keys.includes('PDF:Creator'));
  assert.ok(keys.includes('IFD0:Software'));
  assert.equal(keys.includes('PNG:ImageWidth'), false);
  assert.equal(warnings.find((w) => w.key === 'GPS:GPSLatitude')?.severity, 'high');
});

test('inspectMetadataLocal passes File object directly and uses exact ExifTool args', async () => {
  const fakeFile = new File(['hello'], 'clip.avif', { type: 'image/avif' });
  let receivedInput = null;
  let receivedOptions = null;

  const report = await inspectMetadataLocal(fakeFile, {
    skipExtras: true,
    parseFn: async (input, opts) => {
      receivedInput = input;
      receivedOptions = opts;
      return {
        success: true,
        exitCode: 0,
        data: opts.transform(
          JSON.stringify([
            {
              SourceFile: '/clip.avif',
              'File:Directory': '/hidden',
              'File:FileType': 'AVIF',
              'File:MIMEType': 'image/avif',
              'QuickTime:ImageWidth': 1280,
              'QuickTime:ImageHeight': 720,
              'XMP:Creator': 'CameraApp',
            },
          ])
        ),
      };
    },
  });

  assert.strictEqual(receivedInput, fakeFile);
  assert.deepEqual(receivedOptions.args, ['-json', '-G1', '-struct']);
  assert.equal(typeof receivedOptions.transform, 'function');
  assert.equal('SourceFile' in report.rawMetadata, false);
  assert.equal('File:Directory' in report.rawMetadata, false);
  assert.equal(report.rawMetadata['File:FileName'], 'clip.avif');
  assert.equal(report.hasPrivacyRisk, true);
});

test('real @colorhythm/exiftool-wasm inspects and strips EXIF + GPS from JPEG in browser File mode', async () => {
  const dirtyBytes = buildValidJpegWithExifAndGps();
  const originalFile = new File([dirtyBytes], 'vacation.jpg', { type: 'image/jpeg' });

  const dirtyReport = await inspectMetadataLocal(originalFile, { fetch: nodeWasmFetch });
  assert.equal(dirtyReport.fileType, 'JPEG');
  assert.equal(dirtyReport.rawMetadata['IFD0:Make'], 'Canon');
  assert.ok(dirtyReport.rawMetadata['GPS:GPSLatitude']);
  assert.equal(dirtyReport.hasGpsRisk, true);
  assert.equal(dirtyReport.hasPrivacyRisk, true);

  const cleanedFile = await stripMetadataLocal(originalFile, { fetch: nodeWasmFetch });
  assert.ok(cleanedFile instanceof File);
  assert.equal(cleanedFile.name, 'vacation_stripped.jpg');
  // Original File size/bytes remain untouched
  assert.equal(originalFile.size, dirtyBytes.length);

  const cleanReport = await inspectMetadataLocal(cleanedFile, { fetch: nodeWasmFetch });
  assert.equal(cleanReport.rawMetadata['IFD0:Make'], undefined);
  assert.equal(cleanReport.rawMetadata['GPS:GPSLatitude'], undefined);
  assert.equal(cleanReport.hasGpsRisk, false);
  assert.equal(cleanReport.hasPrivacyRisk, false);
});

test('real @colorhythm/exiftool-wasm inspects PDF and strips identifying PDF metadata', async () => {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([300, 400]);
  pdfDoc.setTitle('Confidential Audit');
  pdfDoc.setAuthor('Alice');
  pdfDoc.setCreator('Sync7');
  const dirtyBytes = await pdfDoc.save();
  const pdfFile = new File([dirtyBytes], 'audit.pdf', { type: 'application/pdf' });

  const dirtyReport = await inspectMetadataLocal(pdfFile, { fetch: nodeWasmFetch });
  assert.equal(dirtyReport.isPdf, true);
  assert.equal(dirtyReport.rawMetadata['PDF:Title'], 'Confidential Audit');
  assert.equal(dirtyReport.rawMetadata['PDF:Author'], 'Alice');
  assert.equal(dirtyReport.hasPrivacyRisk, true);

  const cleanedPdf = await stripMetadataLocal(pdfFile, { fetch: nodeWasmFetch });
  assert.equal(cleanedPdf.name, 'audit_stripped.pdf');

  const cleanReport = await inspectMetadataLocal(cleanedPdf, { fetch: nodeWasmFetch });
  assert.equal(cleanReport.rawMetadata['PDF:Title'], undefined);
  assert.equal(cleanReport.rawMetadata['PDF:Author'], undefined);
  assert.equal(cleanReport.hasPrivacyRisk, false);
});

test('getMetadataCapability classifies Full Strip, PDF Strip, and Inspect-only extensions accurately', () => {
  assert.equal(getMetadataCapability('photo.jpg').label, 'Full Strip');
  assert.equal(getMetadataCapability('portrait.HEIC').label, 'Full Strip');
  assert.equal(getMetadataCapability('clip.mp4').label, 'Full Strip');
  assert.equal(getMetadataCapability('report.PDF').label, 'PDF Strip');
  assert.equal(getMetadataCapability('audio.wav').label, 'Inspect-only');
  assert.equal(getMetadataCapability('notes.docx').label, 'Inspect-only');
  assert.equal(getMetadataCapability('readme.txt').canStrip, false);
});

test('stripMetadataWithDetails preserves Orientation tag on portrait JPEG and returns before/after counts', async () => {
  const dirtyBytes = buildValidJpegWithExifAndGps();
  const baseFile = new File([dirtyBytes], 'portrait.jpg', { type: 'image/jpeg' });

  const withOrientRes = await writeMetadata(
    baseFile,
    { 'IFD0:Orientation': 6 },
    { args: ['-n'], fetch: nodeWasmFetch }
  );
  assert.equal(withOrientRes.success, true);

  const portraitFile = new File([withOrientRes.data], 'portrait.jpg', {
    type: 'image/jpeg',
  });

  const details = await stripMetadataWithDetails(portraitFile, {
    fetch: nodeWasmFetch,
  });

  assert.equal(details.method, 'exiftool-wasm');
  assert.equal(details.capability, 'Full Strip');
  assert.equal(details.orientationPreserved, true);
  assert.ok(details.beforeTagCount > details.afterTagCount);
  assert.ok(details.beforePrivacyWarningCount > 0);
  assert.equal(details.afterPrivacyWarningCount, 0);
  assert.equal(details.afterReport.rawMetadata['IFD0:Make'], undefined);
  assert.equal(details.afterReport.rawMetadata['GPS:GPSLatitude'], undefined);
  assert.equal(details.afterReport.rawMetadata['IFD0:Orientation'], 'Rotate 90 CW');
  assert.equal(hasOrientationTag(details.afterReport.rawMetadata), true);
});

test('stripMetadataWithDetails returns PDF Strip capability and before/after counts for PDFs', async () => {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([200, 300]);
  pdfDoc.setTitle('Secret Plan');
  pdfDoc.setAuthor('Bob');
  const pdfFile = new File([await pdfDoc.save()], 'plan.pdf', {
    type: 'application/pdf',
  });

  const details = await stripMetadataWithDetails(pdfFile, { fetch: nodeWasmFetch });
  assert.equal(details.method, 'pdf-lib-fallback');
  assert.equal(details.capability, 'PDF Strip');
  assert.equal(details.orientationPreserved, false);
  assert.ok(details.beforePrivacyWarningCount >= 2);
  assert.equal(details.afterPrivacyWarningCount, 0);
  assert.ok(details.beforeTagCount > details.afterTagCount);
});

test('removeFileMetadata removes real EXIF, GPS, Author, XMP, and IPTC tags leaving 0 sensitive tags on re-inspect', async () => {
  const baseBytes = await fs.readFile(path.resolve('tests/fixtures/sample_exif.jpg'));
  const richWrite = await writeMetadata(
    new File([baseBytes], 'author_gps_sample.jpg', { type: 'image/jpeg' }),
    {
      'IFD0:Make': 'Sony',
      'IFD0:Model': 'A7 IV',
      'IFD0:Artist': 'Jane Doe',
      'IFD0:Copyright': 'Copyright Jane Doe',
      'IFD0:Orientation': 1,
      'ExifIFD:UserComment': 'Private note',
      'ExifIFD:SerialNumber': 'SN-991122',
      'XMP:Creator': 'Jane Doe',
      'IPTC:By-line': 'Jane Doe',
      'GPS:GPSLatitude': 37.7749,
      'GPS:GPSLongitude': -122.4194,
    },
    { args: ['-n'], fetch: nodeWasmFetch }
  );
  assert.equal(richWrite.success, true);

  const originalFile = new File([richWrite.data], 'author_gps_sample.jpg', {
    type: 'image/jpeg',
  });
  const before = await inspectFileMetadata(originalFile, { fetch: nodeWasmFetch });
  assert.equal(before.rawMetadata['IFD0:Make'], 'Sony');
  assert.equal(before.rawMetadata['IFD0:Artist'], 'Jane Doe');
  assert.deepEqual(before.rawMetadata['XMP-dc:Creator'], ['Jane Doe']);
  assert.equal(before.rawMetadata['IPTC:By-line'], 'Jane Doe');
  assert.ok(before.rawMetadata['GPS:GPSLatitude']);
  assert.ok(before.privacyWarnings.length > 0);

  const details = await removeFileMetadata(originalFile, { fetch: nodeWasmFetch });
  assert.notStrictEqual(details.file, originalFile);
  assert.ok(details.file.size > 0 && details.file.size < originalFile.size);
  assert.equal(details.afterPrivacyWarningCount, 0);

  const removedKeys = new Set(details.removedTags.map((t) => t.key));
  assert.ok(removedKeys.has('IFD0:Make'));
  assert.ok(removedKeys.has('IFD0:Artist'));
  assert.ok(removedKeys.has('GPS:GPSLatitude'));
  assert.ok(removedKeys.has('XMP-dc:Creator'));
  assert.ok(removedKeys.has('IPTC:By-line'));

  // Re-inspect the stripped output bytes directly to confirm 0 EXIF/GPS/Author/XMP/IPTC tags
  const reinspected = await inspectFileMetadata(details.file, { fetch: nodeWasmFetch });
  const remainingKeys = Object.keys(reinspected.rawMetadata);
  assert.equal(reinspected.privacyWarnings.length, 0);
  assert.equal(
    remainingKeys.some((k) => /^(IFD0|ExifIFD|GPS|XMP|IPTC|MakerNotes):/i.test(k)),
    false,
    `Expected zero EXIF/GPS/Author/XMP/IPTC tags, found: ${remainingKeys.join(', ')}`
  );
  assert.ok(details.remainingTags.some((t) => t.key === 'File:ImageWidth'));
});

test('parseExiftoolStderr separates non-fatal warnings from fatal errors and strips virtual paths', () => {
  const warnOnly = parseExiftoolStderr(
    'Warning: ICC_Profile deleted. Image colors may be affected - /with_icc.jpg\n',
    0
  );
  assert.equal(warnOnly.isWarningOnly, true);
  assert.equal(warnOnly.hasFatalError, false);
  assert.deepEqual(warnOnly.warnings, [
    'Warning: ICC_Profile deleted. Image colors may be affected',
  ]);

  const fatal = parseExiftoolStderr(
    "Warning: [minor] Minor issue - /file.wav\nError: Can't currently write RIFF WAVE files - /file.wav",
    1
  );
  assert.equal(fatal.isWarningOnly, false);
  assert.equal(fatal.hasFatalError, true);
  assert.equal(fatal.errors.length, 1);
});

test('removeFileMetadata handles real ICC_Profile deletion warning non-fatally and strips EXIF/GPS', async () => {
  const baseBytes = await fs.readFile(path.resolve('tests/fixtures/sample_exif.jpg'));
  const iccBody = Buffer.alloc(132);
  iccBody[3] = 132;
  iccBody.write('acsp', 36, 'ascii');
  const app2Payload = Buffer.concat([Buffer.from('ICC_PROFILE\0\x01\x01', 'latin1'), iccBody]);
  const app2Segment = Buffer.concat([
    Buffer.from([0xff, 0xe2, ((app2Payload.length + 2) >> 8) & 0xff, (app2Payload.length + 2) & 0xff]),
    app2Payload,
  ]);
  const jpegWithIcc = Buffer.concat([baseBytes.subarray(0, 2), app2Segment, baseBytes.subarray(2)]);
  const iccFile = new File([jpegWithIcc], 'icc_photo.jpg', { type: 'image/jpeg' });

  const details = await removeFileMetadata(iccFile, { fetch: nodeWasmFetch });
  assert.ok(details.file instanceof File);
  assert.ok(details.file.size > 0);
  assert.equal(details.afterPrivacyWarningCount, 0);
  assert.ok(
    details.warnings.some((w) => /ICC_Profile deleted/i.test(w)),
    `Expected ICC_Profile warning, got: ${JSON.stringify(details.warnings)}`
  );
  assert.equal(details.afterReport.rawMetadata['IFD0:Make'], undefined);
  assert.equal(details.afterReport.rawMetadata['GPS:GPSLatitude'], undefined);
});

test('inspectMetadataLocal retries with -q -q on warning-only stderr and throws on fatal errors', async () => {
  const sampleFile = new File([new Uint8Array([1, 2, 3])], 'warn.jpg', { type: 'image/jpeg' });
  let calls = 0;
  const report = await inspectMetadataLocal(sampleFile, {
    skipExtras: true,
    parseFn: async (_f, opts) => {
      calls += 1;
      if (calls === 1) {
        return {
          success: false,
          exitCode: 0,
          error: 'Warning: [minor] Unrecognized MakerNotes - /warn.jpg',
        };
      }
      assert.ok(opts.args.includes('-q'));
      return {
        success: true,
        exitCode: 0,
        data: [{ 'File:FileType': 'JPEG', 'File:MIMEType': 'image/jpeg' }],
      };
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(report.warnings, ['Warning: [minor] Unrecognized MakerNotes']);

  await assert.rejects(
    () =>
      inspectMetadataLocal(sampleFile, {
        skipExtras: true,
        parseFn: async () => ({
          success: false,
          exitCode: 1,
          error: 'Error: Corrupted file header - /warn.jpg',
        }),
      }),
    /Corrupted file header/
  );
});

const CACHE_DIR = path.resolve('node_modules/.cache/sync7-meta-test');
let cachedModulePromise = null;

async function loadMetadataToolModule() {
  if (!cachedModulePromise) {
    cachedModulePromise = (async () => {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      const outFile = path.join(CACHE_DIR, 'MetadataTool.mjs');
      await esbuild.build({
        entryPoints: ['src/components/MetadataTool.jsx'],
        outfile: outFile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
      });
      return import(pathToFileURL(outFile).href);
    })();
  }
  return cachedModulePromise;
}

test.after(async () => {
  await disposeExiftoolWasm().catch(() => {});
  await fs.rm(CACHE_DIR, { recursive: true, force: true });
});

test('MetadataReportView renders loading state, privacy alert, plain-text XSS safety, and empty states', async () => {
  const { MetadataReportView } = await loadMetadataToolModule();

  const loadingHtml = renderToStaticMarkup(
    React.createElement(MetadataReportView, { isProcessing: true })
  );
  assert.match(loadingHtml, /Running ExifTool WebAssembly locally/);

  const xssPayload = '<img src=x onerror=alert(1)>';
  const riskyResult = {
    fileName: 'xss.jpg',
    hasPrivacyRisk: true,
    hasGpsRisk: true,
    hasCameraOrGps: true,
    isPdf: false,
    hasPdfMetadata: false,
    totalTagCount: 3,
    privacyWarnings: [
      { key: 'GPS:GPSLatitude', value: '23.0333 N', category: 'Location / GPS', severity: 'high' },
      { key: 'IFD0:Software', value: xssPayload, category: 'Author / Software', severity: 'medium' },
    ],
    sections: {
      fileSummary: [{ key: 'File:FileName', label: 'File Name', value: 'xss.jpg', sensitive: null }],
      mediaProperties: [{ key: 'JFIF:JFIFVersion', label: 'JFIF · JFIF Version', value: '1.01', sensitive: null }],
      cameraExifGps: [
        {
          key: 'IFD0:Software',
          label: 'IFD0 · Software',
          value: xssPayload,
          sensitive: { category: 'Author / Software', severity: 'medium' },
        },
      ],
      documentAndOther: [],
    },
  };

  const reportHtml = renderToStaticMarkup(
    React.createElement(MetadataReportView, {
      metadataResult: riskyResult,
      isProcessing: false,
      filterText: '',
      onDownloadJson: () => {},
    })
  );

  assert.match(reportHtml, /High Privacy Risk/);
  assert.match(reportHtml, /Export JSON Report/);
  assert.match(reportHtml, /Search metadata tags/);
  assert.match(reportHtml, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(reportHtml, /<img src=x onerror=alert\(1\)>/);

  const cleanResult = {
    fileName: 'clean.png',
    hasPrivacyRisk: false,
    hasGpsRisk: false,
    hasCameraOrGps: false,
    isPdf: false,
    hasPdfMetadata: false,
    totalTagCount: 1,
    privacyWarnings: [],
    sections: {
      fileSummary: [{ key: 'File:FileName', label: 'File Name', value: 'clean.png', sensitive: null }],
      mediaProperties: [],
      cameraExifGps: [],
      documentAndOther: [],
    },
  };

  const cleanHtml = renderToStaticMarkup(
    React.createElement(MetadataReportView, { metadataResult: cleanResult, isProcessing: false })
  );
  assert.match(cleanHtml, /No high-risk privacy tags detected/);
  assert.match(cleanHtml, /No camera EXIF, IFD0, MakerNotes, or GPS location tags detected/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(MetadataReportView, {
      metadataResult: { totalTagCount: 0, privacyWarnings: [] },
      isProcessing: false,
    })
  );
  assert.match(emptyHtml, /No embedded metadata tags were detected/);
});

test('MetadataActionControls renders action buttons, error banners, stripped confirmation, and PIN Share', async () => {
  const {
    MetadataActionControls,
    triggerBlobDownload,
    buildCleanedDownloadName,
    buildCleanedFileForShare,
  } = await loadMetadataToolModule();

  assert.equal(buildCleanedDownloadName('photo.jpg'), 'cleaned_photo.jpg');
  assert.equal(buildCleanedDownloadName('cleaned_photo.jpg'), 'cleaned_photo.jpg');

  const strippedBatchFile = new File(['clean-bytes'], 'photo_stripped.jpg', {
    type: 'image/jpeg',
  });
  const sharedFile = buildCleanedFileForShare(strippedBatchFile, 'photo.jpg');
  assert.ok(sharedFile instanceof File);
  assert.equal(sharedFile.name, 'cleaned_photo.jpg');
  assert.equal(await sharedFile.text(), 'clean-bytes');

  const html = renderToStaticMarkup(
    React.createElement(MetadataActionControls, {
      selectedFile: { name: 'doc.pdf', size: 4096 },
      isProcessing: false,
      isStripping: false,
      metadataResult: { rawMetadata: {} },
      cleanedFile: { name: 'cleaned_doc.pdf', size: 2048 },
      cleanedDownloadUrl: 'blob:cleaned-doc-url',
      stripSummary: {
        beforeTagCount: 15,
        afterTagCount: 4,
        beforePrivacyWarningCount: 3,
        afterPrivacyWarningCount: 0,
        beforeSha256: 'aaaa1111',
        afterSha256: 'bbbb2222',
        removedTags: [{ key: 'PDF:Author' }, { key: 'PDF:Title' }],
        remainingTags: [{ key: 'File:FileType' }],
        warnings: ['Warning: ICC_Profile deleted. Image colors may be affected'],
        method: 'pdf-lib-fallback',
        orientationPreserved: false,
      },
      downloadedNotice: true,
      onSendToShare: () => {},
    })
  );

  assert.match(html, /Show meta data/);
  assert.match(html, /Download JSON/);
  assert.match(html, /Remove meta data/);
  assert.match(html, /Reset/);
  assert.match(html, /Metadata Stripped &amp; Downloaded/);
  assert.match(html, /href="blob:cleaned-doc-url"/);
  assert.match(html, /download="cleaned_doc\.pdf"/);
  assert.match(html, /Download cleaned_doc\.pdf/);
  assert.match(html, /Before: 15 → After: 4/);
  assert.match(html, /Before: 3 → After: 0/);
  assert.match(html, /Before SHA-256 \(Original\)/);
  assert.match(html, /aaaa1111/);
  assert.match(html, /After SHA-256 \(Cleaned Output\)/);
  assert.match(html, /bbbb2222/);
  assert.match(html, /Removed Tags \(2\)/);
  assert.match(html, /PDF:Author/);
  assert.match(html, /Remaining Structural Tags \(1\)/);
  assert.match(html, /File:FileType/);
  assert.match(html, /Inspect Stripped/);
  assert.match(html, /Send Cleaned File to PIN Share/);
  assert.match(html, /aria-label="ExifTool warnings"/);
  assert.match(html, /ExifTool Non-Fatal Warning/);
  assert.match(html, /Warning: ICC_Profile deleted\. Image colors may be affected/);
  assert.doesNotMatch(html, /Inspection \/ Strip Error/);

  const inspectOnlyHtml = renderToStaticMarkup(
    React.createElement(MetadataActionControls, {
      selectedFile: { name: 'notes.docx', size: 1024 },
      isProcessing: false,
      isStripping: false,
    })
  );
  assert.match(inspectOnlyHtml, /Inspect-only/);
  assert.match(inspectOnlyHtml, /metadata removal disabled/);
  assert.match(inspectOnlyHtml, /<button[^>]*disabled=""[^>]*>.*Remove meta data<\/button>/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(MetadataActionControls, {
      selectedFile: { name: 'huge.bin', size: 10 },
      isProcessing: false,
      isStripping: false,
      error: 'Exceeds the 250 MB browser limit.',
    })
  );
  assert.match(errorHtml, /role="alert"/);
  assert.match(errorHtml, /250 MB/);

  const createdLinks = [];
  const res = triggerBlobDownload(new Blob(['{}'], { type: 'application/json' }), 'test_metadata.json', {
    urlApi: { createObjectURL: () => 'blob:test-json', revokeObjectURL: () => {} },
    doc: {
      createElement: () => {
        const el = { href: '', download: '', click() {} };
        createdLinks.push(el);
        return el;
      },
      body: { appendChild() {}, removeChild() {} },
    },
    onScheduleRevoke: () => {},
  });
  assert.equal(res.filename, 'test_metadata.json');
  assert.equal(createdLinks[0].download, 'test_metadata.json');
});

test('multi-file MetadataTool renders multiple file input and BatchMetadataSummaryTable', async () => {
  const { default: MetadataTool, BatchMetadataSummaryTable } = await loadMetadataToolModule();

  const rootHtml = renderToStaticMarkup(React.createElement(MetadataTool, { initialMode: 'viewer' }));
  assert.match(rootHtml, /type="file"[^>]*multiple/);
  assert.match(rootHtml, /Show meta data/);
  assert.match(rootHtml, /Remove meta data/);

  const removerHtml = renderToStaticMarkup(React.createElement(MetadataTool, { initialMode: 'remover' }));
  assert.match(removerHtml, /Remove meta data/);

  const tableHtml = renderToStaticMarkup(
    React.createElement(BatchMetadataSummaryTable, {
      batchItems: [
        {
          fileName: 'sample_exif.jpg',
          fileSize: 847,
          fileType: 'JPEG',
          mimeType: 'image/jpeg',
          tagCount: 27,
          privacyWarningCount: 10,
          hasGpsRisk: true,
          inspectStatus: 'ok',
          stripStatus: 'stripped',
        },
        {
          fileName: 'sample_meta.pdf',
          fileSize: 637,
          fileType: 'PDF',
          mimeType: 'application/pdf',
          tagCount: 13,
          privacyWarningCount: 3,
          hasGpsRisk: false,
          inspectStatus: 'ok',
          stripStatus: 'fallback',
        },
        {
          fileName: 'sample_doc.docx',
          fileSize: 978,
          fileType: 'ZIP',
          mimeType: 'application/zip',
          tagCount: 13,
          privacyWarningCount: 0,
          hasGpsRisk: false,
          inspectStatus: 'ok',
          stripStatus: 'unsupported',
        },
      ],
      activeIndex: 0,
      onSelectItem: () => {},
      onStripAll: () => {},
      onDownloadBatchJson: () => {},
    })
  );

  assert.match(tableHtml, /Batch Inspection Queue \(3 files\)/);
  assert.match(tableHtml, /sample_exif\.jpg/);
  assert.match(tableHtml, /10 warnings/);
  assert.match(tableHtml, /Stripped \(WASM\)/);
  assert.match(tableHtml, /Stripped \(PDF fallback\)/);
  assert.match(tableHtml, /Read-only \/ Unsupported/);
});

test('batch check inspects multi-format fixtures and verifies strip/unsupported behavior cleanly', async () => {
  const { runFixtureBatchCheck } = await import('./batchCheck.mjs');
  const results = await runFixtureBatchCheck(path.resolve('tests/fixtures'));

  assert.ok(results.length >= 9);
  const byName = Object.fromEntries(results.map((r) => [r.fileName, r]));

  for (const name of Object.keys(byName)) {
    assert.equal(byName[name].inspectStatus, 'ok', `Expected ok inspection for ${name}`);
    assert.ok(byName[name].tagCount > 0, `Expected parsed tags for ${name}`);
  }

  for (const imgName of [
    'sample_exif.jpg',
    'sample_meta.avif',
    'sample_meta.png',
    'sample_meta.webp',
  ]) {
    assert.equal(byName[imgName].stripStatus, 'stripped', `Expected WASM strip for ${imgName}`);
    assert.equal(byName[imgName].postStripPrivacyCount, 0);
  }

  assert.equal(byName['sample_meta.pdf'].stripStatus, 'fallback');
  assert.equal(byName['sample_meta.pdf'].postStripPrivacyCount, 0);
  assert.equal(byName['sample_audio.wav'].stripStatus, 'unsupported');
  assert.equal(byName['sample_doc.docx'].stripStatus, 'unsupported');
});
