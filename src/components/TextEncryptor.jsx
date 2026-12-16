import React, { useState, useEffect, useRef } from 'react';
import {
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  Send,
  Shield,
  AlertTriangle,
  RefreshCw,
  Trash2,
} from 'lucide-react';

export const PBKDF2_ITERATIONS = 250000;

export const toBase64 = (bytes) => {
  let binary = '';
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < view.byteLength; i += 1) {
    binary += String.fromCharCode(view[i]);
  }
  return btoa(binary);
};

export const fromBase64 = (b64) => {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new Error('Invalid encrypted payload: malformed base64 encoding.');
  }
};

export const deriveAesKey = async (
  passphrase,
  salt,
  usages,
  iterations = PBKDF2_ITERATIONS,
  cryptoApi = window.crypto
) => {
  const encoder = new TextEncoder();
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
};

export const encryptTextLocal = async (
  plaintext,
  passphrase,
  cryptoApi = globalThis.crypto
) => {
  if (typeof plaintext !== 'string' || !plaintext.trim()) {
    throw new Error('Plaintext cannot be empty.');
  }
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new Error('Passphrase cannot be empty.');
  }
  if (!cryptoApi?.subtle || !cryptoApi?.getRandomValues) {
    throw new Error('Web Crypto API is unavailable.');
  }

  const encoder = new TextEncoder();
  const salt = cryptoApi.getRandomValues(new Uint8Array(16));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, ['encrypt'], PBKDF2_ITERATIONS, cryptoApi);

  const encryptedBuffer = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plaintext)
  );

  return {
    sync7_encrypted: true,
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(encryptedBuffer),
  };
};

export const decryptTextLocal = async (
  rawJson,
  passphrase,
  cryptoApi = globalThis.crypto
) => {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new Error('Passphrase cannot be empty.');
  }
  if (!cryptoApi?.subtle) {
    throw new Error('Web Crypto API is unavailable.');
  }

  let parsed;
  try {
    parsed = JSON.parse(String(rawJson || '').trim());
  } catch {
    throw new Error('Encrypted payload must be valid Sync 7 encrypted JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Encrypted payload must be valid Sync 7 encrypted JSON.');
  }
  if (!parsed.salt || !parsed.iv || !parsed.ciphertext) {
    throw new Error('Missing required fields (salt, iv, ciphertext) in encrypted payload.');
  }
  if (parsed.alg && parsed.alg !== 'AES-256-GCM') {
    throw new Error(`Unsupported encryption algorithm: ${parsed.alg}`);
  }
  if (parsed.kdf && parsed.kdf !== 'PBKDF2-SHA256') {
    throw new Error(`Unsupported key derivation function: ${parsed.kdf}`);
  }

  const iterations = Number(parsed.iterations ?? PBKDF2_ITERATIONS);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000) {
    throw new Error('Invalid KDF iteration count in encrypted payload.');
  }

  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const ciphertext = fromBase64(parsed.ciphertext);

  if (salt.byteLength < 8 || iv.byteLength < 12 || ciphertext.byteLength === 0) {
    throw new Error('Invalid encrypted payload: corrupted salt, IV, or ciphertext length.');
  }

  const key = await deriveAesKey(passphrase, salt, ['decrypt'], iterations, cryptoApi);
  try {
    const decryptedBuffer = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    return new TextDecoder().decode(decryptedBuffer);
  } catch (err) {
    if (err?.name === 'OperationError') {
      throw new Error('Decryption failed: incorrect passphrase or tampered ciphertext.');
    }
    throw err;
  }
};

export const generateRandomPassphrase = (length = 16, cryptoApi = globalThis.crypto) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const randomBytes = new Uint8Array(length);
  cryptoApi.getRandomValues(randomBytes);
  return Array.from(randomBytes, (b) => chars[b % chars.length]).join('');
};

function TextEncryptor({ initialPayload = '', requestKey = 0, onSendToShare }) {
  const [mode, setMode] = useState('encrypt'); // 'encrypt' | 'decrypt'
  const [inputText, setInputText] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [outputText, setOutputText] = useState('');
  const [error, setError] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const copyTimerRef = useRef(null);

  const webCryptoAvailable = Boolean(globalThis.crypto && globalThis.crypto.subtle);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (initialPayload) {
      setMode('decrypt');
      setInputText(initialPayload);
      setOutputText('');
      setError(null);
      setCopiedOutput(false);
    }
  }, [initialPayload, requestKey]);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setOutputText('');
    setError(null);
    setCopiedOutput(false);
  };

  const handleClear = () => {
    setInputText('');
    setPassphrase('');
    setOutputText('');
    setError(null);
    setCopiedOutput(false);
  };

  const handleProcess = async (e) => {
    e.preventDefault();
    if (!webCryptoAvailable) {
      setError('Web Crypto API is unavailable. Open this app on localhost or HTTPS.');
      return;
    }
    if (!inputText.trim()) {
      setError(
        mode === 'encrypt'
          ? 'Please enter plaintext to encrypt.'
          : 'Please paste an encrypted JSON payload to decrypt.'
      );
      return;
    }
    if (!passphrase) {
      setError('Please enter a passphrase.');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setOutputText('');
    setCopiedOutput(false);

    try {
      if (mode === 'encrypt') {
        const payload = await encryptTextLocal(inputText, passphrase);
        setOutputText(JSON.stringify(payload, null, 2));
      } else {
        const plaintext = await decryptTextLocal(inputText, passphrase);
        setOutputText(plaintext);
      }
    } catch (err) {
      setError(err?.message || 'Cryptographic operation failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!outputText) return;
    if (!navigator.clipboard?.writeText) {
      setError('Could not copy to clipboard automatically. Please copy manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(outputText);
      setCopiedOutput(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedOutput(false), 2000);
    } catch {
      setError('Could not copy to clipboard automatically. Please copy manually.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center space-x-2 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 px-3 py-1 rounded-full text-xs font-semibold">
              <Shield className="h-3.5 w-3.5" />
              <span>Zero-Knowledge AES-256-GCM (Web Crypto API)</span>
            </div>
            <h2 className="text-2xl font-outfit font-extrabold text-white pt-1">
              Text Encrypt/Decrypt
            </h2>
            <p className="text-xs text-gray-400">
              Encrypt sensitive text locally with a passphrase before generating a Sync 7 PIN, or decrypt a received payload.
            </p>
          </div>

          <div className="flex space-x-2 bg-gray-900/60 p-1 rounded-xl border border-gray-800 self-start">
            <button
              type="button"
              onClick={() => handleModeChange('encrypt')}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'encrypt' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Encrypt</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('decrypt')}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'decrypt' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Decrypt</span>
            </button>
          </div>
        </div>
      </div>

      {!webCryptoAvailable && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs p-4 rounded-2xl flex items-start space-x-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Browser Web Crypto API (`crypto.subtle`) requires a secure context (`localhost` or `HTTPS`).
          </span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          onSubmit={handleProcess}
          className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-semibold text-white block">
                {mode === 'encrypt' ? 'Plaintext to Encrypt' : 'Encrypted JSON Payload'}
              </label>
              {(inputText || passphrase || outputText || error) && (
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
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                mode === 'encrypt'
                  ? 'Enter confidential notes, keys, or secrets...'
                  : 'Paste the Sync 7 encrypted JSON payload here...'
              }
              required
              className="w-full h-44 bg-gray-900/40 border border-gray-800 rounded-xl p-4 text-xs font-mono text-white placeholder-gray-500 focus:border-blue-500 outline-none transition"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-gray-300 flex items-center space-x-1.5">
                <KeyRound className="h-3.5 w-3.5 text-blue-400" />
                <span>Passphrase (never sent to server)</span>
              </label>
              {mode === 'encrypt' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!webCryptoAvailable) {
                      setError('Web Crypto API is unavailable. Open this app on localhost or HTTPS.');
                      return;
                    }
                    setPassphrase(generateRandomPassphrase());
                    setShowPassphrase(true);
                    setError(null);
                  }}
                  className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold transition"
                >
                  Generate Strong Passphrase
                </button>
              )}
            </div>

            <div className="relative">
              <input
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter secret passphrase..."
                required
                className="w-full bg-[#0b0f19] border border-gray-800 rounded-xl px-3.5 py-2.5 pr-10 text-xs text-white placeholder-gray-500 focus:border-blue-500 outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase(!showPassphrase)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition"
                title={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
              >
                {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isProcessing || !inputText.trim() || !passphrase || !webCryptoAvailable}
            className={`w-full font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2 text-white ${
              mode === 'encrypt'
                ? 'bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/40'
                : 'bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/40'
            }`}
          >
            {isProcessing ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : mode === 'encrypt' ? (
              <>
                <Lock className="h-4 w-4" />
                <span>Encrypt Locally</span>
              </>
            ) : (
              <>
                <Unlock className="h-4 w-4" />
                <span>Decrypt Locally</span>
              </>
            )}
          </button>
        </form>

        {/* Output Panel */}
        <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl min-h-[340px] flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {mode === 'encrypt' ? 'Encrypted Output' : 'Decrypted Plaintext'}
              </h3>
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

            <textarea
              readOnly
              value={outputText}
              placeholder={
                mode === 'encrypt'
                  ? 'Encrypted JSON payload will appear here...'
                  : 'Decrypted plaintext will appear here...'
              }
              className="w-full h-56 bg-[#0b0f19] border border-gray-800 rounded-xl p-4 text-xs font-mono text-gray-200 resize-none outline-none"
            />
          </div>

          {outputText && mode === 'encrypt' && onSendToShare && (
            <button
              type="button"
              onClick={() => onSendToShare(outputText)}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
            >
              <Send className="h-4 w-4" />
              <span>Share Encrypted Text via PIN</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default TextEncryptor;
