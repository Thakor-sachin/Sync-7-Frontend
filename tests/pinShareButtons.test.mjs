import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import esbuild from 'esbuild';

const CACHE_DIR = path.resolve('node_modules/.cache/sync7-app-test');
let appModulePromise = null;

async function loadAppModule() {
  if (!appModulePromise) {
    appModulePromise = (async () => {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      await esbuild.build({
        entryPoints: [path.join('src', 'App.jsx')],
        outfile: path.join(CACHE_DIR, 'App.mjs'),
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
      });
      return import(pathToFileURL(path.join(CACHE_DIR, 'App.mjs')).href);
    })();
  }
  return appModulePromise;
}

test.after(async () => {
  await fs.rm(CACHE_DIR, { recursive: true, force: true });
});

test('PIN Share Generate 4-Digit PIN, Retrieve Content, 4-digit boxes, and nav tabs render cleanly', async () => {
  const {
    default: App,
    ELECTRIC_BLUE_ACTIVE_CLASSES,
    PURPLE_CTA_CLASSES,
    getPinActionButtonClasses,
  } = await loadAppModule();

  assert.match(ELECTRIC_BLUE_ACTIVE_CLASSES, /bg-\[#2563eb\]/);
  assert.match(ELECTRIC_BLUE_ACTIVE_CLASSES, /hover:bg-\[#3b82f6\]/);
  assert.match(ELECTRIC_BLUE_ACTIVE_CLASSES, /text-\[#ffffff\]/);
  assert.match(ELECTRIC_BLUE_ACTIVE_CLASSES, /rounded-xl/);
  assert.match(ELECTRIC_BLUE_ACTIVE_CLASSES, /duration-200/);

  assert.match(PURPLE_CTA_CLASSES, /bg-\[#7c3aed\]/);
  assert.match(PURPLE_CTA_CLASSES, /hover:bg-\[#6d28d9\]/);

  const activeClasses = getPinActionButtonClasses(true);
  assert.ok(activeClasses.includes('bg-[#2563eb]'));
  assert.ok(activeClasses.includes('hover:bg-[#3b82f6]'));
  assert.ok(activeClasses.includes('text-[#ffffff]'));
  assert.ok(activeClasses.includes('duration-200'));
  assert.equal(activeClasses.includes('disabled:bg-'), false);

  const inactiveClasses = getPinActionButtonClasses(false);
  assert.ok(inactiveClasses.includes('bg-[#7c3aed]'));
  assert.ok(inactiveClasses.includes('disabled:bg-[#7c3aed]/40'));
  assert.equal(inactiveClasses.includes('bg-[#2563eb]'), false);

  const html = renderToStaticMarkup(React.createElement(App));
  assert.match(html, /Show metadata/);
  assert.match(html, /Remove metadata/);
  assert.match(html, /Text Encrypt\/Decrypt/);
  assert.match(html, /IOC Defanger/);
  assert.match(html, /Payload Decoder/);
  assert.match(html, /Hash Verification/);
  assert.match(html, /Database/);
  assert.match(html, /Temporary Storage/);
  assert.match(html, /id="pin-digit-0"/);
  assert.match(html, /id="pin-digit-1"/);
  assert.match(html, /id="pin-digit-2"/);
  assert.match(html, /id="pin-digit-3"/);
  assert.match(html, /<button[^>]*type="submit"[^>]*data-active="false"[^>]*>[\s\S]*?Generate 4-Digit PIN[\s\S]*?<\/button>/);
  assert.match(html, /<button[^>]*type="submit"[^>]*data-active="false"[^>]*>[\s\S]*?Retrieve Content[\s\S]*?<\/button>/);
});
