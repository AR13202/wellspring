'use client';

import React, { useState, useEffect } from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { api } from '../../services/api';

interface AuditLog {
  id: string;
  action: string;
  target_type: string;
  target_id: string;
  details: any;
  timestamp: string;
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter States
  const [actionFilter, setActionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  
  // Pagination States
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLogs, setTotalLogs] = useState(0);
  const limit = 20;
  
  // Expanded details panel state
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      
      const queryParams: Record<string, string> = {
        paginate: 'true',
        page: page.toString(),
        limit: limit.toString()
      };
      if (actionFilter) queryParams.action = actionFilter;
      if (startDate) queryParams.startDate = new Date(startDate).toISOString();
      if (endDate) {
        // Set to end of day
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        queryParams.endDate = end.toISOString();
      }

      interface PaginatedLogs {
        logs: AuditLog[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      }

      const data = await api.get<PaginatedLogs>('/audit-logs', { params: queryParams });
      setLogs(data.logs);
      setTotalLogs(data.total);
      setTotalPages(data.totalPages);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Failed to fetch audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [actionFilter, startDate, endDate]);

  useEffect(() => {
    fetchLogs();
  }, [actionFilter, startDate, endDate, page]);

  const toggleExpandLog = (id: string) => {
    if (expandedLogId === id) {
      setExpandedLogId(null);
    } else {
      setExpandedLogId(id);
    }
  };

  const formatActionName = (action: string) => {
    return action.replace('_', ' ');
  };

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const actionTypes = [
    { label: 'All Actions', value: '' },
    { label: 'Create Program', value: 'CREATE_PROGRAM' },
    { label: 'Update Program', value: 'UPDATE_PROGRAM' },
    { label: 'Delete Program', value: 'DELETE_PROGRAM' },
    { label: 'Create Session', value: 'CREATE_SESSION' },
    { label: 'Update Session', value: 'UPDATE_SESSION' },
    { label: 'Delete Session', value: 'DELETE_SESSION' },
    { label: 'Reorder Sessions', value: 'REORDER_SESSIONS' },
    { label: 'Import Sessions', value: 'IMPORT_SESSIONS' },
  ];

  return (
    <AppShell>
      <div className="space-y-8 animate-in fade-in duration-300">
        {/* Header Title */}
        <div className="flex flex-col gap-1">
          <h2 className="font-display font-extrabold text-3xl text-primary">Activity Log History</h2>
          <p className="text-secondary text-sm font-medium">
            Review the immutable audit logs of your wellness curriculum library actions.
          </p>
        </div>

        {error && (
          <div className="p-4 bg-error-container text-error rounded-xl text-sm border border-error/15 font-medium">
            {error}
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="bg-white rounded-2xl border border-outline/10 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-secondary uppercase tracking-wider">Action Type</label>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition cursor-pointer"
            >
              {actionTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-secondary uppercase tracking-wider">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-secondary uppercase tracking-wider">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition cursor-pointer"
            />
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="flex justify-center items-center h-60">
            <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-outline/10 shadow-sm overflow-hidden">
            {logs.length === 0 ? (
              <div className="p-16 text-center text-secondary font-medium space-y-3">
                <span className="material-symbols-outlined text-4xl text-outline/40">history</span>
                <div>No matching audit records found.</div>
                <p className="text-outline text-xs max-w-sm mx-auto">
                  Audit logs are created automatically when you perform database modification actions (create, edit, reorder, delete, import).
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-container/40 border-b border-outline/10 text-xs font-bold text-secondary uppercase tracking-wider">
                      <th className="p-4">Timestamp</th>
                      <th className="p-4">Action</th>
                      <th className="p-4">Target Type</th>
                      <th className="p-4">Target ID</th>
                      <th className="p-4 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/10 text-sm">
                    {logs.map((log) => {
                      const isExpanded = expandedLogId === log.id;
                      return (
                        <React.Fragment key={log.id}>
                          <tr
                            onClick={() => toggleExpandLog(log.id)}
                            className="hover:bg-surface-container/20 transition cursor-pointer"
                          >
                            <td className="p-4 text-outline font-semibold text-xs whitespace-nowrap">
                              {formatDate(log.timestamp)}
                            </td>
                            <td className="p-4 font-bold text-primary flex items-center gap-1.5 uppercase text-xs tracking-wider">
                              <span className="material-symbols-outlined text-sm font-bold">
                                {log.action.includes('CREATE') ? 'add_circle' : log.action.includes('DELETE') ? 'cancel' : 'edit_square'}
                              </span>
                              {formatActionName(log.action)}
                            </td>
                            <td className="p-4 text-secondary font-semibold text-xs">
                              {log.target_type}
                            </td>
                            <td className="p-4 max-w-xs truncate font-mono text-[10px] select-all bg-surface-container px-1 py-0.5 rounded text-outline inline-block mt-3 ml-4">
                              {log.target_id}
                            </td>
                            <td className="p-4 text-right text-xs">
                              <button className="text-primary hover:underline font-bold flex items-center justify-end gap-1 ml-auto cursor-pointer">
                                {isExpanded ? 'Hide' : 'Expand'}
                                <span className="material-symbols-outlined text-sm font-bold">
                                  {isExpanded ? 'expand_less' : 'expand_more'}
                                </span>
                              </button>
                            </td>
                          </tr>
                          
                          {/* Expanded JSON details drawer row */}
                          {isExpanded && (
                            <tr className="bg-surface-container/20">
                              <td colSpan={5} className="p-5 border-t border-outline/10">
                                <div className="bg-white p-4 rounded-xl border border-outline/10 text-xs font-mono space-y-2 overflow-x-auto shadow-inner">
                                  <div className="text-secondary font-bold font-sans uppercase tracking-wider text-[10px] mb-2">
                                    Raw Event Parameters
                                  </div>
                                  <pre className="text-outline leading-relaxed select-all">
                                    {JSON.stringify(log.details, null, 2)}
                                  </pre>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            
            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-outline/10 flex items-center justify-between bg-surface-container/10">
                <div className="text-xs text-outline font-semibold">
                  Showing Page {page} of {totalPages} ({totalLogs} total records)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-3 py-1.5 border border-outline/10 hover:bg-surface-container/20 rounded-lg text-xs font-bold text-secondary disabled:opacity-40 disabled:hover:bg-transparent transition cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="px-3 py-1.5 border border-outline/10 hover:bg-surface-container/20 rounded-lg text-xs font-bold text-secondary disabled:opacity-40 disabled:hover:bg-transparent transition cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
