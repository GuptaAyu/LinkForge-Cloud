import React from 'react';
import { BarChart3 } from 'lucide-react';

const AnalyticsCard = ({ title, icon: Icon = BarChart3, items = [], emptyText = 'No data available' }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between">
      <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-slate-100">
        <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
          <Icon className="w-4 h-4" />
        </div>
        <h4 className="font-bold text-slate-800 text-sm">{title}</h4>
      </div>

      {!items || items.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400 italic">{emptyText}</div>
      ) : (
        <div className="space-y-3 flex-1">
          {items.map((item, idx) => {
            const label = item.label || 'Unknown';
            const count = item.count ?? 0;
            const percentage = item.percentage ?? 0;

            return (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate max-w-[180px]" title={label}>
                    {label}
                  </span>
                  <div className="flex items-center gap-2 font-mono text-slate-600">
                    <span className="font-semibold text-slate-900">{count}</span>
                    <span className="text-[10px] text-slate-400">({percentage}%)</span>
                  </div>
                </div>
                {/* Visual Progress Bar */}
                <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AnalyticsCard;
