import React, { useState, useEffect } from 'react';
import { X, ExternalLink, Copy, Check, Calendar, BarChart2, Shield, Loader2 } from 'lucide-react';
import { urlService } from '../services/urlService';
import ErrorMessage from './ErrorMessage';
import { renderStatusBadge, formatExpirationDate } from './URLTable';

const URLDetailModal = ({ isOpen, onClose, urlId }) => {
  const [urlObj, setUrlObj] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen || !urlId) return;

    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await urlService.getById(urlId);
        setUrlObj(data);
      } catch (err) {
        setError(err.customMessage || 'Failed to load URL details');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [isOpen, urlId]);

  if (!isOpen) return null;

  const handleCopy = () => {
    if (!urlObj?.short_url) return;
    navigator.clipboard.writeText(urlObj.short_url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <h3 className="font-bold text-slate-800 text-base">URL Details</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6">
          {loading && (
            <div className="py-8 flex flex-col items-center text-indigo-600">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-xs mt-2 text-slate-500">Fetching details...</span>
            </div>
          )}

          <ErrorMessage message={error} onClose={() => setError(null)} />

          {!loading && urlObj && (
            <div className="space-y-4">
              {/* Short URL Box */}
              <div className="bg-indigo-50/60 border border-indigo-100 rounded-xl p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wider block">Short Link</span>
                  <a
                    href={urlObj.short_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono font-bold text-indigo-700 hover:underline truncate block"
                  >
                    {urlObj.short_url}
                  </a>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={handleCopy}
                    className="p-2 bg-white rounded-lg border border-indigo-200 text-indigo-600 hover:bg-indigo-50 transition-colors text-xs font-semibold flex items-center gap-1"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied ✓' : 'Copy'}</span>
                  </button>
                  <a
                    href={urlObj.short_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* Title & Target URL */}
              <div>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Original Destination URL
                </span>
                <p className="text-xs font-medium text-slate-800 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 break-all">
                  {urlObj.original_url}
                </p>
              </div>

              {urlObj.title && (
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Title / Note
                  </span>
                  <p className="text-xs font-medium text-slate-700">{urlObj.title}</p>
                </div>
              )}

              {/* Grid Metrics */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/60">
                  <div className="flex items-center gap-1.5 text-slate-500 mb-1">
                    <BarChart2 className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="text-[11px] font-semibold">Total Clicks</span>
                  </div>
                  <span className="text-lg font-bold text-slate-800">{urlObj.click_count}</span>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/60">
                  <div className="flex items-center gap-1.5 text-slate-500 mb-1">
                    <Shield className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="text-[11px] font-semibold">Status</span>
                  </div>
                  {renderStatusBadge(urlObj)}
                </div>
              </div>

              {/* Expiry & Created Dates */}
              <div className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Created On:
                  </span>
                  <span className="font-medium text-slate-700">
                    {new Date(urlObj.created_at).toLocaleString()}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span>Expiration:</span>
                  <span className="font-medium text-slate-700">
                    {formatExpirationDate(urlObj.expires_at)}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 pt-3 border-t border-slate-100 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-700 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default URLDetailModal;
