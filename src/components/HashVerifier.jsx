import React, { useState, useRef } from 'react';
import {
  Fingerprint,
  Upload,
  FileCheck,
  Shield,
  Copy,
  Check,
  Send,
  Trash2,
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';

const formatBytes = (bytes, decimals = 2) => {
  if (!bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

export const bufferToHex = (buffer) => {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const computeBufferDigests = async (buffer, cryptoApi = window.crypto) => {
  const [sha256Buf, sha512Buf, sha1Buf] = await Promise.all([
    cryptoApi.subtle.digest('SHA-256', buffer),
    cryptoApi.subtle.digest('SHA-512', buffer),
    cryptoApi.subtle.digest('SHA-1', buffer),
  ]);
  return {
    sha256: bufferToHex(sha256Buf),
    sha512: bufferToHex(sha512Buf),
    sha1: bufferToHex(sha1Buf),
  };
};

export const verifyExpectedHash = (hashes, expectedHash) => {
  const normalizedExpected = String(expectedHash || '').trim().toLowerCase();
  if (!hashes || !normalizedExpected) return null;
  if (normalizedExpected === hashes.sha256) {
    return { matched: true, algo: 'SHA-256' };
  }
  if (normalizedExpected === hashes.sha512) {
    return { matched: true, algo: 'SHA-512' };
  }
  if (normalizedExpected === hashes.sha1) {
    return { matched: true, algo: 'SHA-1' };
  }
  return { matched: false };
};

function HashVerifier({ onSendToShare }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [hashes, setHashes] = useState(null); // { sha256, sha512, sha1 }
  const [expectedHash, setExpectedHash] = useState('');
  const [isHashing, setIsHashing] = useState(false);
  const [error, setError] = useState(null);
  const [copiedAlgo, setCopiedAlgo] = useState('');

  const fileInputRef = useRef(null);
  const requestIdRef = useRef(0);
  const webCryptoAvailable = Boolean(window.crypto && window.crypto.subtle);

  const computeHashes = async (file) => {
    if (!webCryptoAvailable) {
      setError('Web Crypto API is unavailable. Open this app on localhost or HTTPS.');
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsHashing(true);
    setError(null);
    setHashes(null);

    try {
      const buffer = await file.arrayBuffer();
      if (reqId !== requestIdRef.current) return;

      const digests = await computeBufferDigests(buffer);
      if (reqId !== requestIdRef.current) return;
      setHashes(digests);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err?.message || 'Failed to compute file hashes.');
    } finally {
      if (reqId === requestIdRef.current) {
        setIsHashing(false);
      }
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSelectedFile(file);
    computeHashes(file);
  };

  const handleClear = () => {
    requestIdRef.current += 1;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setSelectedFile(null);
    setHashes(null);
    setExpectedHash('');
    setError(null);
    setIsHashing(false);
  };

  const handleCopyHash = async (algo, value) => {
    if (!value || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedAlgo(algo);
      setTimeout(() => setCopiedAlgo(''), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const normalizedExpected = expectedHash.trim().toLowerCase();
  const verificationState = verifyExpectedHash(hashes, expectedHash);

  const buildHashSummary = () => {
    if (!selectedFile || !hashes) return '';
    const lines = [
      `Sync 7 File Hash Verification`,
      `File: ${selectedFile.name} (${formatBytes(selectedFile.size)})`,
      `SHA-256: ${hashes.sha256}`,
      `SHA-512: ${hashes.sha512}`,
      `SHA-1: ${hashes.sha1}`,
    ];
    if (verificationState) {
      lines.push(
        verificationState.matched
          ? `Verification: MATCH (${verificationState.algo})`
          : `Verification: MISMATCH (Expected: ${normalizedExpected})`
      );
    }
    return lines.join('\n');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 shadow-2xl">
        <div className="space-y-1">
          <div className="inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full text-xs font-semibold">
            <Shield className="h-3.5 w-3.5" />
            <span>100% Client-Side File Fingerprinting (Web Crypto API)</span>
          </div>
          <h2 className="text-2xl font-outfit font-extrabold text-white pt-1">
            Hash Verifier
          </h2>
          <p className="text-xs text-gray-400">
            Compute SHA-256, SHA-512, and SHA-1 checksums locally without uploading your file, compare against an expected hash, or look up on VirusTotal.
          </p>
        </div>
      </div>

      {!webCryptoAvailable && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs p-4 rounded-2xl flex items-start space-x-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Web Crypto API (`crypto.subtle`) requires a secure context (`localhost` or `HTTPS`).
          </span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* File Dropzone & Expected Hash */}
        <div className="lg:col-span-5 bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Select File to Hash</h3>
            {(selectedFile || expectedHash) && (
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

          <div className="relative h-40 border-2 border-dashed border-gray-800 hover:border-emerald-500/50 bg-gray-900/20 rounded-2xl flex flex-col items-center justify-center p-4 transition-colors">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            {selectedFile ? (
              <div className="text-center space-y-1.5">
                <FileCheck className="h-8 w-8 text-emerald-400 mx-auto" />
                <p className="text-xs text-white font-semibold truncate max-w-[220px]">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-gray-500">{formatBytes(selectedFile.size)}</p>
              </div>
            ) : (
              <div className="text-center space-y-1.5">
                <Upload className="h-8 w-8 text-gray-500 mx-auto" />
                <span className="text-xs text-gray-300 font-medium block">
                  Click or drop any file
                </span>
                <span className="text-[11px] text-gray-500 block">
                  Hashed locally in memory — never uploaded
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-300 block">
              Expected Hash (Optional — SHA-256 / SHA-512 / SHA-1)
            </label>
            <input
              type="text"
              value={expectedHash}
              onChange={(e) => setExpectedHash(e.target.value)}
              placeholder="Paste expected checksum to verify..."
              className="w-full bg-[#0b0f19] border border-gray-800 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white placeholder-gray-500 focus:border-emerald-500 outline-none transition"
            />

            {verificationState && (
              <div
                className={`p-3 rounded-xl border text-xs font-semibold flex items-center space-x-2 ${
                  verificationState.matched
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-red-500/10 border-red-500/30 text-red-400'
                }`}
              >
                {verificationState.matched ? (
                  <>
                    <CheckCircle className="h-4 w-4 shrink-0" />
                    <span>Match ({verificationState.algo})</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>Mismatch — does not match SHA-256, SHA-512, or SHA-1</span>
                  </>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl flex items-start space-x-2">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isHashing && (
            <div className="flex items-center justify-center space-x-2 text-xs text-emerald-400 py-2">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>Computing digests locally...</span>
            </div>
          )}
        </div>

        {/* Digest Results */}
        <div className="lg:col-span-7 bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-5 shadow-2xl min-h-[340px] flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                <span>Computed Digests</span>
              </h3>
              {hashes && (
                <a
                  href={`https://www.virustotal.com/gui/file/${hashes.sha256}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-lg transition"
                >
                  <span>Check on VirusTotal</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {isHashing && (
              <div className="h-52 flex flex-col items-center justify-center text-center text-emerald-400 text-xs space-y-2 border border-dashed border-emerald-500/30 bg-[#0b0f19]/50 rounded-2xl p-6">
                <RefreshCw className="h-8 w-8 animate-spin" />
                <p>Computing SHA-256, SHA-512, and SHA-1 digests locally...</p>
              </div>
            )}

            {!hashes && !isHashing && (
              <div className="h-52 flex flex-col items-center justify-center text-center text-gray-500 text-xs space-y-2 border border-dashed border-gray-800/80 rounded-2xl p-6">
                <Fingerprint className="h-8 w-8 text-gray-600" />
                <p>Select a file on the left to compute its SHA-256, SHA-512, and SHA-1 digests.</p>
              </div>
            )}

            {hashes && (
              <div className="space-y-3">
                {[
                  { id: 'SHA-256', val: hashes.sha256 },
                  { id: 'SHA-512', val: hashes.sha512 },
                  { id: 'SHA-1', val: hashes.sha1 },
                ].map(({ id, val }) => (
                  <div
                    key={id}
                    className="bg-[#0b0f19] border border-gray-800 rounded-2xl p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-400">{id}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyHash(id, val)}
                        className="bg-gray-800 hover:bg-gray-700 text-gray-200 py-1 px-2.5 rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition"
                      >
                        {copiedAlgo === id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] font-mono text-gray-300 break-all select-all">
                      {val}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {hashes && onSendToShare && (
            <button
              type="button"
              onClick={() => onSendToShare(buildHashSummary())}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
            >
              <Send className="h-4 w-4" />
              <span>Send Hash Summary to PIN Share</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default HashVerifier;
