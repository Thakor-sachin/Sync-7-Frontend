import React, { useState, useEffect } from 'react';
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
  Fingerprint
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
  
  // Successful share output
  const [createdShare, setCreatedShare] = useState(null); // { pin, share_type, expires_at, file_name }
  const [copiedPin, setCopiedPin] = useState(false);

  // Retrieving states
  const [pinInput, setPinInput] = useState('');
  const [isRetrieving, setIsRetrieving] = useState(false);
  const [retrieveError, setRetrieveError] = useState(null);
  const [retrievedShare, setRetrievedShare] = useState(null); // { pin, share_type, content, file_name, file_size, expires_at }
  const [copiedContent, setCopiedContent] = useState(false);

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

  // Handle Share Retrieval
  const handleRetrieveSubmit = async (e) => {
    e.preventDefault();
    if (pinInput.length !== 4) return;

    setIsRetrieving(true);
    setRetrieveError(null);
    setRetrievedShare(null);
    try {
      const data = await retrieveShare(pinInput);
      setRetrievedShare(data);
      setPinInput(''); // Clear input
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
  };

  // Privacy Toolkit callbacks back into main share/retrieve flow
  const handleSendSanitizedFileToShare = (cleanedFile) => {
    if (!cleanedFile) return;
    setCreatedShare(null);
    setShareError(null);
    setActiveTab('file');
    setSelectedFile(cleanedFile);
    setActiveView('share');
  };

  const handleSendTextToShare = (payloadText) => {
    setCreatedShare(null);
    setShareError(null);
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
    <div className="border-t border-gray-800/80 pt-3">
      <button
        type="button"
        onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
        className="w-full flex items-center justify-between text-xs font-semibold text-gray-400 hover:text-white transition-colors duration-200 py-1"
      >
        <span>Advanced Security</span>
        <span className="text-xs">{isAdvancedOpen ? '▲' : '▼'}</span>
      </button>

      <div 
        className={`grid transition-all duration-300 ease-in-out ${
          isAdvancedOpen ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden space-y-4">
          
          {/* Maximum Retrievals */}
          <div className="space-y-2 bg-gray-900/40 border border-gray-800/80 p-3.5 rounded-xl">
            <label className="text-xs font-semibold text-gray-300 block">
              Maximum Retrievals
            </label>
            
            <div className="flex items-center space-x-6 text-xs text-gray-300 pt-1">
              <label className="flex items-center space-x-2 cursor-pointer select-none">
                <input 
                  type="radio" 
                  name={`retrievalType-${activeTab}`} 
                  value="unlimited"
                  checked={retrievalType === 'unlimited'}
                  onChange={() => handleRetrievalTypeChange('unlimited')}
                  className="w-4 h-4 text-blue-600 bg-gray-900 border-gray-700 focus:ring-blue-500"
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
                  className="w-4 h-4 text-blue-600 bg-gray-900 border-gray-700 focus:ring-blue-500"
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
                  value={maxRetrievals}
                  onChange={handleMaxRetrievalsChange}
                  onKeyDown={(e) => {
                    if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  placeholder="Enter maximum retrievals"
                  className={`w-full bg-[#0b0f19] border ${
                    retrievalValidationError ? 'border-red-500' : 'border-gray-800'
                  } rounded-lg px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-blue-500 outline-none transition`}
                />
                {retrievalValidationError && (
                  <p className="text-red-400 text-[11px] font-medium pt-1">
                    {retrievalValidationError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Expiration Time */}
          <div className="space-y-1.5 bg-gray-900/40 border border-gray-800/80 p-3.5 rounded-xl">
            <label className="text-xs font-semibold text-gray-300 block">
              Expiration Time
            </label>
            <select
              value={expirationTime}
              onChange={(e) => setExpirationTime(e.target.value)}
              className="w-full bg-[#0b0f19] border border-gray-800 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500 outline-none transition cursor-pointer"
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
                <option key={option} value={option} className="bg-[#0b0f19] text-white">
                  {option}
                </option>
              ))}
            </select>
          </div>

          {/* Delete After Final Retrieval */}
          <div className="bg-gray-900/40 border border-gray-800/80 p-3.5 rounded-xl">
            <label className="flex items-center space-x-2.5 cursor-pointer select-none text-xs text-gray-300 font-medium">
              <input 
                type="checkbox"
                checked={deleteAfterFinal}
                onChange={(e) => setDeleteAfterFinal(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 bg-gray-900 border-gray-700 focus:ring-blue-500"
              />
              <span>Delete After Final Retrieval</span>
            </label>
          </div>

          {/* Preserve Original Image Quality */}
          <div className="bg-gray-900/40 border border-gray-800/80 p-3.5 rounded-xl space-y-1">
            <label className="flex items-center space-x-2.5 cursor-pointer select-none text-xs text-gray-300 font-medium">
              <input 
                type="checkbox"
                checked={preserveQuality}
                onChange={(e) => setPreserveQuality(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 bg-gray-900 border-gray-700 focus:ring-blue-500"
              />
              <span>Preserve Original Image Quality</span>
            </label>
            <p className="text-[11px] text-gray-500 pl-6 leading-normal">
              Images will be stored and delivered without compression or quality loss.
            </p>
          </div>

        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0b0f19] text-gray-200 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      
      {/* Navigation */}
      <header className="border-b border-gray-800 bg-[#0e1726]/80 backdrop-blur-md sticky top-0 z-50 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap xl:flex-nowrap items-center justify-between xl:justify-start gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={() => setActiveView('share')}
            className="flex items-center space-x-2.5 text-left order-1 shrink-0 whitespace-nowrap"
          >
            <div className="bg-gradient-to-tr from-blue-600 to-indigo-600 p-2 rounded-xl shadow-lg shadow-blue-500/20">
              <Shield className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
            </div>
            <span className="font-outfit font-extrabold text-xl sm:text-2xl tracking-tight bg-gradient-to-r from-white via-gray-100 to-gray-400 bg-clip-text text-transparent">
              Sync 7
            </span>
          </button>

          {/* Privacy Toolkit View Switcher */}
          <nav className="w-full xl:w-auto xl:min-w-0 flex items-center gap-0.5 2xl:gap-1 bg-gray-900/70 border border-gray-800 p-1 rounded-2xl order-3 xl:order-2 overflow-x-auto md:flex-wrap md:justify-center xl:flex-nowrap xl:justify-start">
            {[
              { id: 'share', label: 'PIN Share', icon: Shield },
              { id: 'metadata-viewer', label: 'Show meta data', icon: FileSearch },
              { id: 'metadata-remover', label: 'Remove meta data', icon: Sparkles },
              { id: 'encryptor', label: 'Text Encrypt/Decrypt', icon: Lock },
              { id: 'ioc-defanger', label: 'IOC Defanger', icon: ShieldAlert },
              { id: 'payload-decoder', label: 'Payload Decoder', icon: Binary },
              { id: 'hash-verifier', label: 'Hash Verifier', icon: Fingerprint },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`flex items-center space-x-1 2xl:space-x-1.5 px-2 2xl:px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  activeView === id
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-gray-400 hover:text-white hover:bg-gray-800/60'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          {/* Health pill */}
          <div className="flex items-center space-x-2 bg-gray-900/60 border border-gray-800 px-3 py-1.5 rounded-full text-xs order-2 xl:order-3 xl:ml-auto shrink-0 whitespace-nowrap">
            <span className={`w-2 h-2 rounded-full ${health.status === 'healthy' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`}></span>
            <span className="text-gray-400 hidden sm:inline">System Status:</span>
            <span className={`font-semibold ${health.services?.database === 'healthy' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {health.services?.database === 'healthy' ? 'Healthy' : 'Degraded'}
            </span>
            <button
              onClick={getSystemStatus}
              disabled={healthLoading}
              className="hover:text-white text-gray-500 transition-colors duration-200 ml-1 p-0.5 rounded-md hover:bg-gray-800"
              title="Refresh Status"
            >
              <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {activeView !== 'share' ? (
        <main className="max-w-7xl mx-auto px-6 py-10 flex-1 w-full">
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
      <main className="max-w-7xl mx-auto px-6 py-12 flex-1 w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Side: Welcome and status */}
        <section className="lg:col-span-5 space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center space-x-2 bg-blue-500/10 border border-blue-500/20 text-blue-400 px-3 py-1 rounded-full text-xs font-semibold">
              <Layers className="h-3 w-3" />
              <span>Sync 7 Services Active</span>
            </div>
            <h1 className="text-4xl sm:text-5xl font-outfit font-black tracking-tight text-white leading-tight">
              Secure, Temporary <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
                PIN-Based Sharing
              </span>
            </h1>
            <p className="text-gray-400 text-base leading-relaxed font-outfit">
              Upload files or paste text snippets, generate a temporary 4-digit PIN, and share it. Anyone with the PIN can retrieve your shared payload instantly. No account, no links, and fully secure.
            </p>
          </div>

          {/* Infrastructure status indicators */}
          <div className="bg-[#161e31] border border-gray-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold tracking-wider uppercase text-gray-400 flex items-center space-x-2">
              <Server className="h-4 w-4 text-blue-400" />
              <span>System Status</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#0b0f19] border border-gray-800 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <Database className="h-5 w-5 text-indigo-400" />
                  <div>
                    <p className="text-xs text-gray-400 font-medium">Database</p>
                    <p className="text-sm font-bold text-white">
                      {health.services?.database === 'healthy' ? 'Connected' : 'Unavailable'}
                    </p>
                  </div>
                </div>
                {health.services?.database === 'healthy' ? (
                  <CheckCircle className="h-5 w-5 text-emerald-500" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-500" />
                )}
              </div>

              <div className="bg-[#0b0f19] border border-gray-800 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <Layers className="h-5 w-5 text-sky-400" />
                  <div>
                    <p className="text-xs text-gray-400 font-medium">Temporary Storage</p>
                    <p className="text-sm font-bold text-white">
                      Local disk
                    </p>
                  </div>
                </div>
                <CheckCircle className="h-5 w-5 text-emerald-500" />
              </div>
            </div>
          </div>
        </section>

        {/* Right Side: Operations Panel */}
        <section className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
          
          {/* SHARE MODULE */}
          <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 flex flex-col justify-between shadow-2xl relative overflow-hidden group min-h-[420px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-blue-600/5 rounded-full blur-2xl group-hover:bg-blue-600/10 transition-all duration-300"></div>
            
            {createdShare ? (
              // Success Screen
              <div className="flex flex-col justify-between h-full space-y-6">
                <div className="space-y-4 text-center">
                  <div className="inline-flex p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full mb-2">
                    <CheckCircle className="h-8 w-8" />
                  </div>
                  <h3 className="text-lg font-bold text-white font-outfit">Share Created Successfully!</h3>
                  <p className="text-xs text-gray-400">
                    Use the 4-digit PIN below to retrieve your shared {createdShare.share_type}.
                  </p>
                  
                  {/* PIN Display */}
                  <div className="bg-[#0b0f19] border border-gray-800 rounded-2xl py-6 px-4 max-w-[200px] mx-auto relative group/pin flex flex-col items-center justify-center">
                    <span className="text-4xl font-black font-outfit tracking-widest text-white">
                      {createdShare.pin}
                    </span>
                    <button 
                      onClick={copyPinToClipboard}
                      className="absolute right-3 bottom-3 p-1.5 rounded-lg bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700 transition"
                      title="Copy PIN"
                    >
                      {copiedPin ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-center space-x-2 text-[11px] text-gray-500 bg-gray-900/40 p-2.5 rounded-xl">
                    <Clock className="h-3.5 w-3.5 text-blue-400" />
                    <span>
                      Expires in {(createdShare.expiration_option || expirationTime).toLowerCase()}
                      {(() => {
                        const formatted = formatExpirationTime(createdShare.expires_at);
                        return formatted ? ` (${formatted})` : '';
                      })()}
                    </span>
                  </div>
                  <button 
                    onClick={handleResetShare}
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition-colors flex items-center justify-center space-x-2"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Share Another File/Text</span>
                  </button>
                </div>
              </div>
            ) : (
              // Sharing Form (Tabs)
              <div className="flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex space-x-2 bg-gray-900/60 p-1 rounded-xl border border-gray-800">
                      <button 
                        type="button"
                        onClick={() => { setActiveTab('text'); setShareError(null); }}
                        className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          activeTab === 'text' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Text</span>
                      </button>
                      <button 
                        type="button"
                        onClick={() => { setActiveTab('file'); setShareError(null); }}
                        className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          activeTab === 'file' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>File</span>
                      </button>
                    </div>
                  </div>

                  {shareError && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl mb-4 flex items-start space-x-2">
                      <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{shareError}</span>
                    </div>
                  )}

                  {activeTab === 'text' ? (
                    <form onSubmit={handleTextShareSubmit} className="space-y-4">
                      <label className="text-sm font-semibold text-white block">Paste text snippet</label>
                      <textarea 
                        value={textContent}
                        onChange={(e) => setTextContent(e.target.value)}
                        placeholder="Enter text content to share..." 
                        required
                        className="w-full h-36 bg-gray-900/40 border border-gray-800 rounded-xl p-4 text-sm text-white placeholder-gray-500 focus:border-blue-500 outline-none transition"
                      />

                      {renderAdvancedSecurity()}

                      <button 
                        type="submit"
                        disabled={isSubmitting || !textContent.trim()}
                        className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/40 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
                      >
                        {isSubmitting ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <span>Generate PIN</span>
                            <ChevronRight className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleFileShareSubmit} className="space-y-4">
                      <label className="text-sm font-semibold text-white block">Select a file</label>
                      
                      <div className="relative h-36 border-2 border-dashed border-gray-800 hover:border-blue-500/50 bg-gray-900/10 rounded-xl flex flex-col items-center justify-center p-4 transition-colors duration-200">
                        <input 
                          type="file" 
                          onChange={handleFileChange}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        {selectedFile ? (
                          <div className="text-center space-y-1">
                            <FileCheck className="h-8 w-8 text-emerald-400 mx-auto" />
                            <p className="text-xs text-white font-semibold truncate max-w-[200px]">{selectedFile.name}</p>
                            <p className="text-[10px] text-gray-500">{formatBytes(selectedFile.size)}</p>
                          </div>
                        ) : (
                          <div className="text-center space-y-1">
                            <Upload className="h-8 w-8 text-gray-500 mx-auto mb-1" />
                            <span className="text-xs text-gray-400 font-medium block">Click to select files</span>
                            <span className="text-[10px] text-gray-500 block">Up to 100MB</span>
                          </div>
                        )}
                      </div>

                      {renderAdvancedSecurity()}

                      <button 
                        type="submit"
                        disabled={isSubmitting || !selectedFile}
                        className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/40 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
                      >
                        {isSubmitting ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <span>Generate PIN</span>
                            <ChevronRight className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RETRIEVE MODULE */}
          <div className="bg-[#161e31] border border-gray-800 rounded-3xl p-6 flex flex-col justify-between shadow-2xl relative overflow-hidden group min-h-[420px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-600/5 rounded-full blur-2xl group-hover:bg-indigo-600/10 transition-all duration-300"></div>

            {retrievedShare ? (
              // Retrieved payload display
              <div className="flex flex-col justify-between h-full space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs text-gray-400 font-bold uppercase tracking-wider">
                      Shared {retrievedShare.share_type}
                    </span>
                    <span className="text-[10px] text-indigo-400 font-bold bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded">
                      PIN: {retrievedShare.pin}
                    </span>
                  </div>

                  {retrievedShare.share_type === 'text' ? (
                    <div className="space-y-3">
                      <label className="text-sm font-semibold text-white block">Shared text snippet</label>
                      <textarea 
                        readOnly 
                        value={retrievedShare.content || ''}
                        className="w-full h-36 bg-gray-900/40 border border-gray-800 rounded-xl p-4 text-sm text-gray-200 resize-none outline-none focus:border-indigo-500 transition"
                      />
                      <button 
                        onClick={copyContentToClipboard}
                        className="w-full bg-gray-800 hover:bg-gray-700 text-gray-200 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center space-x-2 transition"
                      >
                        {copiedContent ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied to Clipboard!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Snippet Content</span>
                          </>
                        )}
                      </button>
                      {isEncryptedSync7Payload(retrievedShare.content) && (
                        <button
                          type="button"
                          onClick={() => handleOpenDecryptorWithText(retrievedShare.content)}
                          className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center space-x-2 transition"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Decrypt in Text Encrypt/Decrypt</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4 p-4 bg-gray-900/40 border border-gray-800 rounded-2xl text-center">
                      <FileCheck className="h-10 w-10 text-indigo-400 mx-auto" />
                      <div>
                        <h4 className="text-sm font-bold text-white truncate max-w-[200px] mx-auto">
                          {retrievedShare.file_name}
                        </h4>
                        <p className="text-xs text-gray-500 mt-1">
                          Size: {formatBytes(retrievedShare.file_size)}
                        </p>
                      </div>
                      <a 
                        href={getDownloadUrl(retrievedShare.pin)}
                        download
                        className="inline-flex w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2.5 px-4 rounded-xl text-xs items-center justify-center space-x-2 transition"
                      >
                        <Download className="h-4 w-4" />
                        <span>Download Attachment</span>
                      </a>
                    </div>
                  )}
                </div>

                <button 
                  onClick={handleResetRetrieve}
                  className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Retrieve Another PIN</span>
                </button>
              </div>
            ) : (
              // PIN Retrieve Form
              <form onSubmit={handleRetrieveSubmit} className="flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center space-x-2 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 px-3 py-1.5 rounded-xl text-xs font-semibold w-max mb-6">
                    <Download className="h-3.5 w-3.5" />
                    <span>Retrieve Payload</span>
                  </div>

                  {retrieveError && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs p-3 rounded-xl mb-4 flex items-start space-x-2">
                      <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{retrieveError}</span>
                    </div>
                  )}

                  <div className="space-y-4">
                    <label className="text-sm font-semibold text-white block">Enter 4-digit PIN</label>
                    <div className="max-w-[200px] mx-auto py-4">
                      <input 
                        type="text" 
                        maxLength={4}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))} // numbers only
                        placeholder="0000"
                        className="w-full text-center bg-gray-900/40 border border-gray-800 text-3xl font-black font-outfit tracking-widest text-white py-3 rounded-2xl focus:border-indigo-500 outline-none transition"
                      />
                    </div>
                    <p className="text-[11px] text-gray-500 text-center leading-relaxed font-outfit">
                      Enter the secure temporary access PIN shared with you to download files or text.
                    </p>
                  </div>
                </div>

                <button 
                  type="submit"
                  disabled={isRetrieving || pinInput.length !== 4}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/40 text-indigo-300 font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center space-x-2"
                >
                  {isRetrieving ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>Retrieve Content</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

        </section>

      </main>
      )}

      {/* Footer */}
      <footer className="border-t border-gray-800 bg-[#070b13] px-6 py-6 text-center text-xs text-gray-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} Sync 7. All rights reserved.</p>
          <div className="flex items-center space-x-4">
            <span className="flex items-center space-x-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>Development Sandbox Active</span>
            </span>
          </div>
        </div>
      </footer>

    </div>
  );
}

export default App;
