import fs from 'node:fs/promises';
import path from 'node:path';
import { dispose as disposeExiftoolWasm } from '@colorhythm/exiftool-wasm';
import { formatBytes } from '../src/utils/metadataNormalizer.js';
import { runBatchMetadataCheck } from '../src/utils/exiftoolService.js';

globalThis.importScripts = globalThis.importScripts || (() => {});

const WASM_PATH = path.resolve(
  'node_modules/@colorhythm/exiftool-wasm/dist/esm/zeroperl-nrhse5vr.wasm'
);

async function nodeWasmFetch() {
  const bytes = await fs.readFile(WASM_PATH);
  return new Response(bytes, { headers: { 'content-type': 'application/wasm' } });
}

const MIME_BY_EXT = {
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export async function runFixtureBatchCheck(fixtureDir = path.resolve('tests/fixtures')) {
  const entries = (await fs.readdir(fixtureDir, { withFileTypes: true }))
    .filter((d) => d.isFile())
    .sort((a, b) => a.name.localeCompare(b.name));

  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(fixtureDir, entry.name);
      const data = await fs.readFile(fullPath);
      const ext = path.extname(entry.name).toLowerCase();
      return new File([data], entry.name, {
        type: MIME_BY_EXT[ext] || 'application/octet-stream',
      });
    })
  );

  const results = await runBatchMetadataCheck(files, {
    fetch: nodeWasmFetch,
    checkStrip: true,
    verifyPostStrip: true,
  });

  await disposeExiftoolWasm().catch(() => {});
  return results;
}

if (import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href) {
  const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('tests/fixtures');
  const rows = await runFixtureBatchCheck(targetDir);

  console.log(`\nSync 7 Batch Metadata & Strip Check (${rows.length} files from ${targetDir})\n`);
  console.table(
    rows.map((r) => ({
      File: r.fileName,
      Size: formatBytes(r.fileSize),
      Type: `${r.fileType} (${r.mimeType})`,
      Tags: r.tagCount,
      PrivacyWarnings: r.privacyWarningCount,
      StripStatus:
        r.stripStatus === 'stripped'
          ? `stripped (${r.stripMethod})`
          : r.stripStatus === 'fallback'
          ? `fallback (${r.stripMethod})`
          : `${r.stripStatus}${r.error ? `: ${r.error.split('\n')[0].slice(0, 60)}` : ''}`,
      PostStripWarnings: r.postStripPrivacyCount ?? '-',
    }))
  );
}
