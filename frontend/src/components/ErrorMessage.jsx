import React from 'react';
import { AlertCircle, X } from 'lucide-react';

const ErrorMessage = ({ message, onClose, title = 'Error' }) => {
  if (!message) return null;

  return (
    <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 mb-4 text-rose-800 flex items-start gap-3 shadow-sm transition-all animate-fadeIn">
      <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
      <div className="flex-1 text-sm font-medium">
        <span className="font-semibold">{title}: </span>
        {message}
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="text-rose-500 hover:text-rose-800 transition-colors p-0.5 rounded-lg hover:bg-rose-100"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export default ErrorMessage;
