import axios from 'axios';
import { API_BASE_URL } from './constants';
import { useAuthStore } from '../store/auth-store';

// 토큰은 이제 httpOnly 쿠키로만 오가서(XSS로 JS가 직접 읽을 수 없음) 요청에 수동으로
// Authorization 헤더를 실어보낼 필요가 없습니다. withCredentials만 켜두면 브라우저가
// 쿠키를 자동으로 포함해서 보냅니다.
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const wasLoggedIn = useAuthStore.getState().user !== null;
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
