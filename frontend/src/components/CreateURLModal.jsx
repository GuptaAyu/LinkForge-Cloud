import React, { useState } from 'react';
import { X, PlusCircle, Check, Copy, ExternalLink, QrCode, Loader2, Sparkles } from 'lucide-react';
import { urlService } from '../services/urlService';
import ErrorMessage from './ErrorMessage';
import QRModal from './QRModal';

const CreateURLModal = ({ isOpen, onClose, onSuccess }) => {
  const [originalUrl, setOriginalUrl] = useState('');
  const [customAlias, setCustomAlias] = useState('');
  const [title, setTitle] = useState('');
  const [expirationOption, setExpirationOption] = useState('never'); // 'never' | 'custom'
  const [expireDate, setExpireDate] = useState('');
  const [expireTime, setExpireTime] = useState('');
  const [isPublic, setIsPublic] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [createdUrl, setCreatedUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setCreatedUrl(null);

    try {
      let formattedUrl = originalUrl.trim();
      if (!/^https?:\/\//i.test(formattedUrl)) {
        formattedUrl = `https://${formattedUrl}`;
      }

      let isoExpiry = null;
      if (expirationOption === 'custom') {
        if (!expireDate || !expireTime) {
          setError('Please select both expiration date and time.');
          setLoading(false);
          return;
        }

        const selectedDT = new Date(`${expireDate}T${expireTime}`);
        if (isNaN(selectedDT.getTime())) {
          setError('Invalid expiration date or time format.');
          setLoading(false);
          return;
        }

        if (selectedDT <= new Date()) {
          setError('Expiration date and time must be in the future.');
          setLoading(false);
          return;
        }

        isoExpiry = selectedDT.toISOString();
      }

      const result = await urlService.create({
        original_url: formattedUrl,
        custom_alias: customAlias.trim() || null,
        title: title.trim() || null,
        expires_at: isoExpiry,
        is_public: isPublic,
      });

      setCreatedUrl(result);
      if (onSuccess) onSuccess(result);
    } catch (err) {
      setError(err.customMessage || 'Failed to create short URL');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!createdUrl?.short_url) return;
    navigator.clipboard.writeText(createdUrl.short_url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReset = () => {
    setOriginalUrl('');
    setCustomAlias('');
    setTitle('');
    setExpirationOption('never');
    setExpireDate('');
    setExpireTime('');
    setIsPublic(true);
    setCreatedUrl(null);
    setError(null);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
        <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-indigo-600" />
              <h3 className="font-bold text-slate-800 text-base">Create Short URL</h3>
            </div>
            <button
              onClick={() => {
                handleReset();
                onClose();
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Success Banner State */}
          {createdUrl ? (
            <div className="p-6 space-y-5 animate-fadeIn">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-5 text-center space-y-3">
                <div className="w-10 h-10 bg-emerald-500 text-white rounded-full flex items-center justify-center mx-auto shadow-md shadow-emerald-500/20">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h4 className="text-base font-bold text-emerald-900">URL Created Successfully!</h4>

                <div className="bg-white border border-emerald-200 rounded-xl p-3 shadow-inner">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Original Destination
                  </span>
                  <p className="text-xs text-slate-700 truncate font-mono">{createdUrl.original_url}</p>
                </div>

                <div className="bg-white border border-indigo-200 rounded-xl p-3 shadow-xs">
                  <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wider block mb-1">
                    Shortened URL
                  </span>
                  <a
                    href={createdUrl.short_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-mono font-bold text-indigo-700 hover:underline block truncate"
                  >
                    {createdUrl.short_url}
                  </a>
                </div>

                {/* Actions Toolbar */}
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied ✓' : 'Copy Link'}</span>
                  </button>

                  <a
                    href={createdUrl.short_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-xl transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Link</span>
                  </a>

                  <button
                    onClick={() => setShowQR(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition-colors"
                  >
                    <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                    <span>QR Code</span>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={handleReset}
                  className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-xl transition-colors"
                >
                  Create Another URL
                </button>
                <button
                  onClick={() => {
                    handleReset();
                    onClose();
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold rounded-xl transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Creation Form */
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <ErrorMessage message={error} onClose={() => setError(null)} />

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Original URL <span className="text-rose-500">*</span>
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://example.com/very/long/destination/path"
                  value={originalUrl}
                  onChange={(e) => setOriginalUrl(e.target.value)}
                  className="w-full border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 outline-none transition-all placeholder:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Optional Custom Alias
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-xs font-mono text-slate-400 select-none">
                    linkforge.dev/
                  </span>
                  <input
                    type="text"
                    placeholder="my-custom-link"
                    value={customAlias}
                    onChange={(e) => setCustomAlias(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                    className="w-full border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl pl-24 pr-3 py-2.5 text-sm text-slate-800 outline-none transition-all placeholder:text-slate-400 font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Alphanumeric characters, dashes, or underscores (3-50 chars).</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Title / Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Product Launch Post"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl px-3.5 py-2 text-sm text-slate-800 outline-none transition-all placeholder:text-slate-400"
                />
              </div>

              {/* Expiration Section */}
              <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl space-y-3">
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Expiration
                </label>
                <div className="flex items-center gap-6 text-xs font-medium text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="expirationOption"
                      value="never"
                      checked={expirationOption === 'never'}
                      onChange={() => setExpirationOption('never')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Never expires</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="expirationOption"
                      value="custom"
                      checked={expirationOption === 'custom'}
                      onChange={() => setExpirationOption('custom')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Set expiration</span>
                  </label>
                </div>

                {expirationOption === 'custom' && (
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/60 animate-fadeIn">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Expiration Date <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={expireDate}
                        onChange={(e) => setExpireDate(e.target.value)}
                        className="w-full border border-slate-300 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Expiration Time <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={expireTime}
                        onChange={(e) => setExpireTime(e.target.value)}
                        className="w-full border border-slate-300 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-1 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">Public Link</span>
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                />
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.01]"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Shorten URL</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* QR Modal nested if requested */}
      {showQR && createdUrl && (
        <QRModal isOpen={showQR} onClose={() => setShowQR(false)} urlObj={createdUrl} />
      )}
    </>
  );
};

export default CreateURLModal;
