import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import URLTable from '../components/URLTable';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateURLModal from '../components/CreateURLModal';
import QRModal from '../components/QRModal';
import EditURLModal from '../components/EditURLModal';
import DeleteConfirmModal from '../components/DeleteConfirmModal';
import URLDetailModal from '../components/URLDetailModal';
import { urlService } from '../services/urlService';
import { Plus, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react';

const URLs = () => {
  const location = useLocation();

  // Layout state
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [urls, setUrls] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'active', 'inactive'

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(
    location.search.includes('action=create')
  );
  const [selectedQRUrl, setSelectedQRUrl] = useState(null);
  const [selectedEditUrl, setSelectedEditUrl] = useState(null);
  const [selectedDeleteUrl, setSelectedDeleteUrl] = useState(null);
  const [selectedViewUrlId, setSelectedViewUrlId] = useState(null);

  const fetchURLs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await urlService.list({ page, size: pageSize });
      setUrls(data.items || []);
      setTotalPages(data.pages || 1);
      setTotalCount(data.total || 0);
    } catch (err) {
      setError(err.customMessage || 'Failed to load URLs.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    fetchURLs();
  }, [fetchURLs]);

  // Client-side search and filter for responsive instant feedback
  const filteredURLs = urls.filter((url) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      url.original_url?.toLowerCase().includes(q) ||
      url.short_code?.toLowerCase().includes(q) ||
      url.custom_alias?.toLowerCase().includes(q) ||
      url.title?.toLowerCase().includes(q);

    if (!matchesSearch) return false;

    const st = url.status || (
      !url.is_active ? 'disabled' : (url.expires_at && new Date(url.expires_at) <= new Date() ? 'expired' : 'active')
    );

    if (statusFilter === 'active') return st === 'active';
    if (statusFilter === 'expired') return st === 'expired';
    if (statusFilter === 'disabled') return st === 'disabled';
    return true;
  });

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
          pageTitle="My Shortened URLs"
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
        />

        <main className="flex-1 p-4 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* Header Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">My URLs</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage, edit, generate QR codes, and view real-time click stats.
              </p>
            </div>

            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.01]"
            >
              <Plus className="w-4 h-4" />
              <span>Create Short URL</span>
            </button>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by URL, alias, short code, or title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 outline-none transition-all"
              />
            </div>

            {/* Filter Dropdown */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-44">
                <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full bg-white border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-slate-700 outline-none appearance-none transition-all"
                >
                  <option value="all">All Links</option>
                  <option value="active">Active Links</option>
                  <option value="expired">Expired Links</option>
                  <option value="disabled">Disabled Links</option>
                </select>
              </div>
            </div>
          </div>

          <ErrorMessage message={error} onClose={() => setError(null)} />

          {/* Loading / Table / Empty States */}
          {loading ? (
            <LoadingSpinner message="Fetching your URL library..." />
          ) : filteredURLs.length === 0 ? (
            <EmptyState
              title={searchQuery || statusFilter !== 'all' ? 'No matching URLs found' : 'No URLs created yet'}
              message={
                searchQuery || statusFilter !== 'all'
                  ? 'Try adjusting your search query or filter settings.'
                  : 'Start shortening long URLs to track clicks, generate QR codes, and analyze traffic.'
              }
              onAction={() => setIsCreateModalOpen(true)}
            />
          ) : (
            <div className="space-y-4">
              <URLTable
                urls={filteredURLs}
                onView={(id) => setSelectedViewUrlId(id)}
                onEdit={(url) => setSelectedEditUrl(url)}
                onDelete={(url) => setSelectedDeleteUrl(url)}
                onQR={(url) => setSelectedQRUrl(url)}
              />

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between bg-white px-4 py-3 rounded-xl border border-slate-200/80 text-xs font-medium text-slate-600">
                  <span>
                    Showing Page <strong className="text-slate-900">{page}</strong> of{' '}
                    <strong className="text-slate-900">{totalPages}</strong> (Total {totalCount})
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {isCreateModalOpen && (
        <CreateURLModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={() => fetchURLs()}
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
          onSuccess={() => fetchURLs()}
        />
      )}

      {selectedDeleteUrl && (
        <DeleteConfirmModal
          isOpen={!!selectedDeleteUrl}
          onClose={() => setSelectedDeleteUrl(null)}
          urlObj={selectedDeleteUrl}
          onSuccess={() => fetchURLs()}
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

export default URLs;
