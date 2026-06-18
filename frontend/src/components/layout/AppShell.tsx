'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../../hooks/useAuth';
import { getCookie } from '../../services/api';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { creator, logout, loading } = useAuth(true);
  const pathname = usePathname();
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [newProgramDesc, setNewProgramDesc] = useState('');
  const [newProgramCover, setNewProgramCover] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const navItems = [
    { name: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
    { name: 'Programs', href: '/programs', icon: 'grid_view' },
    { name: 'Audit Logs', href: '/audit-logs', icon: 'history' },
  ];

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProgramName.trim()) return;

    setIsSubmitting(true);
    setError('');

    try {
      const token = getCookie('wellspring_token');
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
      const res = await fetch(`${baseUrl}/programs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newProgramName,
          description: newProgramDesc,
          cover_img: newProgramCover || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to create program');
      }

      // Success
      setNewProgramName('');
      setNewProgramDesc('');
      setNewProgramCover('');
      setShowCreateModal(false);
      
      // Refresh the page to show new program
      window.location.reload();
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar - Width 280px */}
      <aside className="w-[280px] bg-[#f2ede9] border-r border-outline/20 flex flex-col justify-between fixed top-0 bottom-0 left-0 z-20">
        <div>
          {/* Logo & Brand */}
          <div className="p-6 flex items-center gap-3">
            <span className="material-symbols-outlined text-primary text-3xl font-semibold">
              spa
            </span>
            <span className="font-display font-bold text-xl text-primary tracking-wide">
              Wellspring
            </span>
          </div>

          {/* Create Program CTA */}
          <div className="px-4 mb-6">
            <button
              onClick={() => setShowCreateModal(true)}
              className="w-full py-3 px-4 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl transition duration-200 flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">add</span>
              Create Program
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="px-3 space-y-1">
            {navItems.map((item) => {
              const isActive = pathname === item.href || pathname?.startsWith(item.href + '/');
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-4 px-4 py-3 rounded-xl font-medium transition duration-200 ${
                    isActive
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-secondary hover:bg-primary/5 hover:text-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-xl">{item.icon}</span>
                  {item.name}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-outline/10">
          <button
            onClick={logout}
            className="w-full flex items-center gap-4 px-4 py-3 rounded-xl text-error hover:bg-error-container/20 font-medium transition duration-200 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">logout</span>
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 pl-[280px] flex flex-col min-h-screen">
        {/* Sticky Header */}
        <header className="sticky top-0 bg-background/80 backdrop-blur-md border-b border-outline/10 h-20 px-8 flex items-center justify-between z-10">
          {/* Search bar */}
          <div className="relative w-80">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline/70 text-lg">
              search
            </span>
            <input
              type="text"
              placeholder="Search programs or sessions..."
              className="w-full pl-10 pr-4 py-2 bg-surface-container rounded-xl border border-transparent focus:border-primary/30 focus:bg-background outline-none transition text-sm font-medium"
            />
          </div>

          {/* User profile avatar slot */}
          {creator && (
            <div className="relative">
              <button
                onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                className="flex items-center gap-3 cursor-pointer group"
              >
                <div className="text-right">
                  <div className="font-display font-semibold text-sm text-foreground group-hover:text-primary transition">
                    {creator.creator_name}
                  </div>
                  <div className="text-xs text-outline font-medium">
                    {creator.brand_name}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-full bg-secondary-container overflow-hidden border border-primary/20 flex items-center justify-center">
                  {creator.creator_profile_image ? (
                    <img
                      src={creator.creator_profile_image}
                      alt={creator.creator_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="material-symbols-outlined text-primary text-xl">
                      person
                    </span>
                  )}
                </div>
              </button>

              {/* Profile Dropdown */}
              {showProfileDropdown && (
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-outline/10 py-1 z-30">
                  <div className="px-4 py-2 border-b border-outline/10 text-xs text-outline font-bold">
                    TENANT ID:
                    <div className="text-[10px] select-all font-mono font-normal truncate text-secondary">
                      {creator.id}
                    </div>
                  </div>
                  <button
                    onClick={logout}
                    className="w-full text-left px-4 py-3 text-sm text-error hover:bg-error-container/20 flex items-center gap-3 transition font-medium cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">logout</span>
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          )}
        </header>

        {/* Dynamic Inner Page Content */}
        <main className="flex-1 p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Create Program Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-primary/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-outline/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-outline/10 flex items-center justify-between">
              <h3 className="font-display font-bold text-xl text-primary">Create Program</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-outline hover:text-foreground cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleCreateProgram} className="p-6 space-y-4">
              {error && (
                <div className="p-3 bg-error-container text-error rounded-xl text-sm font-medium border border-error/20">
                  {error}
                </div>
              )}
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Program Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 30-Day Sleep Reset"
                  value={newProgramName}
                  onChange={(e) => setNewProgramName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Description</label>
                <textarea
                  placeholder="Describe your program..."
                  rows={3}
                  value={newProgramDesc}
                  onChange={(e) => setNewProgramDesc(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm resize-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Cover Image URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={newProgramCover}
                  onChange={(e) => setNewProgramCover(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>
              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-5 py-2.5 border border-outline/30 rounded-xl font-medium text-sm text-secondary hover:bg-surface-container transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-hover transition disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Creating...' : 'Create Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
