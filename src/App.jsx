import React, { useState, useEffect, useRef } from 'react';
import { 
  Shield, 
  Upload, 
  FileText, 
  Download, 
  CheckCircle, 
  XCircle, 
  Database, 
  Server, 
  RefreshCw, 
  Layers, 
  ChevronRight,
  Copy,
  Check,
  ArrowLeft,
  FileCheck,
  Clock,
  FileSearch,
  Sparkles,
  Lock,
  Unlock,
  ShieldAlert,
  Binary,
  Fingerprint,
  User,
  Settings,
  KeyRound
} from 'lucide-react';
import MetadataTool from './components/MetadataTool';
import TextEncryptor from './components/TextEncryptor';
import IocDefanger from './components/IocDefanger';
import PayloadDecoder from './components/PayloadDecoder';
import HashVerifier from './components/HashVerifier';
import { 
  checkSystemHealth, 
  createTextShare, 
  createFileShare, 
  retrieveShare, 
  getDownloadUrl 
} from './services/api';

export const ELECTRIC_BLUE_ACTIVE_CLASSES =
  'bg-[#2563eb] hover:bg-[#3b82f6] text-[#ffffff] shadow-sm shadow-[#2563eb]/20 rounded-xl transition-all duration-200';

export const PURPLE_CTA_CLASSES =
  'bg-[#7c3aed] hover:bg-[#6d28d9] disabled:bg-[#7c3aed]/40 text-white disabled:text-white/60 disabled:cursor-not-allowed';

export const BLUE_CTA_CLASSES =
  'bg-[#2563eb] hover:bg-[#1d4ed8] disabled:bg-[#2563eb]/40 text-white disabled:text-white/60 disabled:cursor-not-allowed';

export const getPinActionButtonClasses = (isActive, inactiveClasses = PURPLE_CTA_CLASSES) =>
  `w-full font-semibold py-3 px-4 rounded-xl text-sm transition-all duration-200 flex items-center justify-center space-x-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
    isActive ? `${ELECTRIC_BLUE_ACTIVE_CLASSES} disabled:cursor-wait` : inactiveClasses
  }`;

function App() {
  // System Health state
  const [health, setHealth] = useState({
    status: 'checking',
    services: { database: 'checking', redis: 'checking' }
  });
  const [healthLoading, setHealthLoading] = useState(false);

  // View switcher & Privacy Toolkit states
  const [activeView, setActiveView] = useState('share'); // 'share' | 'metadata-viewer' | 'metadata-remover' | 'encryptor' | 'ioc-defanger' | 'payload-decoder' | 'hash-verifier'
  const [encryptorPrefill, setEncryptorPrefill] = useState('');
  const [encryptorRequestKey, setEncryptorRequestKey] = useState(0);

  // Tab controls
  const [activeTab, setActiveTab] = useState('text'); // 'text' | 'file'

  // Sharing states
  const [textContent, setTextContent] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shareError, setShareError] = useState(null);
  const [activeShareAction, setActiveShareAction] = useState(null); // null | 'generate'
  
  // Successful share output
  const [createdShare, setCreatedShare] = useState(null); // { pin, share_type, expires_at, file_name }
  const [copiedPin, setCopiedPin] = useState(false);

  // Retrieving states
  const [pinDigits, setPinDigits] = useState(['', '', '', '']);
  const pinInputRefs = useRef([]);
  const pinInput = pinDigits.join('');
  const isPinComplete = pinDigits.every((digit) => /^\d$/.test(digit));
  const [isRetrieving, setIsRetrieving] = useState(false);
  const [retrieveError, setRetrieveError] = useState(null);
  const [activeRetrieveAction, setActiveRetrieveAction] = useState(null); // null | 'retrieve'
  const [retrievedShare, setRetrievedShare] = useState(null); // { pin, share_type, content, file_name, file_size, expires_at }
  const [copiedContent, setCopiedContent] = useState(false);

  const isGenerateActive =
    isSubmitting || Boolean(createdShare) || activeShareAction === 'generate';
  const isRetrieveActive =
    isRetrieving || Boolean(retrievedShare) || activeRetrieveAction === 'retrieve';

  // Fetch health check on mount
  const getSystemStatus = async () => {
    setHealthLoading(true);
    try {
      const data = await checkSystemHealth();
      setHealth(data);
    } catch (error) {
      setHealth({
        status: 'unreachable',
        services: { database: 'unreachable', redis: 'unreachable' }
      });
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    getSystemStatus();
  }, []);

  // Advanced Security state
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(true);
  const [retrievalType, setRetrievalType] = useState('unlimited'); // 'unlimited' | 'limited'
  const [maxRetrievals, setMaxRetrievals] = useState('1');
  const [expirationTime, setExpirationTime] = useState('24 Hours');
  const [deleteAfterFinal, setDeleteAfterFinal] = useState(true);
  const [preserveQuality, setPreserveQuality] = useState(true);
  const [retrievalValidationError, setRetrievalValidationError] = useState('');

  // Extract human-readable message from FastAPI error responses
  const extractErrorMessage = (error, fallback) => {
    const detail = error.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      return detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
    }
    const errText = error.response?.data?.error;
    if (typeof errText === 'string' && errText.trim()) return errText;
    return fallback;
  };

  // Build Advanced Security payload options matching backend schema
  const getSecurityOptions = () => ({
    expiration_option: expirationTime,
    max_retrievals: retrievalType === 'limited' ? parseInt(maxRetrievals, 10) : null,
    delete_after_limit: deleteAfterFinal,
    preserve_original_quality: preserveQuality,
  });

  // Validate Advanced Security settings
  const validateAdvancedSecurity = () => {
    if (retrievalType === 'limited' && (!maxRetrievals || parseInt(maxRetrievals, 10) < 1)) {
      setRetrievalValidationError('Please enter a valid maximum retrieval value.');
      setIsAdvancedOpen(true);
      return false;
    }
    setRetrievalValidationError('');
    return true;
  };

  const handleRetrievalTypeChange = (type) => {
    setRetrievalType(type);
    if (type === 'unlimited') {
      setRetrievalValidationError('');
    } else if (type === 'limited') {
      if (!maxRetrievals || parseInt(maxRetrievals, 10) < 1) {
        setMaxRetrievals('1');
      }
      setRetrievalValidationError('');
    }
  };

  const handleMaxRetrievalsChange = (e) => {
    const val = e.target.value;
    if (val === '') {
      setMaxRetrievals('');
      if (retrievalType === 'limited') {
        setRetrievalValidationError('Please enter a valid maximum retrieval value.');
      }
      return;
    }
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed >= 1 && /^\d+$/.test(val)) {
      setMaxRetrievals(val);
      setRetrievalValidationError('');
    }
  };

  // Handle Text Share Submission
  const handleTextShareSubmit = async (e) => {
    e.preventDefault();
    if (!textContent.trim()) return;
    setActiveShareAction('generate');
    if (!validateAdvancedSecurity()) return;

    setIsSubmitting(true);
    setShareError(null);
    try {
      const data = await createTextShare(textContent, getSecurityOptions());
      setCreatedShare(data);
      setTextContent(''); // Clear text
    } catch (error) {
      setShareError(
        extractErrorMessage(error, 'Failed to share text snippet. Check network/server connection.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle File Selection
  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
      setShareError(null);
    }
  };

  // Handle File Share Submission
  const handleFileShareSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;
    setActiveShareAction('generate');
    if (!validateAdvancedSecurity()) return;

    setIsSubmitting(true);
    setShareError(null);
    try {
      const data = await createFileShare(selectedFile, getSecurityOptions());
      setCreatedShare(data);
      setSelectedFile(null); // Clear selected file
    } catch (error) {
      setShareError(extractErrorMessage(error, 'Failed to upload file'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePinDigitChange = (index, e) => {
    const cleaned = e.target.value.replace(/\D/g, '');
    if (!cleaned) {
      setPinDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const startIndex = cleaned.length >= 4 ? 0 : index;
      const chars = cleaned.slice(0, 4 - startIndex).split('');
      setPinDigits((prev) => {
        const next = [...prev];
        chars.forEach((char, offset) => {
          next[startIndex + offset] = char;
        });
        return next;
      });
      const nextFocus = Math.min(startIndex + chars.length, 3);
      pinInputRefs.current[nextFocus]?.focus();
      return;
    }

    setPinDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < 3) {
      pinInputRefs.current[index + 1]?.focus();
    }
  };

  const handlePinDigitKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      if (pinDigits[index]) {
        e.preventDefault();
        setPinDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        e.preventDefault();
        setPinDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        pinInputRefs.current[index - 1]?.focus();
      }
      return;
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      pinInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      e.preventDefault();
      pinInputRefs.current[index + 1]?.focus();
    }
  };

  const handlePinPaste = (index, e) => {
    const pasted = e.clipboardData?.getData('text')?.replace(/\D/g, '') || '';
    if (!pasted) return;
    e.preventDefault();
    const startIndex = pasted.length >= 4 ? 0 : index;
    const chars = pasted.slice(0, 4 - startIndex).split('');
    setPinDigits((prev) => {
      const next = [...prev];
      chars.forEach((char, offset) => {
        next[startIndex + offset] = char;
      });
      return next;
    });
    const nextFocus = Math.min(startIndex + chars.length, 3);
    pinInputRefs.current[nextFocus]?.focus();
  };

  // Handle Share Retrieval
  const handleRetrieveSubmit = async (e) => {
    e.preventDefault();
    if (!isPinComplete) return;

    setActiveRetrieveAction('retrieve');
    setIsRetrieving(true);
    setRetrieveError(null);
    setRetrievedShare(null);
    try {
      const data = await retrieveShare(pinInput);
      setRetrievedShare(data);
      setPinDigits(['', '', '', '']); // Clear input
    } catch (error) {
      const status = error.response?.status;
      if (status === 404) {
        setRetrieveError(
          extractErrorMessage(
            error,
            'PIN not found, expired, or maximum retrieval limit reached.'
          )
        );
      } else if (status === 429) {
        setRetrieveError(
          extractErrorMessage(
            error,
            'Too many retrieval attempts. Please wait a moment and try again.'
          )
        );
      } else {
        setRetrieveError(
          extractErrorMessage(
            error,
            error.response
              ? 'Failed to retrieve share. Please try again.'
              : 'Unable to reach server. Please check your connection.'
          )
        );
      }
    } finally {
      setIsRetrieving(false);
    }
  };

  // Copy PIN to clipboard
  const copyPinToClipboard = () => {
    if (createdShare?.pin) {
      navigator.clipboard.writeText(createdShare.pin);
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    }
  };

  // Copy Text Content to clipboard
  const copyContentToClipboard = () => {
    if (retrievedShare?.content) {
      navigator.clipboard.writeText(retrievedShare.content);
      setCopiedContent(true);
      setTimeout(() => setCopiedContent(false), 2000);
    }
  };

  // Format file sizes
  const formatBytes = (bytes, decimals = 2) => {
    if (!bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  // Parse ISO timestamps from FastAPI as UTC when timezone offset is omitted
  const parseUtcTimestamp = (isoString) => {
    if (!isoString || typeof isoString !== 'string') return null;
    const trimmed = isoString.trim().replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
    const hasTimezone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(trimmed);
    const normalized = hasTimezone ? trimmed : `${trimmed}Z`;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const formatExpirationTime = (isoString) => {
    const date = parseUtcTimestamp(isoString);
    if (!date) return null;
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  // Reset states to share again
  const handleResetShare = () => {
    setCreatedShare(null);
    setShareError(null);
    setActiveShareAction(null);
    setRetrievalType('unlimited');
    setMaxRetrievals('1');
    setExpirationTime('24 Hours');
    setDeleteAfterFinal(true);
    setPreserveQuality(true);
    setRetrievalValidationError('');
    setIsAdvancedOpen(false);
  };

  // Reset states to retrieve again
  const handleResetRetrieve = () => {
    setRetrievedShare(null);
    setRetrieveError(null);
    setActiveRetrieveAction(null);
  };

  // Privacy Toolkit callbacks back into main share/retrieve flow
  const handleSendSanitizedFileToShare = (cleanedFile) => {
    if (!cleanedFile) return;
    setCreatedShare(null);
    setShareError(null);
    setActiveShareAction(null);
    setActiveTab('file');
    setSelectedFile(cleanedFile);
    setActiveView('share');
  };

  const handleSendTextToShare = (payloadText) => {
    setCreatedShare(null);
    setShareError(null);
    setActiveShareAction(null);
    setActiveTab('text');
    setTextContent(payloadText);
    setActiveView('share');
  };

  const handleOpenDecryptorWithText = (payload) => {
    setEncryptorPrefill(payload);
    setEncryptorRequestKey((prev) => prev + 1);
    setActiveView('encryptor');
  };

  const isEncryptedSync7Payload = (text) => {
    if (!text || typeof text !== 'string') return false;
    try {
      const parsed = JSON.parse(text);
      return Boolean(parsed && parsed.sync7_encrypted && parsed.ciphertext);
    } catch {
      return false;
    }
  };

  const renderAdvancedSecurity = () => (
    <div className="border-t border-[#1e293b] pt-3">
      <button
        type="button"
        aria-expanded={isAdvancedOpen}
        aria-controls="advanced-security-panel"
        onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
        className="w-full flex items-center justify-between text-xs font-semibold text-[#94a3b8] hover:text-white transition-colors duration-200 py-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
      >
        <span>Advanced Security</span>
        <span className="text-xs" aria-hidden="true">{isAdvancedOpen ? '▲' : '▼'}</span>
      </button>

      <div 
        id="advanced-security-panel"
        className={`grid transition-all duration-300 ease-in-out ${
          isAdvancedOpen ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden space-y-3">
          
          {/* Maximum Retrievals */}
          <fieldset className="space-y-2 bg-[#0b0f19] border border-[#1e293b] p-3.5 rounded-xl">
            <legend className="text-xs font-semibold text-slate-200 px-1">
              Maximum Retrievals
            </legend>
            
            <div className="flex items-center space-x-6 text-xs text-slate-300 pt-0.5">
              <label className="flex items-center space-x-2 cursor-pointer select-none">
                <input 
                  type="radio" 
                  name={`retrievalType-${activeTab}`} 
                  value="unlimited"
                  checked={retrievalType === 'unlimited'}
                  onChange={() => handleRetrievalTypeChange('unlimited')}
                  className="w-4 h-4 accent-[#2563eb] bg-[#0b0f19] border-[#1e293b] focus:ring-[#2563eb]"
                />
                <span>Unlimited</span>
              </label>
              
              <label className="flex items-center space-x-2 cursor-pointer select-none">
                <input 
                  type="radio" 
                  name={`retrievalType-${activeTab}`} 
                  value="limited"
                  checked={retrievalType === 'limited'}
                  onChange={() => handleRetrievalTypeChange('limited')}
                  className="w-4 h-4 accent-[#2563eb] bg-[#0b0f19] border-[#1e293b] focus:ring-[#2563eb]"
                />
                <span>Limited</span>
              </label>
            </div>

            {/* Number Input if Limited */}
            {retrievalType === 'limited' && (
              <div className="pt-2 space-y-1">
                <input 
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  aria-label="Maximum retrieval count"
                  value={maxRetrievals}
                  onChange={handleMaxRetrievalsChange}
                  onKeyDown={(e) => {
                    if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  placeholder="Enter maximum retrievals"
                  className={`w-full bg-[#131c2e] border ${
                    retrievalValidationError ? 'border-red-500' : 'border-[#1e293b]'
                  } rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#2563eb] outline-none transition`}
                />
                {retrievalValidationError && (
                  <p role="alert" className="text-red-400 text-[11px] font-medium pt-1">
                    {retrievalValidationError}
                  </p>
                )}
              </div>
            )}
          </fieldset>

          {/* Expiration Time */}
          <div className="space-y-1.5 bg-[#0b0f19] border border-[#1e293b] p-3.5 rounded-xl">
            <label htmlFor={`expiration-select-${activeTab}`} className="text-xs font-semibold text-slate-200 block">
              Expiration Time
            </label>
            <div className="relative">
              <Clock className="h-3.5 w-3.5 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <select
                id={`expiration-select-${activeTab}`}
                value={expirationTime}
                onChange={(e) => setExpirationTime(e.target.value)}
                className="w-full bg-[#131c2e] border border-[#1e293b] rounded-lg pl-8 pr-3 py-2 text-xs text-white focus:border-[#2563eb] outline-none transition cursor-pointer"
              >
                {[
                  '10 Minutes',
                  '30 Minutes',
                  '1 Hour',
                  '6 Hours',
                  '12 Hours',
                  '24 Hours',
                  '3 Days',
                  '7 Days',
                ].map((option) => (
                  <option key={option} value={option} className="bg-[#131c2e] text-white">
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Delete After Final Retrieval */}
          <div className="bg-[#0b0f19] border border-[#1e293b] p-3.5 rounded-xl">
            <label className="flex items-center space-x-2.5 cursor-pointer select-none text-xs text-slate-300 font-medium">
              <input 
                type="checkbox"
                checked={deleteAfterFinal}
                onChange={(e) => setDeleteAfterFinal(e.target.checked)}
                className="w-4 h-4 rounded accent-[#2563eb] bg-[#0b0f19] border-[#1e293b] focus:ring-[#2563eb]"
              />
              <span>Delete After Final Retrieval</span>
            </label>
          </div>

          {/* Preserve Original Image Quality */}
          <div className="bg-[#0b0f19] border border-[#1e293b] p-3.5 rounded-xl space-y-1">
            <label className="flex items-center space-x-2.5 cursor-pointer select-none text-xs text-slate-300 font-medium">
              <input 
                type="checkbox"
                checked={preserveQuality}
                onChange={(e) => setPreserveQuality(e.target.checked)}
                className="w-4 h-4 rounded accent-[#2563eb] bg-[#0b0f19] border-[#1e293b] focus:ring-[#2563eb]"
              />
              <span>Preserve Original Image Quality</span>
            </label>
            <p className="text-[11px] text-[#94a3b8] pl-6 leading-normal">
              Images will be stored and delivered without compression or quality loss.
            </p>
          </div>

        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0b0f19] text-[#f3f4f6] flex flex-col justify-between selection:bg-[#2563eb] selection:text-white">
      
      {/* Navigation */}
      <header className="border-b border-[#1e293b] bg-[#0b0f19]/95 backdrop-blur-md sticky top-0 z-50 px-3 sm:px-5 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap xl:flex-nowrap items-center justify-between gap-x-2 2xl:gap-x-4 gap-y-2.5">
          <button
            type="button"
            onClick={() => setActiveView('share')}
            className="flex items-center space-x-2 text-left order-1 shrink-0 whitespace-nowrap rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
          >
            <div className="bg-[#162238] border border-[#1e293b] p-1.5 2xl:p-2 rounded-xl">
              <Shield className="h-4 w-4 2xl:h-5 2xl:w-5 text-[#2563eb]" aria-hidden="true" />
            </div>
            <div className="flex items-baseline space-x-1.5">
              <span className="font-outfit font-bold text-base sm:text-lg 2xl:text-xl tracking-tight text-white">
                Sync 7
              </span>
              <span className="text-[10px] 2xl:text-[11px] font-medium text-[#94a3b8]">
                v1.2.0
              </span>
            </div>
          </button>

          {/* Privacy Toolkit View Switcher */}
          <nav
            aria-label="Primary"
            className="w-full xl:w-auto flex flex-wrap xl:flex-nowrap items-center justify-center gap-1 xl:gap-0.5 2xl:gap-1 bg-[#131c2e] border border-[#1e293b] p-1 rounded-xl order-3 xl:order-2"
          >
            {[
              { id: 'share', label: 'PIN Share', icon: Shield },
              { id: 'metadata-viewer', label: 'Show metadata', icon: FileSearch },
              { id: 'metadata-remover', label: 'Remove metadata', icon: Sparkles },
              { id: 'encryptor', label: 'Text Encrypt/Decrypt', icon: Lock },
              { id: 'ioc-defanger', label: 'IOC Defanger', icon: ShieldAlert },
              { id: 'payload-decoder', label: 'Payload Decoder', icon: Binary },
              { id: 'hash-verifier', label: 'Hash Verification', icon: Fingerprint },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={activeView === id ? 'page' : undefined}
                onClick={() => setActiveView(id)}
                className={`flex items-center space-x-1 2xl:space-x-1.5 px-2 2xl:px-2.5 py-1.5 rounded-lg text-[11px] 2xl:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
                  activeView === id
                    ? 'bg-[#2563eb] text-white'
                    : 'text-[#94a3b8] hover:text-white hover:bg-[#162238]'
                }`}
              >
                <Icon className="h-3 w-3 2xl:h-3.5 2xl:w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          {/* Health pill, settings & user icons */}
          <div className="flex items-center space-x-1.5 2xl:space-x-2 order-2 xl:order-3 shrink-0 whitespace-nowrap">
            <div className="flex items-center space-x-1.5 2xl:space-x-2 bg-[#131c2e] border border-[#1e293b] px-2.5 2xl:px-3 py-1.5 rounded-full text-[11px] 2xl:text-xs">
              <span
                className={`w-2 h-2 rounded-full ${health.status === 'healthy' ? 'bg-[#22c55e]' : 'bg-amber-500 animate-pulse'}`}
                aria-hidden="true"
              ></span>
              <span className="text-[#94a3b8] hidden sm:inline">System Status:</span>
              <span className={`font-semibold ${health.services?.database === 'healthy' ? 'text-[#22c55e]' : 'text-amber-400'}`}>
                {health.services?.database === 'healthy' ? 'Healthy' : 'Degraded'}
              </span>
              <button
                type="button"
                onClick={getSystemStatus}
                disabled={healthLoading}
                aria-label="Refresh system status"
                title="Refresh Status"
                className="hover:text-white text-[#94a3b8] transition-colors duration-200 ml-0.5 p-0.5 rounded-md hover:bg-[#162238] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
              >
                <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin text-[#2563eb]' : ''}`} aria-hidden="true" />
              </button>
            </div>

            <div
              className="w-7 h-7 2xl:w-8 2xl:h-8 rounded-lg bg-[#131c2e] border border-[#1e293b] flex items-center justify-center text-[#94a3b8]"
              title="Security Preferences"
              aria-label="Security preferences"
              role="img"
            >
              <Settings className="h-3.5 w-3.5 2xl:h-4 2xl:w-4" aria-hidden="true" />
            </div>

            <div
              className="w-7 h-7 2xl:w-8 2xl:h-8 rounded-lg bg-[#131c2e] border border-[#1e293b] flex items-center justify-center text-[#94a3b8]"
              title="Anonymous Session (No account required)"
              aria-label="Anonymous session"
              role="img"
            >
              <User className="h-3.5 w-3.5 2xl:h-4 2xl:w-4" aria-hidden="true" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {activeView !== 'share' ? (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex-1 w-full">
          {activeView === 'encryptor' ? (
            <TextEncryptor
              initialPayload={encryptorPrefill}
              requestKey={encryptorRequestKey}
              onSendToShare={handleSendTextToShare}
            />
          ) : activeView === 'ioc-defanger' ? (
            <IocDefanger onSendToShare={handleSendTextToShare} />
          ) : activeView === 'payload-decoder' ? (
            <PayloadDecoder onSendToShare={handleSendTextToShare} />
          ) : activeView === 'hash-verifier' ? (
            <HashVerifier onSendToShare={handleSendTextToShare} />
          ) : (
            <MetadataTool
              initialMode={activeView === 'metadata-remover' ? 'remover' : 'viewer'}
              onSendToShare={handleSendSanitizedFileToShare}
            />
          )}
        </main>
      ) : (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 flex-1 w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Welcome and system status */}
        <section className="md:col-span-2 lg:col-span-4 flex flex-col justify-start gap-8">
          <div className="space-y-4">
            <div className="inline-flex items-center space-x-2 bg-[#22c55e]/10 border border-[#22c55e]/25 text-[#22c55e] px-3 py-1 rounded-full text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" aria-hidden="true"></span>
              <span>Sync 7 Services Active</span>
            </div>
            <h1 className="text-3xl sm:text-4xl xl:text-[2.65rem] font-outfit font-extrabold tracking-tight text-white leading-[1.15]">
              Secure, Temporary PIN-Based Sharing
            </h1>
            <p className="text-[#94a3b8] text-sm sm:text-base leading-relaxed">
              Upload files or paste text snippets, generate a temporary 4-digit PIN, and share it instantly. Anyone with the PIN can retrieve your payload. No accounts, no persistent links, completely encrypted.
            </p>
          </div>

          {/* Infrastructure status indicators */}
          <div className="bg-[#131c2e] border border-[#1e293b] rounded-2xl p-5 space-y-4">
            <h2 className="text-xs font-semibold tracking-wider uppercase text-[#94a3b8] flex items-center space-x-2">
              <Server className="h-4 w-4 text-[#2563eb]" aria-hidden="true" />
              <span>System Status</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#162238] border border-[#1e293b] rounded-xl p-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <Database className="h-4 w-4 text-[#94a3b8] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#94a3b8] font-medium">Database</p>
                    <p className="text-xs font-semibold text-white truncate">
                      {health.services?.database === 'healthy' ? 'Connected' : 'Unavailable'}
                    </p>
                  </div>
                </div>
                {health.services?.database === 'healthy' ? (
                  <CheckCircle className="h-4 w-4 text-[#22c55e] shrink-0" aria-label="Connected" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-500 shrink-0" aria-label="Unavailable" />
                )}
              </div>

              <div className="bg-[#162238] border border-[#1e293b] rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <Layers className="h-4 w-4 text-[#94a3b8] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#94a3b8] font-medium">Temporary Storage</p>
                      <p className="text-xs font-semibold text-white truncate">
                        Local Disk
                      </p>
                    </div>
                  </div>
                  <CheckCircle className="h-4 w-4 text-[#22c55e] shrink-0" aria-label="Ready" />
                </div>
                <div className="w-full h-1.5 bg-[#0b0f19] rounded-full overflow-hidden border border-[#1e293b]" aria-hidden="true">
                  <div className="h-full w-2/3 bg-[#22c55e] rounded-full"></div>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[#94a3b8] border-t border-[#1e293b] pt-3">
              All uploads automatically expire based on retention policies.
            </p>
          </div>
        </section>

        {/* Center Column: SEND PAYLOAD MODULE */}
        <section className="lg:col-span-4 bg-[#131c2e] border border-[#1e293b] rounded-2xl p-6 flex flex-col justify-between min-h-[440px]">
          {createdShare ? (
            // Success Screen
            <div className="flex flex-col justify-between h-full space-y-6">
              <div className="space-y-4 text-center">
                <div className="inline-flex p-3 bg-[#22c55e]/10 border border-[#22c55e]/25 text-[#22c55e] rounded-full mb-1">
                  <CheckCircle className="h-8 w-8" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-bold text-white font-outfit">Share Created Successfully!</h2>
                <p className="text-xs text-[#94a3b8]">
                  Use the 4-digit PIN below to retrieve your shared {createdShare.share_type}.
                </p>
                
                {/* PIN Display */}
                <div className="bg-[#0b0f19] border border-[#1e293b] rounded-2xl py-6 px-4 max-w-[210px] mx-auto relative flex flex-col items-center justify-center">
                  <span className="text-4xl font-black font-outfit tracking-widest text-white">
                    {createdShare.pin}
                  </span>
                  <button 
                    type="button"
                    onClick={copyPinToClipboard}
                    aria-label="Copy generated PIN"
                    className="absolute right-3 bottom-3 p-1.5 rounded-lg bg-[#162238] border border-[#1e293b] text-[#94a3b8] hover:text-white hover:bg-[#1e293b] transition-colors"
                    title="Copy PIN"
                  >
                    {copiedPin ? <Check className="h-3.5 w-3.5 text-[#22c55e]" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-center space-x-2 text-[11px] text-[#94a3b8] bg-[#0b0f19] border border-[#1e293b] p-2.5 rounded-xl">
                  <Clock className="h-3.5 w-3.5 text-[#2563eb]" aria-hidden="true" />
                  <span>
                    Expires in {(createdShare.expiration_option || expirationTime).toLowerCase()}
                    {(() => {
                      const formatted = formatExpirationTime(createdShare.expires_at);
                      return formatted ? ` (${formatted})` : '';
                    })()}
                  </span>
                </div>
                <button 
                  type="button"
                  onClick={handleResetShare}
                  className={`w-full font-semibold py-3 px-4 text-sm flex items-center justify-center space-x-2 ${ELECTRIC_BLUE_ACTIVE_CLASSES}`}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Share Another File/Text</span>
                </button>
              </div>
            </div>
          ) : (
            // Sharing Form (Tabs)
            <div className="flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <h2 className="text-sm font-semibold text-white">Send Payload</h2>
                  <div className="inline-flex space-x-1 bg-[#0b0f19] p-1 rounded-xl border border-[#1e293b]">
                    <button 
                      type="button"
                      onClick={() => { setActiveTab('text'); setShareError(null); setActiveShareAction(null); }}
                      className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
                        activeTab === 'text' ? 'bg-[#2563eb] text-white' : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Text</span>
                    </button>
                    <button 
                      type="button"
                      onClick={() => { setActiveTab('file'); setShareError(null); setActiveShareAction(null); }}
                      className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
                        activeTab === 'file' ? 'bg-[#2563eb] text-white' : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>File</span>
                    </button>
                  </div>
                </div>

                {shareError && (
                  <div role="alert" className="bg-red-500/10 border border-red-500/25 text-red-300 text-xs p-3 rounded-xl mb-4 flex items-start space-x-2">
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{shareError}</span>
                  </div>
                )}

                {activeTab === 'text' ? (
                  <form onSubmit={handleTextShareSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="share-text-input" className="text-sm font-semibold text-white block">
                        Paste text snippet
                      </label>
                      <textarea 
                        id="share-text-input"
                        value={textContent}
                        onChange={(e) => setTextContent(e.target.value)}
                        placeholder="Enter text or paste payload content to share..." 
                        required
                        className="w-full h-36 bg-[#0b0f19] border border-[#1e293b] rounded-xl p-3.5 text-sm text-white placeholder-slate-500 focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]/40 outline-none transition-colors"
                      />
                      <p className="text-[11px] text-[#94a3b8] text-right">
                        {`${textContent.length} characters | ${textContent ? textContent.split(/\r\n|\r|\n/).length : 0} ${
                          textContent && textContent.split(/\r\n|\r|\n/).length === 1 ? 'line' : 'lines'
                        }`}
                      </p>
                    </div>

                    {renderAdvancedSecurity()}

                    <button 
                      type="submit"
                      disabled={isSubmitting || !textContent.trim()}
                      onClick={() => setActiveShareAction('generate')}
                      data-active={isGenerateActive ? 'true' : 'false'}
                      className={getPinActionButtonClasses(isGenerateActive, BLUE_CTA_CLASSES)}
                    >
                      {isSubmitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <>
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                          <span>Generate 4-Digit PIN</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleFileShareSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="share-file-input" className="text-sm font-semibold text-white block">
                        Select a file
                      </label>
                      
                      <div className="relative h-36 border border-dashed border-[#334155] hover:border-[#2563eb] bg-[#0b0f19] rounded-xl flex flex-col items-center justify-center p-4 transition-colors duration-200">
                        <input 
                          id="share-file-input"
                          type="file" 
                          onChange={handleFileChange}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        {selectedFile ? (
                          <div className="text-center space-y-1">
                            <FileCheck className="h-8 w-8 text-[#22c55e] mx-auto" aria-hidden="true" />
                            <p className="text-xs text-white font-semibold truncate max-w-[200px]">{selectedFile.name}</p>
                            <p className="text-[11px] text-[#94a3b8]">{formatBytes(selectedFile.size)}</p>
                          </div>
                        ) : (
                          <div className="text-center space-y-1">
                            <Upload className="h-7 w-7 text-[#94a3b8] mx-auto mb-1" aria-hidden="true" />
                            <span className="text-xs text-slate-200 font-medium block">Click to select files</span>
                            <span className="text-[11px] text-[#94a3b8] block">Up to 100MB</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {renderAdvancedSecurity()}

                    <button 
                      type="submit"
                      disabled={isSubmitting || !selectedFile}
                      onClick={() => setActiveShareAction('generate')}
                      data-active={isGenerateActive ? 'true' : 'false'}
                      className={getPinActionButtonClasses(isGenerateActive, BLUE_CTA_CLASSES)}
                    >
                      {isSubmitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <>
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                          <span>Generate 4-Digit PIN</span>
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: RETRIEVE MODULE */}
        <section className="lg:col-span-4 bg-[#131c2e] border border-[#1e293b] rounded-2xl p-6 flex flex-col justify-between min-h-[440px]">
          {retrievedShare ? (
            // Retrieved payload display
            <div className="flex flex-col justify-between h-full space-y-6">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs text-[#94a3b8] font-bold uppercase tracking-wider">
                    Shared {retrievedShare.share_type}
                  </span>
                  <span className="text-[11px] text-blue-300 font-semibold bg-[#2563eb]/15 border border-[#2563eb]/30 px-2.5 py-0.5 rounded-md">
                    PIN: {retrievedShare.pin}
                  </span>
                </div>

                {retrievedShare.share_type === 'text' ? (
                  <div className="space-y-3">
                    <label htmlFor="retrieved-text-output" className="text-sm font-semibold text-white block">
                      Shared text snippet
                    </label>
                    <textarea 
                      id="retrieved-text-output"
                      readOnly 
                      value={retrievedShare.content || ''}
                      className="w-full h-36 bg-[#0b0f19] border border-[#1e293b] rounded-xl p-3.5 text-sm text-slate-200 resize-none outline-none focus:border-[#2563eb] transition-colors"
                    />
                    <button 
                      type="button"
                      onClick={copyContentToClipboard}
                      className="w-full bg-[#162238] hover:bg-[#1e293b] border border-[#1e293b] text-slate-200 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition-colors"
                    >
                      {copiedContent ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#22c55e]" aria-hidden="true" />
                          <span>Copied to Clipboard!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy Snippet Content</span>
                        </>
                      )}
                    </button>
                    {isEncryptedSync7Payload(retrievedShare.content) && (
                      <button
                        type="button"
                        onClick={() => handleOpenDecryptorWithText(retrievedShare.content)}
                        className="w-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition-colors"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Decrypt in Text Encrypt/Decrypt</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 p-4 bg-[#0b0f19] border border-[#1e293b] rounded-2xl text-center">
                    <FileCheck className="h-10 w-10 text-[#2563eb] mx-auto" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-bold text-white truncate max-w-[220px] mx-auto">
                        {retrievedShare.file_name}
                      </h3>
                      <p className="text-xs text-[#94a3b8] mt-1">
                        Size: {formatBytes(retrievedShare.file_size)}
                      </p>
                    </div>
                    <a 
                      href={getDownloadUrl(retrievedShare.pin)}
                      download
                      className="inline-flex w-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-semibold py-2.5 px-4 rounded-xl text-xs items-center justify-center space-x-2 transition-colors"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Download Attachment</span>
                    </a>
                  </div>
                )}
              </div>

              <button 
                type="button"
                onClick={handleResetRetrieve}
                className="w-full bg-[#162238] hover:bg-[#1e293b] border border-[#1e293b] text-slate-200 font-semibold py-3 px-4 rounded-xl text-sm transition-colors flex items-center justify-center space-x-2"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Retrieve Another PIN</span>
              </button>
            </div>
          ) : (
            // PIN Retrieve Form
            <form onSubmit={handleRetrieveSubmit} className="flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center space-x-2 mb-6">
                  <div className="p-2 rounded-lg bg-[#162238] border border-[#1e293b] text-[#2563eb]">
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">Retrieve Payload</h2>
                    <p className="text-xs text-[#94a3b8]">Enter 4-digit access PIN</p>
                  </div>
                </div>

                {retrieveError && (
                  <div role="alert" className="bg-red-500/10 border border-red-500/25 text-red-300 text-xs p-3 rounded-xl mb-4 flex items-start space-x-2">
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{retrieveError}</span>
                  </div>
                )}

                <div className="space-y-4">
                  <label id="pin-entry-label" htmlFor="pin-digit-0" className="text-sm font-semibold text-white block">
                    Enter 4-digit access PIN
                  </label>
                  <div
                    role="group"
                    aria-labelledby="pin-entry-label"
                    aria-describedby="pin-entry-help"
                    className="grid grid-cols-4 gap-2.5 max-w-[260px] mx-auto py-3"
                  >
                    {pinDigits.map((digit, index) => (
                      <input
                        key={index}
                        id={`pin-digit-${index}`}
                        ref={(el) => { pinInputRefs.current[index] = el; }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint={index === 3 ? 'done' : 'next'}
                        aria-label={`PIN digit ${index + 1} of 4`}
                        value={digit}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => handlePinDigitChange(index, e)}
                        onKeyDown={(e) => handlePinDigitKeyDown(index, e)}
                        onPaste={(e) => handlePinPaste(index, e)}
                        placeholder="0"
                        className={`w-full h-14 text-center bg-[#0b0f19] border text-2xl font-bold font-outfit text-white placeholder-slate-600 rounded-xl focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/25 outline-none transition-colors ${
                          index === 0 && !digit ? 'border-[#2563eb]/60' : 'border-[#1e293b]'
                        }`}
                      />
                    ))}
                  </div>
                  <p id="pin-entry-help" className="text-xs text-[#94a3b8] text-center leading-relaxed">
                    Enter the secure temporary 4-digit PIN shared with you to retrieve files or text.
                  </p>
                </div>
              </div>

              <button 
                type="submit"
                disabled={isRetrieving || !isPinComplete}
                onClick={() => setActiveRetrieveAction('retrieve')}
                data-active={isRetrieveActive ? 'true' : 'false'}
                className={getPinActionButtonClasses(isRetrieveActive, BLUE_CTA_CLASSES)}
              >
                {isRetrieving ? (
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Retrieve Content</span>
                  </>
                )}
              </button>
            </form>
          )}
        </section>

      </main>
      )}

      {/* Footer */}
      <footer className="border-t border-[#1e293b] bg-[#0b0f19] px-6 py-5 text-center text-xs text-[#94a3b8]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} Sync 7. All rights reserved.</p>
          <div className="flex items-center space-x-4">
            <span className="flex items-center space-x-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" aria-hidden="true"></span>
              <span>Development Sandbox Active</span>
            </span>
          </div>
        </div>
      </footer>

    </div>
  );
}

export default App;
