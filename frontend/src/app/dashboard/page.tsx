'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppShell } from '../../components/layout/AppShell';
import { api } from '../../services/api';

interface Analytics {
  programs_count: number;
  sessions_count: number;
  logs_count: number;
}

interface Program {
  id: string;
  name: string;
  description: string;
  cover_img?: string;
  created_at: string;
  session_count: number;
}

interface AuditLog {
  id: string;
  action: string;
  target_type: string;
  target_id: string;
  details: any;
  timestamp: string;
}

export default function DashboardPage() {
  const [analytics, setAnalytics] = useState<Analytics>({ programs_count: 0, sessions_count: 0, logs_count: 0 });
  const [programs, setPrograms] = useState<Program[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Edit program state
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCover, setEditCover] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [analyticsData, programsData, logsData] = await Promise.all([
        api.get<Analytics>('/analytics'),
        api.get<Program[]>('/programs'),
        api.get<AuditLog[]>('/audit-logs?limit=5'),
      ]);
      setAnalytics(analyticsData);
      setPrograms(programsData);
      setLogs(logsData);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Failed to fetch dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDeleteProgram = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete program "${name}"? This will also delete all its sessions.`)) {
      return;
    }

    try {
      await api.delete(`/programs/${id}`);
      // Re-fetch data
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to delete program');
    }
  };

  const handleOpenEdit = (prog: Program) => {
    setEditingProgram(prog);
    setEditName(prog.name);
    setEditDesc(prog.description || '');
    setEditCover(prog.cover_img || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProgram) return;

    setIsSaving(true);
    try {
      await api.put(`/programs/${editingProgram.id}`, {
        name: editName,
        description: editDesc,
        cover_img: editCover || undefined,
      });
      setEditingProgram(null);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to update program');
    } finally {
      setIsSaving(false);
    }
  };

  const formatActionName = (action: string) => {
    return action.replace('_', ' ');
  };

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <AppShell>
      <div className="space-y-8 animate-in fade-in duration-300">
        {/* Welcome Banner */}
        <div className="flex flex-col gap-1">
          <h2 className="font-display font-extrabold text-3xl text-primary">
            Welcome back. Your sanctuary is thriving.
          </h2>
          <p className="text-secondary text-sm font-medium">
            Here is the current health and overview of your wellness studio.
          </p>
        </div>

        {error && (
          <div className="p-4 bg-error-container text-error rounded-xl text-sm border border-error/15 font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center items-center h-60">
            <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <>
            {/* KPI Bento Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Card 1 */}
              <div className="bg-white p-6 rounded-2xl border border-outline/10 shadow-sm flex items-center gap-5 hover:shadow-md transition">
                <div className="w-12 h-12 bg-primary/5 rounded-xl flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-2xl">grid_view</span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-secondary">Total Programs</div>
                  <div className="font-display font-extrabold text-2xl text-primary mt-1">
                    {analytics.programs_count}
                  </div>
                </div>
              </div>

              {/* Card 2 */}
              <div className="bg-white p-6 rounded-2xl border border-outline/10 shadow-sm flex items-center gap-5 hover:shadow-md transition">
                <div className="w-12 h-12 bg-primary/5 rounded-xl flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-2xl">play_circle</span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-secondary">Total Sessions</div>
                  <div className="font-display font-extrabold text-2xl text-primary mt-1">
                    {analytics.sessions_count}
                  </div>
                </div>
              </div>

              {/* Card 3 */}
              <div className="bg-white p-6 rounded-2xl border border-outline/10 shadow-sm flex items-center gap-5 hover:shadow-md transition">
                <div className="w-12 h-12 bg-primary/5 rounded-xl flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-2xl">history</span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-secondary">Write Activities</div>
                  <div className="font-display font-extrabold text-2xl text-primary mt-1">
                    {analytics.logs_count}
                  </div>
                </div>
              </div>
            </div>

            {/* Programs Row */}
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-display font-bold text-xl text-primary">Programs Overview</h3>
                <Link
                  href="/programs"
                  className="text-primary hover:underline text-sm font-bold flex items-center gap-1"
                >
                  View All Programs
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </Link>
              </div>

              {programs.length === 0 ? (
                <div className="bg-white p-8 text-center rounded-2xl border border-outline/10 space-y-4">
                  <span className="material-symbols-outlined text-5xl text-outline/40">
                    folder_open
                  </span>
                  <div className="text-secondary font-medium">No programs created yet.</div>
                  <p className="text-outline text-xs max-w-sm mx-auto">
                    Create your first wellness curriculum program by clicking the &quot;Create Program&quot; button in the sidebar.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {programs.slice(0, 3).map((prog) => (
                    <div
                      key={prog.id}
                      className="group relative bg-white rounded-2xl border border-outline/10 shadow-sm overflow-hidden flex flex-col h-[380px] hover:shadow-md transition"
                    >
                      {/* Program Cover Image */}
                      <div className="h-44 w-full bg-secondary-container relative overflow-hidden">
                        {prog.cover_img ? (
                          <img
                            src={prog.cover_img}
                            alt={prog.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                          />
                        ) : (
                          // Fallback Golden Sunrise gradient
                          <div className="w-full h-full bg-gradient-to-tr from-[#e65100]/20 via-[#ffb74d]/30 to-[#abefed]/20 flex items-center justify-center">
                            <span className="material-symbols-outlined text-4xl text-primary/40">
                              sunny
                            </span>
                          </div>
                        )}
                        <span className="absolute top-4 left-4 py-1.5 px-3 bg-white/90 backdrop-blur-sm rounded-lg font-bold text-xs text-primary shadow-sm flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                          Active
                        </span>
                      </div>

                      {/* Info Panel */}
                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div className="space-y-2">
                          <h4 className="font-display font-bold text-lg text-primary truncate">
                            {prog.name}
                          </h4>
                          <p className="text-secondary text-xs line-clamp-2 leading-relaxed">
                            {prog.description || 'No description provided.'}
                          </p>
                        </div>
                        <div className="pt-4 border-t border-outline/10 flex items-center justify-between text-xs font-semibold text-outline">
                          <span className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">play_circle</span>
                            {prog.session_count || 0} Sessions
                          </span>
                          <span>Active Program</span>
                        </div>
                      </div>

                      {/* Glassmorphic Hover Action Card Overlay */}
                      <div className="absolute inset-0 bg-primary/90 backdrop-blur-sm opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-3 p-6 transition duration-300 z-10 text-white">
                        <Link
                          href={`/programs/${prog.id}`}
                          className="w-full py-2.5 bg-white text-primary hover:bg-secondary-container hover:text-primary font-display font-medium rounded-xl text-center text-sm transition shadow-sm cursor-pointer"
                        >
                          Manage Sessions
                        </Link>
                        <button
                          onClick={() => handleOpenEdit(prog)}
                          className="w-full py-2.5 bg-white/15 border border-white/30 text-white hover:bg-white/20 font-display font-medium rounded-xl text-sm transition cursor-pointer"
                        >
                          Edit Details
                        </button>
                        <button
                          onClick={() => handleDeleteProgram(prog.id, prog.name)}
                          className="w-full py-2.5 bg-transparent text-rose-300 hover:text-rose-200 font-display font-medium text-sm transition cursor-pointer"
                        >
                          Delete Program
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Activity logs */}
            <div className="space-y-4">
              <h3 className="font-display font-bold text-xl text-primary">Recent Activity</h3>

              <div className="bg-white rounded-2xl border border-outline/10 shadow-sm overflow-hidden">
                {logs.length === 0 ? (
                  <div className="p-8 text-center text-secondary font-medium">
                    No recent audit logs available.
                  </div>
                ) : (
                  <div className="divide-y divide-outline/10">
                    {logs.map((log) => (
                      <div
                        key={log.id}
                        className="p-5 flex items-center justify-between hover:bg-surface-container/30 transition text-sm"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center text-primary">
                            <span className="material-symbols-outlined text-lg">
                              {log.action.includes('SESSION') ? 'play_circle' : 'grid_view'}
                            </span>
                          </div>
                          <div>
                            <div className="font-bold text-primary flex items-center gap-1.5 uppercase text-xs tracking-wider">
                              {formatActionName(log.action)}
                            </div>
                            <div className="text-secondary text-xs mt-0.5">
                              {log.target_type} ID: <span className="font-mono text-[10px] select-all bg-surface-container px-1 py-0.5 rounded text-outline">{log.target_id}</span>
                              {log.details?.name && ` (${log.details.name})`}
                              {log.details?.title && ` (${log.details.title})`}
                            </div>
                          </div>
                        </div>
                        <div className="text-right text-xs text-outline font-semibold">
                          {formatDate(log.timestamp)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Edit Program Modal */}
      {editingProgram && (
        <div className="fixed inset-0 bg-primary/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-outline/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-outline/10 flex items-center justify-between">
              <h3 className="font-display font-bold text-xl text-primary">Edit Program Details</h3>
              <button
                onClick={() => setEditingProgram(null)}
                className="text-outline hover:text-foreground cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Program Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 30-Day Sleep Reset"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Description</label>
                <textarea
                  placeholder="Describe your program..."
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm resize-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Cover Image URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={editCover}
                  onChange={(e) => setEditCover(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>
              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingProgram(null)}
                  className="px-5 py-2.5 border border-outline/30 rounded-xl font-medium text-sm text-secondary hover:bg-surface-container transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-hover transition disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
