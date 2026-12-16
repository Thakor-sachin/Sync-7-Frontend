import React, { useState } from 'react';
import {
  Binary,
  Shield,
  Copy,
  Check,
  Send,
  Trash2,
  XCircle,
  Clock,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';

const normalizeBase64 = (raw) => {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!cleaned) throw new Error('Input is empty.');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new Error('Malformed Base64 characters or invalid padding detected.');
  }
  const remainder = cleaned.length % 4;
  if (remainder === 1) {
    throw new Error('Invalid Base64 string length.');
  }
  if (cleaned.includes('=') && remainder !== 0) {
    throw new Error('Invalid Base64 padding length.');
  }
  return remainder === 0 ? cleaned : cleaned + '='.repeat(4 - remainder);
};

const base64ToBytes = (raw) => {
  const padded = normalizeBase64(raw);
  let binary;
  try {
    binary = atob(padded);
  } catch {
    throw new Error('Failed to decode Base64 input.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

export const decodeBase64Utf8 = (raw) => {
  const bytes = base64ToBytes(raw);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Decoded bytes are not valid UTF-8 text (try PowerShell UTF-16LE if this is an EncodedCommand).');
  }
};

export const decodePowerShellBase64 = (raw) => {
  const match = raw.match(/(?:-e(?:nc(?:odedcommand)?)?\s+)([A-Za-z0-9+/=_-]+)/i);
  const token = match ? match[1] : raw;
  const bytes = base64ToBytes(token);
  if (bytes.length % 2 !== 0) {
    throw new Error('PowerShell UTF-16LE Base64 payload must have an even byte length.');
  }
  return new TextDecoder('utf-16le').decode(bytes);
};

export const decodeUrlRecursive = (raw) => {
  let current = raw;
  let passes = 0;
  for (let i = 0; i < 10; i += 1) {
    let next;
    try {
      next = decodeURIComponent(current);
    } catch {
      if (passes > 0) break;
      throw new Error('Malformed URL-encoded sequence (invalid % escape).');
    }
    if (next === current) break;
    current = next;
    passes += 1;
  }
  return { decoded: current, passes };
};

export const decodeHexToText = (raw) => {
  const cleaned = raw
    .trim()
    .replace(/0x/gi, '')
    .replace(/\\x/gi, '')
    .replace(/[\s:-]+/g, '');
  if (!cleaned) throw new Error('Hex input is empty.');
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    throw new Error('Hex input contains non-hexadecimal characters.');
  }
  if (cleaned.length % 2 !== 0) {
    throw new Error('Hex string must contain an even number of characters.');
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes[i / 2] = parseInt(cleaned.slice(i, i + 2), 16);
  }
  return new TextDecoder('utf-8').decode(bytes);
};

const formatUnixClaim = (seconds) => {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return null;
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toLocaleString()} (${date.toISOString()})`;
};

export const inspectJwt = (raw) => {
  const token = raw.trim().replace(/^Bearer\s+/i, '');
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    throw new Error('JWT must have 3 dot-separated segments (header.payload.signature).');
  }

  let header;
  let payload;
  try {
    header = JSON.parse(decodeBase64Utf8(parts[0]));
  } catch (err) {
    throw new Error(`Invalid JWT header: ${err.message}`);
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new Error('Invalid JWT header: decoded JSON must be an object.');
  }
  try {
    payload = JSON.parse(decodeBase64Utf8(parts[1]));
  } catch (err) {
    throw new Error(`Invalid JWT payload: ${err.message}`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid JWT payload: decoded JSON must be an object.');
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  let status = 'no-exp';
  if (typeof payload.exp === 'number') {
    status = payload.exp < nowSeconds ? 'expired' : 'valid';
  }

  const meta = {
    iat: formatUnixClaim(payload.iat),
    nbf: formatUnixClaim(payload.nbf),
    exp: formatUnixClaim(payload.exp),
    status,
    signatureLength: parts[2].length,
  };

  const formattedText = [
    '=== JWT Header ===',
    JSON.stringify(header, null, 2),
    '',
    '=== JWT Payload ===',
    JSON.stringify(payload, null, 2),
    '',
    '=== Signature (Base64Url) ===',
    parts[2] || '(empty)',
  ].join('\n');

  return { formattedText, meta };
};

const DECODER_MODES = [
  { id: 'base64', label: 'Base64 (UTF-8)' },
  { id: 'ps-base64', label: 'PowerShell UTF-16LE' },
  { id: 'url', label: 'Recursive URL' },
  { id: 'hex', label: 'Hex to Text' },
  { id: 'jwt', label: 'JWT Inspector' },
];

function PayloadDecoder({ onSendToShare }) {
  const [mode, setMode] = useState('base64');
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [error, setError] = useState(null);
  const [jwtMeta, setJwtMeta] = useState(null);
  const [urlPasses, setUrlPasses] = useState(null);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const decodeValue = (targetMode, rawValue) => {
    setError(null);
    setJwtMeta(null);
    setUrlPasses(null);

    if (!rawValue.trim()) {
      setOutputText('');
      return;
    }

    try {
      if (targetMode === 'base64') {
        setOutputText(decodeBase64Utf8(rawValue));
      } else if (targetMode === 'ps-base64') {
        setOutputText(decodePowerShellBase64(rawValue));
      } else if (targetMode === 'url') {
        const { decoded, passes } = decodeUrlRecursive(rawValue);
        setUrlPasses(passes);
        setOutputText(decoded);
      } else if (targetMode === 'hex') {
        setOutputText(decodeHexToText(rawValue));
      } else if (targetMode === 'jwt') {
        const { formattedText, meta } = inspectJwt(rawValue);
        setJwtMeta(meta);
        setOutputText(formattedText);
      }
    } catch (err) {
      setOutputText('');
      setError(err?.message || 'Unable to decode payload.');
    }
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputText(val);
    decodeValue(mode, val);
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    decodeValue(nextMode, inputText);
  };

  const handleClear = () => {
    setInputText('');
    setOutputText('');
    setError(null);
    setJwtMeta(null);
    setUrlPasses(null);
  };

  const handleCopyOutput = async () => {
    if (!outputText || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center space-x-2 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 px-3 py-1 rounded-full text-xs font-semibold">
              <Shield className="h-3.5 w-3.5" />
              <span>100% Client-Side Payload Inspection</span>
            </div>
            <h2 className="text-2xl font-outfit font-extrabold text-white pt-1">
              Payload Decoder
            </h2>
            <p className="text-xs text-gray-400">
              Decode obfuscated Base64, PowerShell `-EncodedCommand` strings, multi-encoded URLs, Hex payloads, and JWT tokens locally.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-gray-900/60 p-1 rounded-xl border border-gray-800 w-max max-w-full">
          {DECODER_MODES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleModeChange(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mode === id ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-white flex items-center space-x-2">
              <Binary className="h-4 w-4 text-indigo-400" />
              <span>Encoded Input</span>
            </label>
            {(inputText || error) && (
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

          <textarea
            value={inputText}
            onChange={handleInputChange}
            placeholder={
              mode === 'jwt'
                ? 'Paste JWT (header.payload.signature)...'
                : mode === 'ps-base64'
                ? 'Paste PowerShell -EncodedCommand Base64 string...'
                : mode === 'url'
                ? 'Paste URL-encoded string (e.g. https%253A%252F%252Fexample.com)...'
                : mode === 'hex'
                ? 'Paste hex bytes (e.g. 48 65 6c 6c 6f or 0x48656c6c6f)...'
                : 'Paste Base64 string...'
            }
            className="w-full h-64 bg-gray-900/40 border border-gray-800 rounded-xl p-4 text-xs font-mono text-white placeholder-gray-500 focus:border-indigo-500 outline-none transition"
          />

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl flex items-start space-x-2">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Decoded Output</h3>
              {outputText && (
                <button
                  type="button"
                  onClick={handleCopyOutput}
                  className="bg-gray-800 hover:bg-gray-700 text-gray-200 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition"
                >
                  {copiedOutput ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {urlPasses !== null && (
              <div className="text-[11px] text-blue-300 bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-xl w-max">
                Decoded across {urlPasses} pass{urlPasses === 1 ? '' : 'es'}
              </div>
            )}

            {jwtMeta && (
              <div className="bg-[#0b0f19] border border-gray-800 rounded-2xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-400 font-semibold flex items-center space-x-1.5">
                    <Clock className="h-3.5 w-3.5 text-indigo-400" />
                    <span>JWT Token Claims</span>
                  </span>
                  {jwtMeta.status === 'expired' ? (
                    <span className="inline-flex items-center space-x-1 bg-red-500/10 border border-red-500/30 text-red-400 px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                      <AlertTriangle className="h-3 w-3" />
                      <span>Expired</span>
                    </span>
                  ) : jwtMeta.status === 'valid' ? (
                    <span className="inline-flex items-center space-x-1 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                      <CheckCircle className="h-3 w-3" />
                      <span>Not Expired</span>
                    </span>
                  ) : (
                    <span className="bg-gray-800 text-gray-300 px-2.5 py-0.5 rounded-full text-[11px]">
                      No exp claim
                    </span>
                  )}
                </div>
                {jwtMeta.iat && (
                  <p className="text-[11px] text-gray-400">
                    <span className="text-gray-300 font-semibold">Issued At (iat):</span> {jwtMeta.iat}
                  </p>
                )}
                {jwtMeta.nbf && (
                  <p className="text-[11px] text-gray-400">
                    <span className="text-gray-300 font-semibold">Not Before (nbf):</span> {jwtMeta.nbf}
                  </p>
                )}
                {jwtMeta.exp && (
                  <p className="text-[11px] text-gray-400">
                    <span className="text-gray-300 font-semibold">Expires At (exp):</span> {jwtMeta.exp}
                  </p>
                )}
              </div>
            )}

            <textarea
              readOnly
              value={outputText}
              placeholder="Decoded output will appear here..."
              className="w-full h-56 bg-[#0b0f19] border border-gray-800 rounded-xl p-4 text-xs font-mono text-gray-200 resize-none outline-none"
            />
          </div>

          {outputText && onSendToShare && (
            <button
              type="button"
              onClick={() => onSendToShare(outputText)}
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
            >
              <Send className="h-4 w-4" />
              <span>Send to PIN Share</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default PayloadDecoder;
