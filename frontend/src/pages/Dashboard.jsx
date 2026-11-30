import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { urlService } from '../services/urlService';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import URLTable from '../components/URLTable';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import QRModal from '../components/QRModal';
import EditURLModal from '../components/EditURLModal';
import DeleteConfirmModal from '../components/DeleteConfirmModal';
import URLDetailModal from '../components/URLDetailModal';
import CreateURLModal from '../components/CreateURLModal';
import { Link } from 'react-router-dom';
import {
  Link as LinkIcon,
  MousePointerClick,
  Activity,
  PlusCircle,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Loader2,
  ArrowRight,
} from 'lucide-react';

const Dashboard = () => {
  const { user } = useAuth();

  // Layout state
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [urls, setUrls] = useState([]);
  const [totalUrls, setTotalUrls] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Quick Inline Create Form state
  const [originalUrl, setOriginalUrl] = useState('');
  const [customAlias, setCustomAlias] = useState('');
  const [title, setTitle] = useState('');
  const [expirationOption, setExpirationOption] = useState('never'); // 'never' | 'custom'
  const [expireDate, setExpireDate] = useState('');
  const [expireTime, setExpireTime] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [createdResult, setCreatedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedQRUrl, setSelectedQRUrl] = useState(null);
  const [selectedEditUrl, setSelectedEditUrl] = useState(null);
  const [selectedDeleteUrl, setSelectedDeleteUrl] = useState(null);
  const [selectedViewUrlId, setSelectedViewUrlId] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await urlService.list({ page: 1, size: 20 });
      setUrls(data.items || []);
      setTotalUrls(data.total || 0);
    } catch (err) {
      setError(err.customMessage || 'Failed to load dashboard URLs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Handle inline quick shorten form
  const handleInlineCreate = async (e) => {
    e.preventDefault();
    setCreateError(null);
    setCreatedResult(null);
    setCreateLoading(true);

    try {
      let formattedUrl = originalUrl.trim();
      if (!/^https?:\/\//i.test(formattedUrl)) {
        formattedUrl = `https://${formattedUrl}`;
      }

      let isoExpiry = null;
      if (expirationOption === 'custom') {
        if (!expireDate || !expireTime) {
          setCreateError('Please select both expiration date and time.');
          setCreateLoading(false);
          return;
        }

        const selectedDT = new Date(`${expireDate}T${expireTime}`);
        if (isNaN(selectedDT.getTime())) {
          setCreateError('Invalid expiration date or time format.');
          setCreateLoading(false);
          return;
        }

        if (selectedDT <= new Date()) {
          setCreateError('Expiration date and time must be in the future.');
          setCreateLoading(false);
          return;
        }

        isoExpiry = selectedDT.toISOString();
      }

      const result = await urlService.create({
        original_url: formattedUrl,
        custom_alias: customAlias.trim() || null,
        title: title.trim() || null,
        expires_at: isoExpiry,
      });

      setCreatedResult(result);
      setOriginalUrl('');
      setCustomAlias('');
      setTitle('');
      setExpirationOption('never');
      setExpireDate('');
      setExpireTime('');
      fetchDashboardData();
    } catch (err) {
      setCreateError(err.customMessage || 'Failed to shorten URL.');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleCopyResult = () => {
    if (!createdResult?.short_url) return;
    navigator.clipboard.writeText(createdResult.short_url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Calculate real metrics directly from backend data
  const totalClicks = urls.reduce((acc, curr) => acc + (curr.click_count || 0), 0);
  const activeCount = urls.filter((u) => u.is_active).length;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <Sidebar
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <Navbar
          pageTitle="Dashboard"
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
        />

        <main className="flex-1 p-4 lg:p-8 space-y-8 max-w-7xl w-full mx-auto">
          {/* Welcome Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-slate-800">
            <div>
              <div className="flex items-center gap-2 text-indigo-400 font-semibold text-xs uppercase tracking-wider mb-2">
                <span>🔗 LinkForge SaaS</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Welcome back, {user?.full_name || user?.email?.split('@')[0] || 'User'}!
              </h2>
              <p className="text-sm text-slate-300 mt-1 max-w-xl">
                Create, manage and analyze your shortened links with real-time analytics.
              </p>
            </div>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 text-white font-bold text-sm px-5 py-3 rounded-2xl shadow-lg shadow-indigo-500/25 transition-all hover:scale-105 active:scale-95 shrink-0"
            >
              <PlusCircle className="w-5 h-5" />
              <span>Create Short URL</span>
            </button>
          </div>

          {/* Real Metrics Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <LinkIcon className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Short URLs
                </span>
                <h3 className="text-2xl font-extrabold text-slate-900 mt-0.5">{totalUrls}</h3>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                <MousePointerClick className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Total Clicks
                </span>
                <h3 className="text-2xl font-extrabold text-slate-900 mt-0.5">{totalClicks}</h3>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Activity className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Active Links
                </span>
                <h3 className="text-2xl font-extrabold text-slate-900 mt-0.5">{activeCount}</h3>
              </div>
            </div>
          </div>

          {/* Prominent Create Short URL Form Section */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <h3 className="text-lg font-bold text-slate-900">Create a new Short URL</h3>
            </div>

            <ErrorMessage message={createError} onClose={() => setCreateError(null)} />

            {/* Created Success Banner */}
            {createdResult && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-3 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" /> URL Created Successfully!
                  </span>
                  <button
                    onClick={() => setCreatedResult(null)}
                    className="text-xs text-emerald-700 hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
                <div className="bg-white p-3 rounded-xl border border-emerald-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                      Shortened URL
                    </span>
                    <a
                      href={createdResult.short_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-mono font-bold text-indigo-700 hover:underline truncate block"
                    >
                      {createdResult.short_url}
                    </a>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleCopyResult}
                      className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-2 rounded-xl transition-colors"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied ✓' : 'Copy Link'}</span>
                    </button>
                    <a
                      href={createdResult.short_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 bg-slate-800 text-white hover:bg-slate-900 rounded-xl text-xs font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => setSelectedQRUrl(createdResult)}
                      className="p-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold"
                    >
                      <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleInlineCreate} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Original URL <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://example.com/very/long/path"
                    value={originalUrl}
                    onChange={(e) => setOriginalUrl(e.target.value)}
                    className="w-full border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-4 py-3 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Optional Custom Alias
                  </label>
                  <input
                    type="text"
                    placeholder="my-link"
                    value={customAlias}
                    onChange={(e) => setCustomAlias(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                    className="w-full border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-4 py-3 text-sm text-slate-900 outline-none transition-all font-mono placeholder:text-slate-400"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Title / Note (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Twitter Campaign"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-4 py-3 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Expiration Section */}
              <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-3">
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Expiration
                </label>
                <div className="flex items-center gap-6 text-xs font-medium text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dashboardExpirationOption"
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
                      name="dashboardExpirationOption"
                      value="custom"
                      checked={expirationOption === 'custom'}
                      onChange={() => setExpirationOption('custom')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Set expiration</span>
                  </label>
                </div>

                {expirationOption === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/60 animate-fadeIn">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Expiration Date <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={expireDate}
                        onChange={(e) => setExpireDate(e.target.value)}
                        className="w-full border border-slate-300 focus:border-indigo-500 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white"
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
                        className="w-full border border-slate-300 focus:border-indigo-500 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={createLoading || !originalUrl.trim()}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm py-3 px-6 rounded-xl shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.01]"
                >
                  {createLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>Shorten URL</span>
                </button>
              </div>
            </form>
          </div>

          {/* Recent URLs Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Recent URLs</h3>
              <Link
                to="/urls"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 hover:underline"
              >
                <span>View All URLs ({totalUrls})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <ErrorMessage message={error} onClose={() => setError(null)} />

            {loading ? (
              <LoadingSpinner message="Loading recent URLs..." />
            ) : (
              <URLTable
                urls={urls}
                onView={(id) => setSelectedViewUrlId(id)}
                onEdit={(url) => setSelectedEditUrl(url)}
                onDelete={(url) => setSelectedDeleteUrl(url)}
                onQR={(url) => setSelectedQRUrl(url)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      {isCreateModalOpen && (
        <CreateURLModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={() => fetchDashboardData()}
        />
      )}

      {selectedQRUrl && (
        <QRModal
          isOpen={!!selectedQRUrl}
          onClose={() => setSelectedQRUrl(null)}
          urlObj={selectedQRUrl}
        />
      )}

      {selectedEditUrl && (
        <EditURLModal
          isOpen={!!selectedEditUrl}
          onClose={() => setSelectedEditUrl(null)}
          urlObj={selectedEditUrl}
          onSuccess={() => fetchDashboardData()}
        />
      )}

      {selectedDeleteUrl && (
        <DeleteConfirmModal
          isOpen={!!selectedDeleteUrl}
          onClose={() => setSelectedDeleteUrl(null)}
          urlObj={selectedDeleteUrl}
          onSuccess={() => fetchDashboardData()}
        />
      )}

      {selectedViewUrlId && (
        <URLDetailModal
          isOpen={!!selectedViewUrlId}
          onClose={() => setSelectedViewUrlId(null)}
          urlId={selectedViewUrlId}
        />
      )}
    </div>
  );
};

export default Dashboard;
