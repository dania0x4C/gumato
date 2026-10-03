'use client';

import Link from 'next/link';
import { AdminSidebar } from '@/components/admin-sidebar';
import { useAuthStore } from '@/store/auth-store';

export default function AdminLayout({ children }: { children: React.ReactNode }): JSX.Element {
  const user = useAuthStore((state) => state.user);

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
        <div className="rounded-3xl bg-white p-10 text-center shadow-float">
          <p className="text-lg font-bold">관리자 권한이 필요해요</p>
          <Link href="/login" className="btn btn-primary mt-6">
            로그인
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <AdminSidebar />
      <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-6 md:px-10 md:py-10">{children}</main>
    </div>
  );
}
