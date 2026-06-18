'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AppShell } from '../../../components/layout/AppShell';
import { api, ApiError } from '../../../services/api';

interface Program {
  id: string;
  name: string;
  cover_img?: string;
}

interface Session {
  id: string;
  program_id: string;
  title: string;
  duration: number;
  instructor_name: string;
  tags: string[];
  media_url?: string;
  description?: string;
  created_at: string;
}

export default function SessionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.id as string;

  const [session, setSession] = useState<Session | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchSessionData = async () => {
      try {
        setLoading(true);
        // 1. Fetch Session Details
        const sessData = await api.get<Session>(`/sessions/${sessionId}`);
        setSession(sessData);

        // 2. Fetch Parent Program Details
        const progData = await api.get<Program>(`/programs/${sessData.program_id}`);
        setProgram(progData);
        
        setError('');
      } catch (err: any) {
        if (err instanceof ApiError && err.status === 404) {
          setError('Session or program not found.');
        } else {
          setError(err.message || 'Failed to load session details.');
        }
      } finally {
        setLoading(false);
      }
    };

    if (sessionId) {
      fetchSessionData();
    }
  }, [sessionId]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const isVideoFile = (url?: string) => {
    if (!url) return false;
    const cleanUrl = url.toLowerCase().split('?')[0];
    return cleanUrl.endsWith('.mp4') || cleanUrl.endsWith('.webm') || cleanUrl.endsWith('.ogg') || cleanUrl.includes('/video');
  };

  const isAudioFile = (url?: string) => {
    if (!url) return false;
    const cleanUrl = url.toLowerCase().split('?')[0];
    return cleanUrl.endsWith('.mp3') || cleanUrl.endsWith('.wav') || cleanUrl.endsWith('.aac') || cleanUrl.endsWith('.m4a') || cleanUrl.includes('/audio');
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
          {program && (
            <Link href={`/programs/${program.id}`} className="hover:text-primary transition">
              {program.name}
            </Link>
          )}
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <span className="text-secondary truncate max-w-xs">{session?.title || 'Session Details'}</span>
        </div>

        {error && (
          <div className="p-4 bg-error-container text-error rounded-xl text-sm border border-error/15 font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center items-center h-80">
            <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : session ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column: Player & Description */}
            <div className="lg:col-span-2 space-y-6">
              {/* Media Player Card */}
              <div className="bg-white rounded-3xl border border-outline/10 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-outline/10 flex justify-between items-center bg-[#fbf9f8]">
                  <h3 className="font-display font-bold text-lg text-primary flex items-center gap-2">
                    <span className="material-symbols-outlined text-secondary">play_circle</span>
                    Session Media Player
                  </h3>
                  {session.media_url && (
                    <a
                      href={session.media_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-sm">open_in_new</span>
                      Open Raw File
                    </a>
                  )}
                </div>

                <div className="p-6 bg-[#efeded]/30 flex items-center justify-center min-h-[300px]">
                  {session.media_url ? (
                    isVideoFile(session.media_url) ? (
                      <video
                        src={session.media_url}
                        controls
                        className="w-full max-h-[450px] rounded-2xl bg-black shadow-md outline-none"
                      />
                    ) : isAudioFile(session.media_url) ? (
                      <div className="w-full max-w-xl bg-white p-8 rounded-2xl shadow-sm border border-outline/10 flex flex-col items-center gap-4">
                        <span className="material-symbols-outlined text-5xl text-primary animate-pulse">
                          volume_up
                        </span>
                        <div className="text-center">
                          <div className="font-display font-bold text-sm text-primary">{session.title}</div>
                          <div className="text-xs text-outline font-medium mt-1">Instructor: {session.instructor_name}</div>
                        </div>
                        <audio
                          src={session.media_url}
                          controls
                          className="w-full mt-2 outline-none"
                        />
                      </div>
                    ) : (
                      // Generic player supporting fallback formats
                      <div className="w-full max-w-xl bg-white p-8 rounded-2xl shadow-sm border border-outline/10 flex flex-col items-center gap-4">
                        <span className="material-symbols-outlined text-5xl text-primary">
                          audio_file
                        </span>
                        <div className="text-center">
                          <div className="font-display font-bold text-sm text-primary">{session.title}</div>
                          <div className="text-xs text-outline font-medium mt-1">Format unrecognized by automatic player. Try using the native controls below.</div>
                        </div>
                        <audio
                          src={session.media_url}
                          controls
                          className="w-full mt-2 outline-none"
                        />
                      </div>
                    )
                  ) : (
                    <div className="text-center py-12 space-y-3 max-w-sm">
                      <span className="material-symbols-outlined text-5xl text-outline/40">
                        voice_over_off
                      </span>
                      <div className="text-secondary font-bold text-sm">No media file uploaded.</div>
                      <p className="text-outline text-xs leading-relaxed">
                        There is no audio or video recording attached to this session. You can upload a media file by editing this session in the program workspace.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Description & Guide Card */}
              <div className="bg-white p-8 rounded-3xl border border-outline/10 shadow-sm space-y-4">
                <h3 className="font-display font-bold text-xl text-primary border-b border-outline/10 pb-3">
                  Session Description & Guide
                </h3>
                {session.description ? (
                  <p className="text-secondary text-sm leading-relaxed whitespace-pre-wrap">
                    {session.description}
                  </p>
                ) : (
                  <p className="text-outline text-sm italic">
                    No description or guide has been provided for this session yet.
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Metadata Sidebar */}
            <div className="lg:col-span-1 space-y-6">
              {/* Creator/Instructor Metadata */}
              <div className="bg-white p-6 rounded-3xl border border-outline/10 shadow-sm space-y-4">
                <h4 className="font-display font-bold text-sm text-primary uppercase tracking-wider">
                  Session Details
                </h4>

                <div className="space-y-4">
                  {/* Instructor */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-secondary-container flex items-center justify-center text-primary font-bold text-sm">
                      {session.instructor_name.charAt(0)}
                    </div>
                    <div>
                      <div className="text-xs text-outline font-semibold">Instructor</div>
                      <div className="text-sm font-bold text-primary">{session.instructor_name}</div>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#fbf9f8] border border-outline/10 flex items-center justify-center text-secondary">
                      <span className="material-symbols-outlined text-sm">schedule</span>
                    </div>
                    <div>
                      <div className="text-xs text-outline font-semibold">Session Duration</div>
                      <div className="text-sm font-bold text-primary">{formatDuration(session.duration)}</div>
                    </div>
                  </div>

                  {/* Date Created */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#fbf9f8] border border-outline/10 flex items-center justify-center text-secondary">
                      <span className="material-symbols-outlined text-sm">calendar_month</span>
                    </div>
                    <div>
                      <div className="text-xs text-outline font-semibold">Date Created</div>
                      <div className="text-sm font-bold text-primary">
                        {new Date(session.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tags */}
                {session.tags && session.tags.length > 0 && (
                  <div className="pt-4 border-t border-outline/10 space-y-2">
                    <div className="text-xs text-outline font-bold uppercase tracking-wider">Tags</div>
                    <div className="flex flex-wrap gap-2">
                      {session.tags.map((tag) => (
                        <span
                          key={tag}
                          className="bg-secondary-container/40 text-secondary text-xs font-bold px-2.5 py-1 rounded-lg border border-primary/5"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Navigation Back CTA */}
              <div className="bg-secondary-container/30 p-6 rounded-3xl border border-primary/10 text-center space-y-3">
                <span className="material-symbols-outlined text-3xl text-primary">
                  grid_view
                </span>
                <h4 className="font-display font-bold text-base text-primary">Need to reorder or edit?</h4>
                <p className="text-secondary text-xs leading-relaxed">
                  Go back to the program workspace to rearrange sessions, edit titles, replace media files, or delete logs.
                </p>
                {program && (
                  <Link
                    href={`/programs/${program.id}`}
                    className="block w-full py-2.5 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl text-sm transition shadow-sm cursor-pointer"
                  >
                    Back to Workspace
                  </Link>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-3xl border border-outline/10 text-secondary">
            Session details could not be loaded.
          </div>
        )}
      </div>
    </AppShell>
  );
}
