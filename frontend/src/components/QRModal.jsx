import React, { useState, useEffect } from 'react';
import { X, Download, QrCode, AlertCircle, Loader2 } from 'lucide-react';
import { qrService } from '../services/qrService';

const QRModal = ({ isOpen, onClose, urlObj }) => {
  const [qrImageUrl, setQrImageUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const shortCode = urlObj?.custom_alias || urlObj?.short_code;

  useEffect(() => {
    if (!isOpen || !shortCode) return;

    let isMounted = true;
    let objectUrl = null;

    const fetchQR = async () => {
      setLoading(true);
      setError(null);
      try {
        const blob = await qrService.getQRCodeBlob(shortCode);
        objectUrl = window.URL.createObjectURL(blob);
        if (isMounted) {
          setQrImageUrl(objectUrl);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.customMessage || 'Failed to generate QR Code');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchQR();

    return () => {
      isMounted = false;
      if (objectUrl) {
        window.URL.revokeObjectURL(objectUrl);
      }
    };
  }, [isOpen, shortCode]);

  if (!isOpen || !urlObj) return null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await qrService.downloadQRCode(shortCode);
    } catch (err) {
      alert('Failed to download QR code');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-slate-800 text-base">QR Code</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 flex flex-col items-center justify-center text-center">
          <div className="w-full max-w-[200px] aspect-square bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-center overflow-hidden mb-4 relative shadow-inner">
            {loading && (
              <div className="flex flex-col items-center text-indigo-600 gap-2">
                <Loader2 className="w-8 h-8 animate-spin" />
                <span className="text-xs font-medium text-slate-500">Generating QR...</span>
              </div>
            )}

            {error && (
              <div className="p-3 text-rose-600 text-xs font-medium flex flex-col items-center">
                <AlertCircle className="w-6 h-6 mb-1" />
                <span>{error}</span>
              </div>
            )}

            {!loading && !error && qrImageUrl && (
              <img
                src={qrImageUrl}
                alt={`QR Code for ${urlObj.short_url}`}
                className="w-full h-full object-contain p-2"
              />
            )}
          </div>

          <div className="w-full bg-slate-100 rounded-xl p-2.5 mb-2 font-mono text-xs text-indigo-700 font-semibold truncate border border-slate-200/60">
            {urlObj.short_url || `http://localhost:8000/${shortCode}`}
          </div>

          <p className="text-xs text-slate-500 truncate max-w-full px-2 mb-6" title={urlObj.original_url}>
            Target: {urlObj.original_url}
          </p>

          {/* Action Buttons */}
          <div className="w-full flex gap-2">
            <button
              onClick={handleDownload}
              disabled={loading || !!error || downloading}
              className="flex-1 inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs py-2.5 px-4 rounded-xl shadow-sm transition-all"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Download QR</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QRModal;
