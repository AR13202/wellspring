'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../hooks/useAuth';

export default function SignupPage() {
  const router = useRouter();
  const { signup, isAuthenticated } = useAuth(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [brandName, setBrandName] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [profileImage, setProfileImage] = useState('');
  
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      router.push('/dashboard');
    }
  }, [isAuthenticated, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setIsSubmitting(true);

    const res = await signup({
      email,
      password,
      brand_name: brandName,
      creator_name: creatorName,
      creator_profile_image: profileImage || undefined,
    });

    if (!res.success) {
      setError(res.error || 'Signup failed. Please try again.');
      setIsSubmitting(false);
    }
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
              Create Your Wellness Space.
            </h1>
            <p className="text-secondary-container/90 text-lg font-medium leading-relaxed">
              Sign up today to access professional toolsets for uploading sessions, managing program curriculums, and reviewing analytics.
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
            <h2 className="font-display font-extrabold text-3xl text-primary">Join Wellspring</h2>
            <p className="text-secondary text-sm font-medium">
              Already have an account?{' '}
              <Link href="/login" className="text-primary hover:underline font-bold">
                Log in
              </Link>
            </p>
          </div>

          {/* Form switch tab lookalike */}
          <div className="flex bg-surface-container rounded-xl p-1">
            <Link
              href="/login"
              className="w-1/2 text-center py-2 text-secondary hover:text-primary font-semibold text-sm flex items-center justify-center"
            >
              Log In
            </Link>
            <div className="w-1/2 text-center py-2 bg-white text-primary font-bold rounded-lg shadow-sm text-sm">
              Sign Up
            </div>
          </div>

          {/* Banners */}
          {error && (
            <div className="p-4 bg-error-container text-error border border-error/20 rounded-xl text-sm font-medium flex items-start gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <span className="material-symbols-outlined text-lg">warning</span>
              <div>{error}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                Creator Name
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  person
                </span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alex Rivera"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                Brand Name
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  spa
                </span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Wellspring Wellness"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition"
                />
              </div>
            </div>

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
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                Password
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  lock
                </span>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary tracking-wider uppercase">
                Profile Image URL (Optional)
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg">
                  image
                </span>
                <input
                  type="url"
                  placeholder="https://..."
                  value={profileImage}
                  onChange={(e) => setProfileImage(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fbf9f8] border border-outline/20 rounded-xl outline-none focus:border-primary text-sm font-medium transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 bg-primary text-white hover:bg-primary-hover font-display font-medium rounded-xl transition duration-200 flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer text-sm mt-4"
            >
              {isSubmitting ? 'Creating account...' : 'Create Account'}
              <span className="material-symbols-outlined text-lg">arrow_forward</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
