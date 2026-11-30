import React, { useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Edit2,
  Trash2,
  BarChart2,
  Eye,
  Calendar,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const getURLStatus = (url) => {
  if (!url) return 'disabled';
  if (url.status) return url.status;
  if (!url.is_active) return 'disabled';
  if (url.expires_at && new Date(url.expires_at) <= new Date()) return 'expired';
  return 'active';
};

export const renderStatusBadge = (url) => {
  const status = getURLStatus(url);

  if (status === 'disabled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        <span className="w-2 h-2 rounded-full bg-slate-400"></span>
        Disabled
      </span>
    );
  }

  if (status === 'expired') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        <span className="w-2 h-2 rounded-full bg-rose-500"></span>
        Expired
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
      Active
    </span>
  );
};

export const formatExpirationDate = (expiresAt) => {
  if (!expiresAt) return 'Never';
  const d = new Date(expiresAt);
  if (isNaN(d.getTime())) return 'Never';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const URLTable = ({
  urls = [],
  onView,
  onEdit,
  onDelete,
  onQR,
}) => {
  const [copiedId, setCopiedId] = useState(null);

  const handleCopy = (id, shortUrl) => {
    navigator.clipboard.writeText(shortUrl);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (!urls.length) return null;

  return (
    <div className="w-full overflow-hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 font-semibold uppercase tracking-wider">
              <th className="py-3.5 px-4">Original URL / Title</th>
              <th className="py-3.5 px-4">Short URL</th>
              <th className="py-3.5 px-4 text-center">Clicks</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {urls.map((url) => {
              const displayShort =
                url.short_url || `http://localhost:8000/${url.custom_alias || url.short_code}`;
              const isCopied = copiedId === url.id;

              return (
                <tr key={url.id} className="hover:bg-slate-50/60 transition-colors group">
                  {/* Original URL & Title */}
                  <td className="py-3.5 px-4 max-w-xs">
                    {url.title && (
                      <div className="font-semibold text-slate-800 truncate mb-0.5" title={url.title}>
                        {url.title}
                      </div>
                    )}
                    <div
                      className="text-slate-500 font-mono truncate text-[11px] hover:text-slate-700"
                      title={url.original_url}
                    >
                      {url.original_url}
                    </div>
                  </td>

                  {/* Short URL */}
                  <td className="py-3.5 px-4 font-mono font-medium text-indigo-600 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <a
                        href={displayShort}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline text-indigo-700 font-bold"
                      >
                        /{url.custom_alias || url.short_code}
                      </a>
                      {url.custom_alias && (
                        <span className="text-[10px] bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded font-semibold">
                          Custom
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Clicks */}
                  <td className="py-3.5 px-4 text-center whitespace-nowrap">
                    <span className="font-bold text-slate-800 bg-slate-100 px-2 py-1 rounded-lg">
                      {url.click_count || 0}
                    </span>
                  </td>

                  {/* Status & Expiration */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex flex-col gap-1">
                      {renderStatusBadge(url)}
                      <span className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        Expiration: {formatExpirationDate(url.expires_at)}
                      </span>
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      {/* Copy */}
                      <button
                        onClick={() => handleCopy(url.id, displayShort)}
                        className={`p-1.5 rounded-lg border transition-all text-xs font-semibold flex items-center gap-1 ${
                          isCopied
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                        title="Copy short link"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span className="hidden xl:inline">{isCopied ? 'Copied ✓' : 'Copy'}</span>
                      </button>

                      {/* Open */}
                      <a
                        href={displayShort}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                        title="Open short link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      {/* View Details */}
                      <button
                        onClick={() => onView(url.id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
                        title="View details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      {/* QR Code */}
                      <button
                        onClick={() => onQR(url)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
                        title="QR Code"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>

                      {/* Analytics */}
                      <Link
                        to={`/analytics?code=${url.custom_alias || url.short_code}`}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                        title="Analytics"
                      >
                        <BarChart2 className="w-3.5 h-3.5" />
                      </Link>

                      {/* Edit */}
                      <button
                        onClick={() => onEdit(url)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
                        title="Edit link"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {/* Delete */}
                      <button
                        onClick={() => onDelete(url)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                        title="Delete link"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Responsive Cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {urls.map((url) => {
          const displayShort =
            url.short_url || `http://localhost:8000/${url.custom_alias || url.short_code}`;
          const isCopied = copiedId === url.id;

          return (
            <div key={url.id} className="p-4 space-y-3 bg-white">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {url.title && (
                    <h4 className="font-bold text-slate-800 text-sm truncate">{url.title}</h4>
                  )}
                  <p className="text-xs text-slate-500 font-mono truncate">{url.original_url}</p>
                </div>
                {renderStatusBadge(url)}
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/60 flex items-center justify-between">
                <a
                  href={displayShort}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs font-bold text-indigo-700 hover:underline truncate"
                >
                  {displayShort}
                </a>
                <span className="text-xs font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
                  {url.click_count || 0} clicks
                </span>
              </div>

              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                Expiration: {formatExpirationDate(url.expires_at)}
              </div>

              {/* Action Buttons Toolbar */}
              <div className="flex items-center justify-between pt-1 gap-1 flex-wrap">
                <button
                  onClick={() => handleCopy(url.id, displayShort)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                    isCopied
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isCopied ? 'Copied ✓' : 'Copy'}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onView(url.id)}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
                    title="View details"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => onQR(url)}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
                    title="QR Code"
                  >
                    <QrCode className="w-4 h-4" />
                  </button>

                  <Link
                    to={`/analytics?code=${url.custom_alias || url.short_code}`}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-indigo-50 hover:text-indigo-600"
                    title="Analytics"
                  >
                    <BarChart2 className="w-4 h-4" />
                  </Link>

                  <button
                    onClick={() => onEdit(url)}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
                    title="Edit"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => onDelete(url)}
                    className="p-1.5 border border-slate-200 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default URLTable;
