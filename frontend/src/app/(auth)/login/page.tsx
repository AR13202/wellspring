'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../../hooks/useAuth';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, isAuthenticated } = useAuth(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    // If already logged in, redirect to dashboard
    if (isAuthenticated) {
      router.push('/dashboard');
    }
  }, [isAuthenticated, router]);

  useEffect(() => {
    // Handle session expired query param
    if (searchParams.get('expired') === 'true') {
      setError('Your session has expired. Please log in again.');
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setIsSubmitting(true);

    const res = await login(email, password);
    if (!res.success) {
      setError(res.error || 'Invalid email or password.');
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your email address first.');
      return;
    }

    // Mock call to password-reset
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
    fetch(`${baseUrl}/auth/password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
      .then((res) => res.json())
      .then((data) => {
        setSuccessMessage(`${data.message || 'Password reset instructions sent.'} (Note: This is a sandbox demo. No actual emails will be sent.)`);
      })
      .catch(() => {
        setError('Failed to request password reset. Please try again.');
      });
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Left Column - Visual Sanctuary */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-primary overflow-hidden items-center justify-center">
        {/* Background Image */}
        <img
          src="/images/wellspring_sanctuary.png"
          alt="Serene Wellness Studio"
          className="absolute inset-0 w-full h-full object-cover opacity-70"
        />
        
        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-primary/90 via-primary/50 to-transparent" />

        {/* Content Overlays */}
        <div className="relative z-10 max-w-lg p-12 text-white flex flex-col justify-between h-full">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-4xl text-secondary-container">
              spa
            </span>
            <span className="font-display font-bold text-2xl tracking-wide text-white">
              Wellspring
            </span>
          </div>

          <div className="space-y-6 my-auto pt-24">
            <h1 className="font-display font-extrabold text-4xl leading-tight">
              Your Digital Sanctuary for Creation.
            </h1>
            <p className="text-secondary-container/90 text-lg font-medium leading-relaxed">
              Empowering top wellness professionals to organize, curate, and scale their content library.
            </p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-8 border-t border-white/20 pt-8 mt-auto">
            <div>
              <div className="font-display font-extrabold text-3xl">50k+</div>
              <div className="text-sm font-medium text-secondary-container/80">Creators Worldwide</div>
            </div>
            <div>
              <div className="font-display font-extrabold text-3xl">12M+</div>
              <div className="text-sm font-medium text-secondary-container/80">Sessions Broadcasted</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column - Auth Panel */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 bg-[#FAF6F3]">
        <div className="w-full max-w-md bg-white/60 backdrop-blur-md border border-outline/10 p-8 rounded-3xl shadow-xl space-y-8">
          {/* Header Switcher */}
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="flex items-center gap-2 lg:hidden mb-2">
              <span className="material-symbols-outlined text-primary text-3xl">spa</span>
              <span className="font-display font-bold text-xl text-primary">Wellspring</span>
            </div>
            <h2 className="font-display font-extrabold text-3xl text-primary">Welcome Back</h2>
            <p className="text-secondary text-sm font-medium">
              Don't have an account?{' '}
              <Link href="/signup" className="text-primary hover:underline font-bold">
                Sign up
              </Link>
            </p>
          </div>

          {/* Form switch tab lookalike */}
          <div className="flex bg-surface-container rounded-xl p-1">
            <div className="w-1/2 text-center py-2 bg-white text-primary font-bold rounded-lg shadow-sm text-sm">
              Log In
            </div>
            <Link
              href="/signup"
              className="w-1/2 text-center py-2 text-secondary hover:text-primary font-semibold text-sm flex items-center justify-center"
            >
              Sign Up
            </Link>
          </div>

          {/* Banners */}
          {error && (
            <div className="p-4 bg-error-container text-error border border-error/20 rounded-xl text-sm font-medium flex items-start gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <span className="material-symbols-outlined text-lg">warning</span>
              <div>{error}</div>
            </div>
          )}

          {successMessage && (
            <div className="p-4 bg-[#e8f5e9] text-[#2e7d32] border border-[#2e7d32]/20 rounded-xl text-sm font-medium flex items-start gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <span className="material-symbols-outlined text-lg">check_circle</span>
              <div>{successMessage}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                Email Address
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  mail
                </span>
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`w-full pl-10 pr-4 py-3 bg-[#fbf9f8] border rounded-xl outline-none focus:border-primary text-sm font-medium transition ${
                    error && !email ? 'border-error' : 'border-outline/20'
                  }`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                  Password
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs text-primary hover:underline font-bold cursor-pointer"
                  title="Demo only - does not send actual emails"
                >
                  Forgot Password? <span className="text-[10px] text-outline/70 font-normal">(Demo only)</span>
                </button>
              </div>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  lock
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full pl-10 pr-12 py-3 bg-[#fbf9f8] border rounded-xl outline-none focus:border-primary text-sm font-medium transition ${
                    error && !password ? 'border-error' : 'border-outline/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-secondary hover:text-primary transition cursor-pointer"
                >
                  {showPassword ? 'HIDE' : 'SHOW'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl transition duration-200 flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer text-sm"
            >
              {isSubmitting ? 'Logging in...' : 'Log In'}
              <span className="material-symbols-outlined text-lg">arrow_forward</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
