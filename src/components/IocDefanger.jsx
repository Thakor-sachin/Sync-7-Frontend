import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  Shield,
  Copy,
  Check,
  Send,
  Trash2,
  Filter,
  Lock,
  Unlock,
} from 'lucide-react';

export const defangText = (text) => {
  if (typeof text !== 'string' || !text) return '';
  return text
    .replace(/\bhttps:\/\//gi, 'hxxps://')
    .replace(/\bhttp:\/\//gi, 'hxxp://')
    .replace(/(?<=[^\s\[(\]\)@])@(?=[a-zA-Z0-9.-])/g, '[@]')
    .replace(/(?<=[a-zA-Z0-9_-])\.(?=[a-zA-Z0-9_-])/g, '[.]');
};

export const refangText = (text) => {
  if (typeof text !== 'string' || !text) return '';
  return text
    .replace(/\[:\/\/\]/g, '://')
    .replace(/\[:\]|\(:\)/g, ':')
    .replace(/\bhxxp\[s\]:\/\//gi, 'https://')
    .replace(/\bhxxps:\/\//gi, 'https://')
    .replace(/\bhxxp:\/\//gi, 'http://')
    .replace(/\[(?:\.|dot)\]|\(\.\)/gi, '.')
    .replace(/\[(?:@|at)\]|\(@\)/gi, '@');
};

const normalizeExtractedUrl = (rawUrl) => {
  let trimmed = rawUrl.replace(/[.,;:!?]+$/, '');
  while (trimmed.endsWith(')')) {
    const opens = (trimmed.match(/\(/g) || []).length;
    const closes = (trimmed.match(/\)/g) || []).length;
    if (closes <= opens) break;
    trimmed = trimmed.slice(0, -1).replace(/[.,;:!?]+$/, '');
  }
  const match = trimmed.match(/^(https?:\/\/)([^/?#]+)(.*)$/i);
  if (!match) return trimmed;
  return `${match[1].toLowerCase()}${match[2].toLowerCase()}${match[3]}`;
};

export const extractIocs = (rawText) => {
  const normalized = refangText(rawText);

  const unique = (matches) => Array.from(new Set(matches || []));

  const rawUrls =
    normalized.match(/https?:\/\/(?:[^\s"'<>()[\]]+|\([^\s"'<>()[\]]*\))+/gi) || [];
  const urls = unique(rawUrls.map(normalizeExtractedUrl));

  const emails = unique(
    (normalized.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g) || []).map((e) =>
      e.toLowerCase()
    )
  );

  const ipv4s = unique(
    normalized.match(
      /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?!\w|\.\w)/g
    )
  );

  const sha256 = unique((normalized.match(/\b[a-fA-F0-9]{64}\b/g) || []).map((h) => h.toLowerCase()));
  const sha1 = unique((normalized.match(/\b[a-fA-F0-9]{40}\b/g) || []).map((h) => h.toLowerCase()));
  const md5 = unique((normalized.match(/\b[a-fA-F0-9]{32}\b/g) || []).map((h) => h.toLowerCase()));
  const hashes = unique([...sha256, ...sha1, ...md5]);

  return { urls, ipv4s, emails, hashes };
};

const formatExtractedReport = ({ urls, ipv4s, emails, hashes }) => {
  const sections = [];
  if (urls.length) sections.push(`URLs (${urls.length}):\n${urls.join('\n')}`);
  if (ipv4s.length) sections.push(`IPv4 Addresses (${ipv4s.length}):\n${ipv4s.join('\n')}`);
  if (emails.length) sections.push(`Emails (${emails.length}):\n${emails.join('\n')}`);
  if (hashes.length) sections.push(`Hashes (${hashes.length}):\n${hashes.join('\n')}`);
  return sections.join('\n\n');
};

export const copyTextWithFallback = async (
  text,
  { nav = typeof navigator !== 'undefined' ? navigator : null, doc = typeof document !== 'undefined' ? document : null } = {}
) => {
  if (!text) return false;
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to DOM copy fallback
    }
  }

  if (doc?.createElement && doc?.body && typeof doc.execCommand === 'function') {
    const helper = doc.createElement('textarea');
    helper.value = text;
    helper.setAttribute?.('readonly', '');
    helper.setAttribute?.('aria-hidden', 'true');
    if (helper.style) {
      helper.style.position = 'fixed';
      helper.style.left = '-9999px';
      helper.style.top = '0';
    }
    doc.body.appendChild(helper);
    try {
      helper.select?.();
      helper.setSelectionRange?.(0, text.length);
      if (doc.execCommand('copy')) {
        return true;
      }
    } catch {
      // Fall through to explicit failure
    } finally {
      doc.body.removeChild(helper);
    }
  }

  throw new Error('Could not copy to clipboard automatically. Please copy the output manually.');
};

function IocDefanger({ onSendToShare }) {
  const [mode, setMode] = useState('defang'); // 'defang' | 'refang' | 'extract'
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [extractedCounts, setExtractedCounts] = useState(null);
  const [noIocsFound, setNoIocsFound] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [copyError, setCopyError] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const runTransform = (nextMode, textValue) => {
    setCopiedOutput(false);
    setCopyError('');
    if (!textValue.trim()) {
      setOutputText('');
      setExtractedCounts(null);
      setNoIocsFound(false);
      return;
    }

    if (nextMode === 'defang') {
      setExtractedCounts(null);
      setNoIocsFound(false);
      setOutputText(defangText(textValue));
    } else if (nextMode === 'refang') {
      setExtractedCounts(null);
      setNoIocsFound(false);
      setOutputText(refangText(textValue));
    } else {
      const iocs = extractIocs(textValue);
      setExtractedCounts({
        urls: iocs.urls.length,
        ipv4s: iocs.ipv4s.length,
        emails: iocs.emails.length,
        hashes: iocs.hashes.length,
      });
      const report = formatExtractedReport(iocs);
      setNoIocsFound(!report);
      setOutputText(report);
    }
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputText(val);
    runTransform(mode, val);
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    runTransform(nextMode, inputText);
  };

  const handleClear = () => {
    setInputText('');
    setOutputText('');
    setExtractedCounts(null);
    setNoIocsFound(false);
    setCopiedOutput(false);
    setCopyError('');
  };

  const handleCopyOutput = async () => {
    if (!outputText) return;
    setCopyError('');
    try {
      await copyTextWithFallback(outputText);
      setCopiedOutput(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedOutput(false), 2000);
    } catch (err) {
      setCopiedOutput(false);
      setCopyError(
        err?.message || 'Could not copy to clipboard automatically. Please copy the output manually.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center space-x-2 bg-amber-500/10 border border-amber-500/20 text-amber-400 px-3 py-1 rounded-full text-xs font-semibold">
              <Shield className="h-3.5 w-3.5" />
              <span>100% Client-Side IOC Sanitizer</span>
            </div>
            <h2 className="text-2xl font-outfit font-extrabold text-white pt-1">
              IOC Defanger
            </h2>
            <p className="text-xs text-gray-400">
              Safely defang malicious links/IPs/emails before sharing, refang indicators, or extract deduplicated IOCs from raw logs.
            </p>
          </div>

          <div className="flex flex-wrap gap-1 bg-gray-900/60 p-1 rounded-xl border border-gray-800 self-start">
            {[
              { id: 'defang', label: 'Defang', icon: Lock },
              { id: 'refang', label: 'Refang', icon: Unlock },
              { id: 'extract', label: 'Extract IOCs', icon: Filter },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleModeChange(id)}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === id ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Input */}
        <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-white flex items-center space-x-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <span>Raw Input / Logs / Indicators</span>
            </label>
            {inputText && (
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
              mode === 'refang'
                ? 'Paste defanged IOCs (e.g. hxxps://evil[.]com/login, admin[@]bad[.]org)...'
                : 'Paste URLs, IPv4 addresses, emails, hashes, or raw alert logs...'
            }
            className="w-full h-64 bg-gray-900/40 border border-gray-800 rounded-xl p-4 text-xs font-mono text-white placeholder-gray-500 focus:border-blue-500 outline-none transition"
          />
        </div>

        {/* Output */}
        <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 space-y-4 shadow-2xl flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                {mode === 'defang'
                  ? 'Defanged Output'
                  : mode === 'refang'
                  ? 'Refanged Output'
                  : 'Extracted IOCs'}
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

            {extractedCounts && (
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="bg-blue-500/10 border border-blue-500/20 text-blue-300 px-2.5 py-0.5 rounded-full">
                  URLs: {extractedCounts.urls}
                </span>
                <span className="bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 px-2.5 py-0.5 rounded-full">
                  IPv4: {extractedCounts.ipv4s}
                </span>
                <span className="bg-amber-500/10 border border-amber-500/20 text-amber-300 px-2.5 py-0.5 rounded-full">
                  Emails: {extractedCounts.emails}
                </span>
                <span className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 px-2.5 py-0.5 rounded-full">
                  Hashes: {extractedCounts.hashes}
                </span>
              </div>
            )}

            <textarea
              readOnly
              value={outputText}
              placeholder={
                noIocsFound
                  ? 'No URLs, IPv4 addresses, emails, or hashes detected.'
                  : 'Processed IOC output will appear here...'
              }
              className="w-full h-56 bg-[#0b0f19] border border-gray-800 rounded-xl p-4 text-xs font-mono text-gray-200 resize-none outline-none"
            />

            {copyError && (
              <div
                role="alert"
                className="bg-red-500/10 border border-red-500/20 text-red-300 text-xs px-3 py-2 rounded-xl"
              >
                {copyError}
              </div>
            )}
          </div>

          {outputText && onSendToShare && (
            <button
              type="button"
              onClick={() => onSendToShare(outputText)}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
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

export default IocDefanger;
