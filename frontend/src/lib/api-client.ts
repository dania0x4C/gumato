import axios, { InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from './constants';
import { useAuthStore } from '../store/auth-store';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const accessToken = useAuthStore.getState().accessToken;
  if (accessToken) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const wasLoggedIn = useAuthStore.getState().accessToken !== null;
      useAuthStore.getState().clearAuth();

      // 로그인 상태였다가 갑자기 401을 받은 경우(토큰 만료 등)만 로그인 페이지로 보냅니다.
      // 애초에 비로그인 상태였던 요청까지 리다이렉트하면 공개 페이지에서도 불필요하게 튕겨나갑니다.
      if (wasLoggedIn && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        const redirectTo = encodeURIComponent(window.location.pathname);
        window.location.href = `/login?redirect=${redirectTo}`;
      }
    }
    return Promise.reject(error);
  },
);
