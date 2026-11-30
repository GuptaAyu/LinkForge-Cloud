import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import CreateURLModal from '../components/CreateURLModal';
import { useAuth } from '../context/AuthContext';
import { User as UserIcon, Mail, Shield, CheckCircle, LogOut } from 'lucide-react';

const Profile = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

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
          pageTitle="User Profile"
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
        />

        <main className="flex-1 p-4 lg:p-8 max-w-2xl w-full mx-auto space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 shadow-xs space-y-6 animate-fadeIn">
            {/* Header Avatar & Info */}
            <div className="flex items-center gap-4 pb-6 border-b border-slate-100">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white font-bold text-xl flex items-center justify-center shadow-lg shadow-indigo-600/30 uppercase">
                {user?.full_name ? user.full_name.substring(0, 2) : user?.email?.substring(0, 2)}
              </div>

              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {user?.full_name || 'LinkForge User'}
                </h2>
                <p className="text-xs text-slate-500 font-medium">{user?.email}</p>
              </div>
            </div>

            {/* Profile Fields List */}
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Email Address
                </label>
                <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800">
                  <Mail className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{user?.email}</span>
                </div>
              </div>

              {user?.full_name && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Full Name
                  </label>
                  <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800">
                    <UserIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>{user.full_name}</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Role
                  </label>
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 uppercase">
                    <Shield className="w-4 h-4 text-indigo-600" />
                    <span>{user?.role || 'user'}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Account Status
                  </label>
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800">
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                    <span className="text-emerald-700">Active</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Logout Action */}
            <div className="pt-6 border-t border-slate-100 flex justify-end">
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold px-5 py-2.5 rounded-xl transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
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

export default Profile;
