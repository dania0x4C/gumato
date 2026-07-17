'use client';

import Link from 'next/link';
import { AdminSidebar } from '@/components/admin-sidebar';
import { useAuthStore } from '@/store/auth-store';

export default function AdminLayout({ children }: { children: React.ReactNode }): JSX.Element {
  const user = useAuthStore((state) => state.user);

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <p className="mb-4 text-gray-600">관리자 권한이 필요합니다.</p>
          <Link href="/login" className="text-brand-700 underline">
            로그인 하러 가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <AdminSidebar />
      <main className="flex-1 overflow-x-hidden p-4 md:p-8">{children}</main>
    </div>
  );
}
