import React, { useState } from 'react';
import { Trash2, AlertTriangle, Loader2 } from 'lucide-react';
import { urlService } from '../services/urlService';
import ErrorMessage from './ErrorMessage';

const DeleteConfirmModal = ({ isOpen, onClose, urlObj, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  if (!isOpen || !urlObj) return null;

  const handleDelete = async () => {
    setLoading(true);
    setError(null);
    try {
      await urlService.delete(urlObj.id);
      if (onSuccess) onSuccess(urlObj.id);
      onClose();
    } catch (err) {
      setError(err.customMessage || 'Failed to delete shortened URL');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-100 overflow-hidden p-6 text-center">
        <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <h3 className="text-lg font-bold text-slate-800 mb-2">Delete Shortened URL?</h3>
        <p className="text-sm text-slate-500 mb-4 leading-relaxed">
          Are you sure you want to delete this shortened URL? Anyone using this link will no longer be redirected.
        </p>

        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 mb-5 text-xs font-mono text-indigo-700 font-semibold truncate">
          {urlObj.short_url || `http://localhost:8000/${urlObj.custom_alias || urlObj.short_code}`}
        </div>

        <ErrorMessage message={error} onClose={() => setError(null)} />

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl shadow-xs transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmModal;
