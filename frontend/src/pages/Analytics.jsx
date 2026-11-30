import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import AnalyticsCard from '../components/AnalyticsCard';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateURLModal from '../components/CreateURLModal';
import { urlService } from '../services/urlService';
import { analyticsService } from '../services/analyticsService';
import {
  BarChart3,
  MousePointerClick,
  Users,
  Globe,
  Monitor,
  Smartphone,
  Compass,
  Calendar,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';

const Analytics = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCode = searchParams.get('code') || '';

  // Layout state
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // URL list for dropdown selector
  const [urls, setUrls] = useState([]);
  const [selectedShortCode, setSelectedShortCode] = useState(initialCode);
  const [periodDays, setPeriodDays] = useState(30);

  // Analytics data state
  const [summary, setSummary] = useState(null);
  const [loadingUrls, setLoadingUrls] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [error, setError] = useState(null);

  // Fetch list of user's URLs to populate the select dropdown
  useEffect(() => {
    let isMounted = true;
    const fetchUserUrls = async () => {
      setLoadingUrls(true);
      try {
        const data = await urlService.list({ page: 1, size: 100 });
        if (isMounted) {
          const items = data.items || [];
          setUrls(items);
          if (!selectedShortCode && items.length > 0) {
            const firstCode = items[0].custom_alias || items[0].short_code;
            setSelectedShortCode(firstCode);
          }
        }
      } catch (err) {
        if (isMounted) {
          setError(err.customMessage || 'Failed to load URLs for analytics selector.');
        }
      } finally {
        if (isMounted) setLoadingUrls(false);
      }
    };

    fetchUserUrls();

    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch summary analytics whenever selected short code or period days change
  const fetchAnalytics = useCallback(async () => {
    if (!selectedShortCode) return;

    setLoadingAnalytics(true);
    setError(null);
    try {
      const data = await analyticsService.getSummary(selectedShortCode, periodDays);
      setSummary(data);
    } catch (err) {
      setError(err.customMessage || 'Failed to load analytics summary.');
      setSummary(null);
    } finally {
      setLoadingAnalytics(false);
    }
  }, [selectedShortCode, periodDays]);

  useEffect(() => {
    if (selectedShortCode) {
      fetchAnalytics();
      setSearchParams({ code: selectedShortCode });
    }
  }, [selectedShortCode, periodDays, fetchAnalytics, setSearchParams]);

  const selectedUrlObj = urls.find(
    (u) => (u.custom_alias || u.short_code) === selectedShortCode
  );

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
          pageTitle="Analytics Dashboard"
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
        />

        <main className="flex-1 p-4 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* Top URL Selection Control Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Link Analytics</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Real-time traffic performance, geographic distributions, and device metrics.
              </p>
            </div>

            {/* Select Dropdown */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {loadingUrls ? (
                <div className="text-xs text-slate-400">Loading URL list...</div>
              ) : (
                <div className="relative min-w-[240px]">
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Select URL
                  </label>
                  <select
                    value={selectedShortCode}
                    onChange={(e) => setSelectedShortCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none transition-all"
                  >
                    {urls.map((u) => {
                      const code = u.custom_alias || u.short_code;
                      return (
                        <option key={u.id} value={code}>
                          /{code} — {u.title || u.original_url.substring(0, 35)}...
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Time Horizon Selector */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Time Period
                </label>
                <select
                  value={periodDays}
                  onChange={(e) => setPeriodDays(Number(e.target.value))}
                  className="bg-slate-50 border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none transition-all"
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={30}>Last 30 Days</option>
                  <option value={90}>Last 90 Days</option>
                </select>
              </div>

              <button
                onClick={fetchAnalytics}
                disabled={loadingAnalytics}
                className="self-end p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl transition-colors border border-slate-200"
                title="Refresh analytics data"
              >
                <RefreshCw className={`w-4 h-4 ${loadingAnalytics ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <ErrorMessage message={error} onClose={() => setError(null)} />

          {/* Body Content */}
          {loadingAnalytics ? (
            <LoadingSpinner message="Gathering click analytics..." />
          ) : !urls.length ? (
            <EmptyState
              title="No URLs found"
              message="Create your first shortened link to start generating click analytics."
              onAction={() => setIsCreateModalOpen(true)}
            />
          ) : !summary ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-sm italic">
              Select a shortened URL above to view traffic analytics.
            </div>
          ) : (
            <div className="space-y-6 animate-fadeIn">
              {/* Short URL Banner */}
              <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white p-6 rounded-2xl border border-slate-800 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-widest block mb-1">
                    Analyzing Short Code
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-extrabold font-mono text-white">
                      http://localhost:8000/{summary.short_code}
                    </span>
                    <a
                      href={`http://localhost:8000/${summary.short_code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-indigo-600/30 hover:bg-indigo-600 rounded-lg text-indigo-300 transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                  {selectedUrlObj && (
                    <p className="text-xs text-slate-400 mt-1 truncate">
                      Target: {selectedUrlObj.original_url}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-6 bg-white/10 backdrop-blur-md px-5 py-3 rounded-xl border border-white/10 shrink-0">
                  <div>
                    <span className="text-[10px] text-slate-300 uppercase font-semibold block">Total Clicks</span>
                    <span className="text-2xl font-black text-white">{summary.total_clicks}</span>
                  </div>
                  <div className="w-px h-8 bg-white/20" />
                  <div>
                    <span className="text-[10px] text-slate-300 uppercase font-semibold block">Unique Visitors</span>
                    <span className="text-2xl font-black text-indigo-300">{summary.unique_visitors}</span>
                  </div>
                </div>
              </div>

              {/* Zero Click Alert */}
              {summary.total_clicks === 0 && (
                <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-4 text-amber-800 text-xs font-medium flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>No click data available yet. Share this short link to start capturing analytics events!</span>
                </div>
              )}

              {/* Dimension Breakdown Grid Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <AnalyticsCard
                  title="Top Countries"
                  icon={Globe}
                  items={summary.top_countries}
                  emptyText="No country geolocation data recorded yet"
                />

                <AnalyticsCard
                  title="Top Browsers"
                  icon={Monitor}
                  items={summary.top_browsers}
                  emptyText="No browser data recorded yet"
                />

                <AnalyticsCard
                  title="Operating Systems"
                  icon={Smartphone}
                  items={summary.top_os}
                  emptyText="No OS data recorded yet"
                />

                <AnalyticsCard
                  title="Device Types"
                  icon={Smartphone}
                  items={summary.top_devices}
                  emptyText="No device type data recorded yet"
                />

                <AnalyticsCard
                  title="Top Referrers"
                  icon={Compass}
                  items={summary.top_referrers}
                  emptyText="No referrer data recorded yet"
                />
              </div>

              {/* Daily Activity Stats Table */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                  <Calendar className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-bold text-slate-800 text-base">Daily Activity History</h3>
                </div>

                {!summary.daily_stats || summary.daily_stats.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 italic">
                    No daily click breakdown recorded yet for this period.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200/80">
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4 text-center">Total Clicks</th>
                          <th className="py-3 px-4 text-center">Unique Visitors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {summary.daily_stats.map((stat, i) => (
                          <tr key={i} className="hover:bg-slate-50/60 transition-colors">
                            <td className="py-3 px-4 font-semibold text-slate-700">{stat.date}</td>
                            <td className="py-3 px-4 text-center font-bold text-indigo-700">
                              {stat.clicks}
                            </td>
                            <td className="py-3 px-4 text-center font-semibold text-slate-600">
                              {stat.unique_visitors}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modal */}
      {isCreateModalOpen && (
        <CreateURLModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
        />
      )}
    </div>
  );
};

export default Analytics;
