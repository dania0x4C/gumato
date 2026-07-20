import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type UserRole = 'CUSTOMER' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthState {
  user: AuthUser | null;
  setAuth: (user: AuthUser) => void;
  clearAuth: () => void;
}

// 토큰은 httpOnly 쿠키로만 관리되어(XSS로 JS가 직접 읽을 수 없음) 여기 저장하지
// 않습니다. user는 민감정보가 아니라 화면에 로그인 상태를 바로 보여주기 위해
// 계속 localStorage에 남겨둡니다 — 쿠키가 그 사이 만료/삭제됐다면 다음 API 요청이
// 401을 받아 apiClient의 인터셉터가 자동으로 정리합니다.
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      setAuth: (user) => set({ user }),
      clearAuth: () => set({ user: null }),
    }),
    { name: 'gumato-auth' },
  ),
);
