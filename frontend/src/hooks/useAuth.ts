import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, getCookie, setCookie, deleteCookie } from '../services/api';

interface Creator {
  id: string;
  email: string;
  brand_name: string;
  creator_name: string;
  creator_profile_image?: string;
}

interface AuthResponse {
  token: string;
  creator: Creator;
}

export function useAuth(requireAuth = true) {
  const [creator, setCreator] = useState<Creator | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const storedToken = getCookie('wellspring_token');
    const storedCreator = localStorage.getItem('wellspring_creator');

    if (storedToken && storedCreator) {
      try {
        setCreator(JSON.parse(storedCreator));
      } catch (e) {
        deleteCookie('wellspring_token');
        localStorage.removeItem('wellspring_creator');
      }
    } else if (requireAuth) {
      router.push('/login');
    }
    setLoading(false);
  }, [router, requireAuth]);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await api.post<AuthResponse>('/auth/login', { email, password }, { skipAuth: true });
      setCookie('wellspring_token', res.token);
      localStorage.setItem('wellspring_creator', JSON.stringify(res.creator));
      setCreator(res.creator);
      router.push('/dashboard');
      return { success: true };
    } catch (error: any) {
      setLoading(false);
      return { success: false, error: error.message || 'Login failed' };
    }
  };

  const signup = async (data: {
    email: string;
    password: string;
    brand_name: string;
    creator_name: string;
    creator_profile_image?: string;
  }) => {
    setLoading(true);
    try {
      const res = await api.post<AuthResponse>('/auth/signup', data, { skipAuth: true });
      setCookie('wellspring_token', res.token);
      localStorage.setItem('wellspring_creator', JSON.stringify(res.creator));
      setCreator(res.creator);
      router.push('/dashboard');
      return { success: true };
    } catch (error: any) {
      setLoading(false);
      return { success: false, error: error.message || 'Signup failed' };
    }
  };

  const logout = () => {
    deleteCookie('wellspring_token');
    localStorage.removeItem('wellspring_creator');
    setCreator(null);
    router.push('/login');
  };

  return {
    creator,
    loading,
    login,
    signup,
    logout,
    isAuthenticated: !!creator,
  };
}
