import React from 'react';
import { Menu, X, Plus, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';

const Navbar = ({ pageTitle, isMobileOpen, setIsMobileOpen, onOpenCreateModal }) => {
  const { user } = useAuth();

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 sticky top-0 z-30 px-4 lg:px-8 flex items-center justify-between shadow-xs">
      <div className="flex items-center gap-3">
        {/* Mobile Hamburger Toggle */}
        <button
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden"
          aria-label="Toggle menu"
        >
          {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        {/* Page Title */}
        <h1 className="text-lg font-bold text-slate-800 tracking-tight">{pageTitle}</h1>
      </div>

      <div className="flex items-center gap-3">
        {/* Quick Add Link Button */}
        {onOpenCreateModal && (
          <button
            onClick={onOpenCreateModal}
            className="hidden sm:inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-2 rounded-xl shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Shorten Link</span>
          </button>
        )}

        {/* Profile Avatar Quick Link */}
        {user && (
          <Link
            to="/profile"
            className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 transition-colors border border-slate-200/60"
          >
            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
              {user.email.substring(0, 2).toUpperCase()}
            </div>
            <span className="text-xs font-medium text-slate-700 hidden md:inline max-w-[120px] truncate">
              {user.full_name || user.email}
            </span>
          </Link>
        )}
      </div>
    </header>
  );
};

export default Navbar;
