import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import esbuild from 'esbuild';

// Ensure browser globals (`window.crypto`) exist cleanly for component SSR & Web Crypto tests
globalThis.window = globalThis.window || globalThis;
if (!globalThis.window.crypto) {
  globalThis.window.crypto = webcrypto;
}

const CACHE_DIR = path.resolve('node_modules/.cache/sync7-cyber-test');
let modulesPromise = null;

async function loadCyberToolModules() {
  if (!modulesPromise) {
    modulesPromise = (async () => {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      const entries = [
        'TextEncryptor.jsx',
        'IocDefanger.jsx',
        'PayloadDecoder.jsx',
        'HashVerifier.jsx',
      ];
      await esbuild.build({
        entryPoints: entries.map((f) => path.join('src/components', f)),
        outdir: CACHE_DIR,
        outExtension: { '.js': '.mjs' },
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
      });
      const [encryptor, defanger, decoder, verifier] = await Promise.all(
        ['TextEncryptor.mjs', 'IocDefanger.mjs', 'PayloadDecoder.mjs', 'HashVerifier.mjs'].map(
          (f) => import(pathToFileURL(path.join(CACHE_DIR, f)).href)
        )
      );
      return { encryptor, defanger, decoder, verifier };
    })();
  }
  return modulesPromise;
}

test.after(async () => {
  await fs.rm(CACHE_DIR, { recursive: true, force: true });
});

function toBase64Url(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

test('TextEncryptor encrypts with PBKDF2-SHA256 + AES-256-GCM, decrypts, and rejects wrong keys', async () => {
  const { encryptor } = await loadCyberToolModules();
  const {
    PBKDF2_ITERATIONS,
    encryptTextLocal,
    decryptTextLocal,
    generateRandomPassphrase,
    fromBase64,
    default: TextEncryptor,
  } = encryptor;

  const secretText = 'Top secret Sync 7 key 🔐 line2';
  const passphrase = 'correct-horse-battery-staple';

  const payload = await encryptTextLocal(secretText, passphrase, webcrypto);
  assert.equal(payload.sync7_encrypted, true);
  assert.equal(payload.alg, 'AES-256-GCM');
  assert.equal(payload.kdf, 'PBKDF2-SHA256');
  assert.equal(payload.iterations, PBKDF2_ITERATIONS);
  assert.ok(payload.salt);
  assert.ok(payload.iv);
  assert.ok(payload.ciphertext);
  assert.equal(fromBase64(payload.salt).byteLength, 16);
  assert.equal(fromBase64(payload.iv).byteLength, 12);
  assert.equal(JSON.stringify(payload).includes(secretText), false);

  // Separate encryption produces fresh salt, IV, and ciphertext
  const payload2 = await encryptTextLocal(secretText, passphrase, webcrypto);
  assert.notEqual(payload2.salt, payload.salt);
  assert.notEqual(payload2.iv, payload.iv);
  assert.notEqual(payload2.ciphertext, payload.ciphertext);

  // Correct passphrase recovers exact plaintext
  const recovered = await decryptTextLocal(JSON.stringify(payload), passphrase, webcrypto);
  assert.equal(recovered, secretText);
  assert.equal(await decryptTextLocal(JSON.stringify(payload2), passphrase, webcrypto), secretText);

  // Generate Strong Passphrase helper
  const gen1 = generateRandomPassphrase(16, webcrypto);
  const gen2 = generateRandomPassphrase(16, webcrypto);
  assert.equal(gen1.length, 16);
  assert.equal(gen2.length, 16);
  assert.notEqual(gen1, gen2);
  const roundTripGen = await encryptTextLocal(secretText, gen1, webcrypto);
  assert.equal(await decryptTextLocal(JSON.stringify(roundTripGen), gen1, webcrypto), secretText);

  // Empty plaintext & empty passphrase validation
  await assert.rejects(() => encryptTextLocal('', passphrase, webcrypto), /Plaintext cannot be empty/);
  await assert.rejects(() => encryptTextLocal('   ', passphrase, webcrypto), /Plaintext cannot be empty/);
  await assert.rejects(() => encryptTextLocal(secretText, '', webcrypto), /Passphrase cannot be empty/);
  await assert.rejects(() => decryptTextLocal(JSON.stringify(payload), '', webcrypto), /Passphrase cannot be empty/);

  // Wrong passphrase fails cleanly
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify(payload), 'wrong-passphrase', webcrypto),
    /incorrect passphrase or tampered ciphertext/
  );

  // Tampered ciphertext & corrupted salt/iv/alg/kdf fail cleanly
  const tampered = { ...payload, ciphertext: 'AAAA' + payload.ciphertext.slice(4) };
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify(tampered), passphrase, webcrypto),
    /incorrect passphrase or tampered ciphertext|Invalid encrypted payload/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ ...payload, iv: 'AA==' }), passphrase, webcrypto),
    /corrupted salt, IV, or ciphertext/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ ...payload, salt: '!!!bad-b64!!!' }), passphrase, webcrypto),
    /malformed base64/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ ...payload, alg: 'AES-128-CBC' }), passphrase, webcrypto),
    /Unsupported encryption algorithm/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ ...payload, kdf: 'SCRYPT' }), passphrase, webcrypto),
    /Unsupported key derivation function/
  );

  // Malformed JSON / missing fields / invalid iterations
  await assert.rejects(
    () => decryptTextLocal('{bad-json', passphrase, webcrypto),
    /valid Sync 7 encrypted JSON/
  );
  await assert.rejects(
    () => decryptTextLocal('[]', passphrase, webcrypto),
    /valid Sync 7 encrypted JSON/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ salt: 'aa' }), passphrase, webcrypto),
    /Missing required fields/
  );
  await assert.rejects(
    () => decryptTextLocal(JSON.stringify({ ...payload, iterations: 10 }), passphrase, webcrypto),
    /Invalid KDF iteration count/
  );

  const html = renderToStaticMarkup(
    React.createElement(TextEncryptor, {
      initialPayload: JSON.stringify(payload),
      requestKey: 1,
      onSendToShare: () => {},
    })
  );
  assert.match(html, /Text Encrypt\/Decrypt/);
  assert.match(html, /Generate Strong Passphrase/);
  assert.match(html, /Encrypt Locally/);
  assert.match(html, /Decrypt/);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
});

test('IocDefanger defangs, refangs, and extracts deduplicated IOCs accurately', async () => {
  const { defanger } = await loadCyberToolModules();
  const { defangText, refangText, extractIocs, copyTextWithFallback, default: IocDefanger } = defanger;

  assert.equal(defangText('https://evil.com/login'), 'hxxps://evil[.]com/login');
  assert.equal(defangText('http://192.168.1.50/a.exe'), 'hxxp://192[.]168[.]1[.]50/a[.]exe');
  assert.equal(defangText('admin@bad.org'), 'admin[@]bad[.]org');
  // Idempotent on already-defanged dots/@ and preserves trailing sentence punctuation / @mentions
  assert.equal(defangText('hxxps://evil[.]com'), 'hxxps://evil[.]com');
  assert.equal(
    defangText('Alert from https://evil.com/login. Ping @channel or soc@bad.org.'),
    'Alert from hxxps://evil[.]com/login. Ping @channel or soc[@]bad[.]org.'
  );
  assert.equal(defangText(''), '');
  assert.equal(defangText(null), '');

  assert.equal(
    refangText('hxxps[:]//evil[.]com:8443/path?a=1 & admin[@]bad[.]org'),
    'https://evil.com:8443/path?a=1 & admin@bad.org'
  );
  assert.equal(refangText('hxxp://sub[dot]domain(.)org admin[at]test(.)io'), 'http://sub.domain.org admin@test.io');
  assert.equal(
    refangText('hxxps[://]evil[.]com/a & hxxp[s]://login(.)bad[.]org & hxxp(:)//x[.]io'),
    'https://evil.com/a & https://login.bad.org & http://x.io'
  );
  assert.equal(refangText(''), '');

  const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const sha1 = 'a9993e364706816aba3e25717850c26c9cd0d89d';
  const md5 = '900150983cd24fb0d6963f7d28e17f72';
  const rawLog = `
    Alert from hxxps[:]//c2[.]attacker[.]net/beacon?id=1 and HTTPS://C2.ATTACKER.NET/beacon?id=1.
    Source IP: 203.0.113.45 (invalid 999.999.1.1, 256.1.1.1, 1.2.3.4.5, 999.192.168.1.50 ignored), contact: soc[@]target[.]org & SOC@TARGET.ORG.
    Hashes: ${sha256.toUpperCase()} ${sha1} ${md5} ${md5}
  `;

  const extracted = extractIocs(rawLog);
  assert.deepEqual(extracted.urls, ['https://c2.attacker.net/beacon?id=1']);
  assert.deepEqual(extracted.ipv4s, ['203.0.113.45']);
  assert.deepEqual(extracted.emails, ['soc@target.org']);
  assert.deepEqual(extracted.hashes, [sha256, sha1, md5]);
  assert.deepEqual(extractIocs('   '), { urls: [], ipv4s: [], emails: [], hashes: [] });
  assert.deepEqual(extractIocs('No indicators here, just plain log text.'), {
    urls: [],
    ipv4s: [],
    emails: [],
    hashes: [],
  });

  // Version-like 4-part strings and balanced vs unbalanced URL parentheses
  const edgeLog = `
    Build v1.2.3.4 deployed alongside v2.0.1 and host 192.0.2.55.
    Ref: https://example.com/doc_(v1) and https://example.com/doc_(v2).
    Markdown [click](https://evil.com/md) and (https://evil.com/wrapped.)
  `;
  const edgeExtracted = extractIocs(edgeLog);
  assert.deepEqual(edgeExtracted.ipv4s, ['192.0.2.55']);
  assert.deepEqual(edgeExtracted.urls, [
    'https://example.com/doc_(v1)',
    'https://example.com/doc_(v2)',
    'https://evil.com/md',
    'https://evil.com/wrapped',
  ]);

  // Copy handler helper: Clipboard API success, DOM execCommand fallback, and visible error rejection
  let clipboardWritten = '';
  const okDirect = await copyTextWithFallback('ioc-line', {
    nav: {
      clipboard: {
        writeText: async (txt) => {
          clipboardWritten = txt;
        },
      },
    },
    doc: null,
  });
  assert.equal(okDirect, true);
  assert.equal(clipboardWritten, 'ioc-line');

  const appended = [];
  const removed = [];
  const fakeTextarea = {
    value: '',
    style: {},
    setAttribute() {},
    focus() {},
    select() {},
    setSelectionRange() {},
  };
  const fakeDoc = {
    createElement: (tag) => {
      assert.equal(tag, 'textarea');
      return fakeTextarea;
    },
    body: {
      appendChild: (el) => appended.push(el),
      removeChild: (el) => removed.push(el),
    },
    execCommand: (cmd) => {
      assert.equal(cmd, 'copy');
      return true;
    },
  };
  const okFallback = await copyTextWithFallback('fallback-text', {
    nav: {
      clipboard: {
        writeText: async () => {
          throw new Error('NotAllowedError');
        },
      },
    },
    doc: fakeDoc,
  });
  assert.equal(okFallback, true);
  assert.equal(fakeTextarea.value, 'fallback-text');
  assert.equal(appended.length, 1);
  assert.equal(removed.length, 1);

  await assert.rejects(
    () =>
      copyTextWithFallback('fail-text', {
        nav: {
          clipboard: {
            writeText: async () => {
              throw new Error('NotAllowedError');
            },
          },
        },
        doc: {
          ...fakeDoc,
          execCommand: () => false,
        },
      }),
    /Could not copy to clipboard automatically/
  );

  const html = renderToStaticMarkup(React.createElement(IocDefanger, { onSendToShare: () => {} }));
  assert.match(html, /IOC Defanger/);
  assert.match(html, /Defang/);
  assert.match(html, /Refang/);
  assert.match(html, /Extract IOCs/);
});

test('PayloadDecoder handles Base64, PowerShell UTF-16LE, recursive URL, Hex, and JWT inspection', async () => {
  const { decoder } = await loadCyberToolModules();
  const {
    decodeBase64Utf8,
    decodePowerShellBase64,
    decodeUrlRecursive,
    decodeHexToText,
    inspectJwt,
    default: PayloadDecoder,
  } = decoder;

  // Base64 (standard, URL-safe, unpadded, UTF-8)
  const sampleB64 = Buffer.from('Sync 7 Alert 🚀', 'utf8').toString('base64');
  assert.equal(decodeBase64Utf8(sampleB64), 'Sync 7 Alert 🚀');
  assert.equal(decodeBase64Utf8('SGVsbG8'), 'Hello');
  assert.throws(() => decodeBase64Utf8('!!!not-base64!!!'), /Malformed Base64/);
  assert.throws(
    () => decodeBase64Utf8(Buffer.from([0xff, 0xfe, 0xfd]).toString('base64')),
    /not valid UTF-8/
  );

  // PowerShell UTF-16LE
  const psCmd = 'Write-Host "Sync7"';
  const psB64 = Buffer.from(psCmd, 'utf16le').toString('base64');
  assert.equal(decodePowerShellBase64(`powershell.exe -NoP -EncodedCommand ${psB64}`), psCmd);
  assert.equal(decodePowerShellBase64(`pwsh -enc ${psB64}`), psCmd);
  assert.equal(decodePowerShellBase64(psB64), psCmd);
  assert.throws(() => decodePowerShellBase64('QQ=='), /even byte length/);

  // Recursive URL decoding
  const tripleEncoded = encodeURIComponent(encodeURIComponent('https://evil.com/?q=hello world'));
  const urlRes = decodeUrlRecursive(tripleEncoded);
  assert.equal(urlRes.decoded, 'https://evil.com/?q=hello world');
  assert.equal(urlRes.passes, 2);
  assert.throws(() => decodeUrlRecursive('%E0%A4%A'), /Malformed URL-encoded/);

  // Hex decoding
  assert.equal(decodeHexToText('48:65:6c:6c:6f 0x20 \\x57\\x6f\\x72\\x6c\\x64'), 'Hello World');
  assert.throws(() => decodeHexToText('486Z'), /non-hexadecimal/);
  assert.throws(() => decodeHexToText('abc'), /even number/);

  // JWT Inspector (valid, expired, no-exp, malformed)
  const nowSec = Math.floor(Date.now() / 1000);
  const validJwt = `${toBase64Url({ alg: 'HS256', typ: 'JWT' })}.${toBase64Url({
    sub: 'user-1',
    iat: nowSec - 60,
    exp: nowSec + 3600,
  })}.sigpart`;
  const validInspect = inspectJwt(`Bearer ${validJwt}`);
  assert.equal(validInspect.meta.status, 'valid');
  assert.match(validInspect.formattedText, /"sub": "user-1"/);

  const expiredJwt = `${toBase64Url({ alg: 'HS256' })}.${toBase64Url({
    sub: 'old',
    exp: nowSec - 300,
  })}.sig`;
  assert.equal(inspectJwt(expiredJwt).meta.status, 'expired');

  const noExpJwt = `${toBase64Url({ alg: 'none' })}.${toBase64Url({ sub: 'anon' })}.sig`;
  assert.equal(inspectJwt(noExpJwt).meta.status, 'no-exp');
  assert.throws(() => inspectJwt('only.two'), /3 dot-separated segments/);

  const html = renderToStaticMarkup(React.createElement(PayloadDecoder, { onSendToShare: () => {} }));
  assert.match(html, /Payload Decoder/);
  assert.match(html, /PowerShell UTF-16LE/);
  assert.match(html, /JWT Inspector/);
});

test('HashVerifier computes exact SHA-256, SHA-512, SHA-1 digests and verifies match/mismatch', async () => {
  const { verifier } = await loadCyberToolModules();
  const { computeBufferDigests, verifyExpectedHash, default: HashVerifier } = verifier;

  const abcBytes = new TextEncoder().encode('abc');
  const digests = await computeBufferDigests(abcBytes.buffer, webcrypto);

  // NIST standard digests for "abc"
  assert.equal(
    digests.sha256,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(
    digests.sha512,
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
  );
  assert.equal(digests.sha1, 'a9993e364706816aba3e25717850c26c9cd0d89d');

  // Case-insensitive + whitespace-trimmed matching
  assert.deepEqual(verifyExpectedHash(digests, `  ${digests.sha256.toUpperCase()}  `), {
    matched: true,
    algo: 'SHA-256',
  });
  assert.deepEqual(verifyExpectedHash(digests, digests.sha512), {
    matched: true,
    algo: 'SHA-512',
  });
  assert.deepEqual(verifyExpectedHash(digests, digests.sha1), {
    matched: true,
    algo: 'SHA-1',
  });
  assert.deepEqual(verifyExpectedHash(digests, '0000deadbeef'), {
    matched: false,
  });
  assert.equal(verifyExpectedHash(digests, '   '), null);

  const html = renderToStaticMarkup(React.createElement(HashVerifier, { onSendToShare: () => {} }));
  assert.match(html, /Hash Verifier/);
  assert.match(html, /Computed Digests/);
});
