'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AppShell } from '../../../components/layout/AppShell';
import { api, ApiError } from '../../../services/api';

interface Program {
  id: string;
  name: string;
  description: string;
  cover_img?: string;
  created_at: string;
}

interface Session {
  id: string;
  title: string;
  duration: number;
  position: number;
  instructor_name: string;
  tags: string[];
  media_url?: string;
}

export default function SessionWorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const programId = params.id as string;

  const [program, setProgram] = useState<Program | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Pagination states
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalSessions, setTotalSessions] = useState(0);
  const limit = 10;

  // Add Session modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDuration, setNewDuration] = useState(600); // 10 minutes default
  const [newInstructor, setNewInstructor] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  
  // Edit Session modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState(600);
  const [editInstructor, setEditInstructor] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editMediaUrl, setEditMediaUrl] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [selectedEditFile, setSelectedEditFile] = useState<File | null>(null);
  const [editUploadProgress, setEditUploadProgress] = useState(0);
  const [isEditing, setIsEditing] = useState(false);

  // Drag and Drop state
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const progData = await api.get<Program>(`/programs/${programId}`);
      setProgram(progData);

      interface PaginatedSessions {
        sessions: Session[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      }

      const sessData = await api.get<PaginatedSessions>(`/programs/${programId}/sessions`, {
        params: {
          paginate: 'true',
          page: page.toString(),
          limit: limit.toString(),
        }
      });
      setSessions(sessData.sessions);
      setTotalSessions(sessData.total);
      setTotalPages(sessData.totalPages);
      setError('');
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 404) {
        setError('Program not found.');
      } else {
        setError(err.message || 'Failed to load workspace data.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [programId, page]);

  const handleAddSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newInstructor.trim()) return;

    setIsAdding(true);
    setUploadProgress(0);

    try {
      let finalMediaUrl = '';

      // 1. Upload media if file is selected
      if (selectedFile) {
        setUploadProgress(10);
        // Get pre-signed URL
        const uploadRes = await api.get<{ uploadUrl: string; mediaUrl: string }>(
          `/uploads/presigned-url?filename=${encodeURIComponent(selectedFile.name)}`
        );
        
        setUploadProgress(30);

        // Upload raw file to local S3 receiver
        const uploadResponse = await fetch(uploadRes.uploadUrl, {
          method: 'PUT',
          body: selectedFile,
        });

        if (!uploadResponse.ok) {
          throw new Error('Failed to upload file to S3 storage');
        }

        setUploadProgress(80);
        finalMediaUrl = uploadRes.mediaUrl;
      }

      // 2. Save Session to Backend
      const tagsArray = newTags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      await api.post(`/programs/${programId}/sessions`, {
        title: newTitle,
        duration: Number(newDuration),
        instructor_name: newInstructor,
        tags: tagsArray,
        media_url: finalMediaUrl || undefined,
        description: newDescription || undefined,
      });

      setNewTitle('');
      setNewDuration(600);
      setNewInstructor('');
      setNewTags('');
      setNewDescription('');
      setSelectedFile(null);
      setShowAddModal(false);
      
      // Re-fetch sessions list
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to add session');
    } finally {
      setIsAdding(false);
      setUploadProgress(0);
    }
  };

  const handleOpenEditModal = (sess: any) => {
    setEditingSessionId(sess.id);
    setEditTitle(sess.title);
    setEditDuration(sess.duration);
    setEditInstructor(sess.instructor_name);
    setEditTags(sess.tags.join(', '));
    setEditMediaUrl(sess.media_url || '');
    setEditDescription(sess.description || '');
    setSelectedEditFile(null);
    setEditUploadProgress(0);
    setShowEditModal(true);
  };

  const handleEditSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSessionId || !editTitle.trim() || !editInstructor.trim()) return;

    setIsEditing(true);
    setEditUploadProgress(0);

    try {
      let finalMediaUrl = editMediaUrl;

      // 1. Upload media if file is selected
      if (selectedEditFile) {
        setEditUploadProgress(10);
        // Get pre-signed URL
        const uploadRes = await api.get<{ uploadUrl: string; mediaUrl: string }>(
          `/uploads/presigned-url?filename=${encodeURIComponent(selectedEditFile.name)}`
        );
        
        setEditUploadProgress(30);

        // Upload raw file to local S3 receiver
        const uploadResponse = await fetch(uploadRes.uploadUrl, {
          method: 'PUT',
          body: selectedEditFile,
        });

        if (!uploadResponse.ok) {
          throw new Error('Failed to upload file to S3 storage');
        }

        setEditUploadProgress(80);
        finalMediaUrl = uploadRes.mediaUrl;
      }

      // 2. Save Session to Backend
      const tagsArray = editTags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      await api.put(`/sessions/${editingSessionId}`, {
        title: editTitle,
        duration: Number(editDuration),
        instructor_name: editInstructor,
        tags: tagsArray,
        media_url: finalMediaUrl || undefined,
        description: editDescription || undefined,
      });

      setShowEditModal(false);
      setEditingSessionId(null);
      setSelectedEditFile(null);
      setEditUploadProgress(0);
      
      // Re-fetch sessions list
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to update session');
    } finally {
      setIsEditing(false);
      setEditUploadProgress(0);
    }
  };

  const handleDeleteSession = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete session "${title}"?`)) {
      return;
    }

    try {
      await api.delete(`/sessions/${id}`);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to delete session');
    }
  };

  // Drag-and-drop HTML5 handlers
  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
  };

  const handleDrop = async (index: number) => {
    if (draggedIndex === null || draggedIndex === index) return;

    const listCopy = [...sessions];
    const draggedItem = listCopy[draggedIndex];
    
    // Remove dragged item
    listCopy.splice(draggedIndex, 1);
    // Insert into target position
    listCopy.splice(index, 0, draggedItem);
    
    // Update local UI immediately
    setSessions(listCopy);
    setDraggedIndex(null);

    // Call API to sync reordering
    try {
      await api.put(`/programs/${programId}/sessions/reorder`, {
        sessionIds: listCopy.map((s) => s.id),
        startIndex: (page - 1) * limit,
      });
    } catch (err: any) {
      alert(err.message || 'Failed to save session order');
      fetchData(); // Rollback to DB state
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index === 0) return;
    const listCopy = [...sessions];
    const item = listCopy[index];
    listCopy.splice(index, 1);
    listCopy.splice(index - 1, 0, item);
    
    setSessions(listCopy);
    try {
      await api.put(`/programs/${programId}/sessions/reorder`, {
        sessionIds: listCopy.map((s) => s.id),
        startIndex: (page - 1) * limit,
      });
    } catch (err: any) {
      alert(err.message || 'Failed to save session order');
      fetchData();
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index === sessions.length - 1) return;
    const listCopy = [...sessions];
    const item = listCopy[index];
    listCopy.splice(index, 1);
    listCopy.splice(index + 1, 0, item);
    
    setSessions(listCopy);
    try {
      await api.put(`/programs/${programId}/sessions/reorder`, {
        sessionIds: listCopy.map((s) => s.id),
        startIndex: (page - 1) * limit,
      });
    } catch (err: any) {
      alert(err.message || 'Failed to save session order');
      fetchData();
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <AppShell>
      <div className="space-y-8 animate-in fade-in duration-300">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-outline font-semibold">
          <Link href="/programs" className="hover:text-primary transition">
            Programs
          </Link>
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <span className="text-secondary truncate max-w-xs">{program?.name || 'Program'}</span>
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
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column - Program Details */}
            <div className="lg:col-span-1 space-y-6">
              <div className="bg-white rounded-2xl border border-outline/10 shadow-sm overflow-hidden flex flex-col">
                <div className="h-48 bg-secondary-container relative">
                  {program?.cover_img ? (
                    <img
                      src={program.cover_img}
                      alt={program.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-tr from-[#e65100]/20 via-[#ffb74d]/30 to-[#abefed]/20 flex items-center justify-center">
                      <span className="material-symbols-outlined text-4xl text-primary/40">
                        sunny
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-6 space-y-4">
                  <h3 className="font-display font-bold text-xl text-primary leading-tight">
                    {program?.name}
                  </h3>
                  <p className="text-secondary text-sm leading-relaxed">
                    {program?.description || 'No description provided.'}
                  </p>
                  <div className="text-xs text-outline font-medium flex items-center gap-4">
                    <span>ID: <code className="select-all font-mono text-[10px] bg-surface-container px-1 py-0.5 rounded text-secondary">{program?.id}</code></span>
                  </div>
                </div>
              </div>

              {/* Bulk import workspace redirection CTA */}
              <div className="bg-secondary-container/40 p-6 rounded-2xl border border-primary/10 space-y-4">
                <div className="flex items-center gap-3 text-primary">
                  <span className="material-symbols-outlined text-2xl">upload_file</span>
                  <h4 className="font-display font-bold text-base">Bulk Session Import</h4>
                </div>
                <p className="text-secondary text-xs leading-relaxed">
                  Have a structured program schedule ready? Upload sessions in bulk using a standard CSV template (max 1000 rows).
                </p>
                <Link
                  href={`/programs/${programId}/import`}
                  className="block w-full py-2.5 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl text-center text-sm transition shadow-sm cursor-pointer"
                >
                  Import Sessions
                </Link>
              </div>
            </div>

            {/* Right Column - Sessions Workspace */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <h3 className="font-display font-bold text-xl text-primary">Program Sessions</h3>
                  <span className="bg-primary/5 text-primary text-xs font-bold px-2.5 py-1 rounded-full border border-primary/10">
                    {sessions.length} Sessions
                  </span>
                </div>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="py-2 px-4 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl text-sm transition flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">add</span>
                  Add Session
                </button>
              </div>

              {/* Session List */}
              {sessions.length === 0 ? (
                <div className="bg-white p-16 text-center rounded-2xl border border-outline/10 space-y-4">
                  <span className="material-symbols-outlined text-5xl text-outline/40">
                    play_circle
                  </span>
                  <div className="text-secondary font-medium">This program is empty.</div>
                  <p className="text-outline text-xs max-w-sm mx-auto">
                    Add new sessions individually by clicking &quot;Add Session&quot; or upload a spreadsheet in bulk using the import panel.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sessions.map((sess, index) => (
                    <div
                      key={sess.id}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={(e) => handleDragOver(e, index)}
                      onDrop={() => handleDrop(index)}
                      className="group bg-white rounded-2xl border border-outline/10 p-4 shadow-sm flex items-center justify-between hover:shadow-md transition gap-4 cursor-grab active:cursor-grabbing"
                    >
                      {/* Left: Drag Handle + Basic Info */}
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Drag indicator */}
                        <div className="flex flex-col text-outline/40 group-hover:text-outline transition cursor-grab">
                          <span className="material-symbols-outlined text-lg">drag_indicator</span>
                        </div>
                        {/* Position Pill */}
                        <div className="w-8 h-8 rounded-full bg-surface-container text-secondary font-bold text-xs flex items-center justify-center select-none flex-shrink-0">
                          {(page - 1) * limit + index + 1}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-display font-bold text-sm text-primary truncate hover:text-secondary hover:underline transition">
                            <Link href={`/sessions/${sess.id}`} onClick={(e) => e.stopPropagation()}>
                              {sess.title}
                            </Link>
                          </h4>
                          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-outline mt-1 font-semibold">
                            <span className="flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs">schedule</span>
                              {formatDuration(sess.duration)}
                            </span>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs">person</span>
                              {sess.instructor_name}
                            </span>
                            {sess.media_url && (
                              <>
                                <span>•</span>
                                <a
                                  href={sess.media_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1 text-primary hover:underline"
                                  onClick={(e) => e.stopPropagation()} // Prevent drag trigger
                                >
                                  <span className="material-symbols-outlined text-xs">link</span>
                                  Media Link
                                </a>
                              </>
                            )}
                          </div>
                          {/* Tags */}
                          {sess.tags && sess.tags.length > 0 && (
                            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                              {sess.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="bg-secondary-container/40 text-secondary text-[10px] font-bold px-2 py-0.5 rounded border border-primary/5"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Accessibility sorting controls + Edit + Delete */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {/* Move Up Button */}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleMoveUp(index); }}
                          disabled={index === 0}
                          className="w-8 h-8 rounded-lg border border-outline/10 text-outline hover:bg-surface-container disabled:opacity-30 cursor-pointer flex items-center justify-center transition"
                          title="Move Up"
                        >
                          <span className="material-symbols-outlined text-sm font-bold">arrow_upward</span>
                        </button>
                        
                        {/* Move Down Button */}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleMoveDown(index); }}
                          disabled={index === sessions.length - 1}
                          className="w-8 h-8 rounded-lg border border-outline/10 text-outline hover:bg-surface-container disabled:opacity-30 cursor-pointer flex items-center justify-center transition"
                          title="Move Down"
                        >
                          <span className="material-symbols-outlined text-sm font-bold">arrow_downward</span>
                        </button>

                        {/* Edit Button */}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleOpenEditModal(sess); }}
                          className="w-8 h-8 rounded-lg border border-outline/10 text-secondary hover:bg-surface-container flex items-center justify-center cursor-pointer transition ml-2"
                          title="Edit Session"
                        >
                          <span className="material-symbols-outlined text-base">edit</span>
                        </button>

                        {/* Delete Button */}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteSession(sess.id, sess.title); }}
                          className="w-8 h-8 rounded-lg border border-error/10 text-error hover:bg-error-container/20 flex items-center justify-center cursor-pointer transition ml-2"
                          title="Delete Session"
                        >
                          <span className="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Pagination Controls */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between p-4 bg-white rounded-2xl border border-outline/10 shadow-sm mt-4">
                      <div className="text-xs text-outline font-semibold">
                        Showing Page {page} of {totalPages} ({totalSessions} total sessions)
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
          </div>
        )}
      </div>

      {/* Add Session Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-primary/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-outline/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-outline/10 flex items-center justify-between">
              <h3 className="font-display font-bold text-xl text-primary">Add New Session</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-outline hover:text-foreground cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleAddSessionSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Session Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Intro to Sleep Restorative Flow"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-secondary">Duration (seconds)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={newDuration}
                    onChange={(e) => setNewDuration(Number(e.target.value))}
                    className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-secondary">Instructor Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alex Rivera"
                    value={newInstructor}
                    onChange={(e) => setNewInstructor(e.target.value)}
                    className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Tags (comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. sleep, yoga, morning, basic"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Description</label>
                <textarea
                  placeholder="Enter session description details..."
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-secondary block">Media File (Audio/Video)</label>
                <div className="border border-dashed border-outline/30 rounded-xl p-4 flex flex-col items-center justify-center gap-2 bg-[#fbf9f8]">
                  <span className="material-symbols-outlined text-3xl text-outline/50">
                    movie
                  </span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                    id="session-media-file"
                  />
                  <label
                    htmlFor="session-media-file"
                    className="px-4 py-2 bg-white border border-outline/30 rounded-lg text-xs font-bold text-secondary hover:bg-surface-container cursor-pointer transition"
                  >
                    Choose File
                  </label>
                  <span className="text-xs text-outline font-medium">
                    {selectedFile ? selectedFile.name : 'No file chosen (optional)'}
                  </span>
                </div>
              </div>

              {/* Upload progress indicator */}
              {isAdding && uploadProgress > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-secondary">
                    <span>Uploading media...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-5 py-2.5 border border-outline/30 rounded-xl font-medium text-sm text-secondary hover:bg-surface-container transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdding}
                  className="px-5 py-2.5 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-hover transition disabled:opacity-50 cursor-pointer"
                >
                  {isAdding ? 'Adding...' : 'Add Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Session Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-primary/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-outline/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-outline/10 flex items-center justify-between">
              <h3 className="font-display font-bold text-xl text-primary">Edit Session Details</h3>
              <button
                onClick={() => setShowEditModal(false)}
                className="text-outline hover:text-foreground cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleEditSessionSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Session Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Intro to Sleep Restorative Flow"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-secondary">Duration (seconds)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editDuration}
                    onChange={(e) => setEditDuration(Number(e.target.value))}
                    className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-secondary">Instructor Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alex Rivera"
                    value={editInstructor}
                    onChange={(e) => setEditInstructor(e.target.value)}
                    className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Tags (comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. sleep, yoga, morning, basic"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-secondary">Description</label>
                <textarea
                  placeholder="Enter session description details..."
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-4 py-2.5 bg-background border border-outline/30 rounded-xl focus:border-primary focus:outline-none transition font-medium text-sm resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-secondary block">Media File (Optional replacement)</label>
                <div className="border border-dashed border-outline/30 rounded-xl p-4 flex flex-col items-center justify-center gap-2 bg-[#fbf9f8]">
                  <span className="material-symbols-outlined text-3xl text-outline/50">
                    movie
                  </span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    onChange={(e) => setSelectedEditFile(e.target.files?.[0] || null)}
                    className="hidden"
                    id="edit-session-media-file"
                  />
                  <label
                    htmlFor="edit-session-media-file"
                    className="px-4 py-2 bg-white border border-outline/30 rounded-lg text-xs font-bold text-secondary hover:bg-surface-container cursor-pointer transition"
                  >
                    Choose File
                  </label>
                  <span className="text-xs text-outline font-medium">
                    {selectedEditFile ? selectedEditFile.name : editMediaUrl ? `Current: ${editMediaUrl.split('/').pop()}` : 'No file chosen'}
                  </span>
                </div>
              </div>

              {/* Upload progress indicator */}
              {isEditing && editUploadProgress > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-secondary">
                    <span>Uploading media...</span>
                    <span>{editUploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${editUploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-5 py-2.5 border border-outline/30 rounded-xl font-medium text-sm text-secondary hover:bg-surface-container transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isEditing}
                  className="px-5 py-2.5 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-hover transition disabled:opacity-50 cursor-pointer"
                >
                  {isEditing ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
