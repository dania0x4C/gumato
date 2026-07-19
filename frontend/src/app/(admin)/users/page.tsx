'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { useAuthStore } from '@/store/auth-store';
import { Pagination } from '@/components/pagination';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'CUSTOMER' | 'ADMIN';
  createdAt: string;
}

const PAGE_SIZE = 20;

export default function AdminUsersPage(): JSX.Element {
  const currentUser = useAuthStore((state) => state.user);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const loadUsers = (): void => {
    apiClient.get<AdminUser[]>('/api/admin/users').then((response) => setUsers(response.data));
  };

  useEffect(loadUsers, []);

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) {
      return users;
    }
    return users.filter(
      (user) =>
        user.email.toLowerCase().includes(keyword) || user.name.toLowerCase().includes(keyword),
    );
  }, [users, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleRoleChange = async (
    id: string,
    email: string,
    role: AdminUser['role'],
  ): Promise<void> => {
    let currentPassword: string | undefined;

    if (role === 'ADMIN') {
      // 관리자 권한 부여는 되돌리기 번거로운 민감한 작업이라, 본인 비밀번호를 다시
      // 확인받습니다. 자리를 비운 세션이 도용되어도 비밀번호 없이는 권한을 늘릴 수 없습니다.
      const password = window.prompt(
        `${email} 계정에 관리자 권한을 부여합니다.\n본인 확인을 위해 비밀번호를 입력해주세요.`,
      );
      if (!password) {
        return;
      }
      currentPassword = password;
    } else {
      if (!window.confirm(`${email} 계정의 관리자 권한을 해제하시겠습니까?`)) {
        return;
      }
    }

    setError(null);
    try {
      await apiClient.patch(`/api/admin/users/${id}/role`, { role, currentPassword });
      loadUsers();
    } catch (err) {
      setError(getErrorMessage(err, '권한 변경에 실패했습니다.'));
    }
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">관리자 관리</h1>
      <p className="mb-6 text-sm text-gray-500">
        이메일을 확인하고 원하는 계정에 관리자 권한을 부여하거나 회수할 수 있습니다.
      </p>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="이름 또는 이메일로 검색"
        className="mb-4 w-64 rounded border border-gray-300 px-3 py-2 text-sm"
      />
      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2">이름</th>
            <th>이메일</th>
            <th>권한</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {pagedUsers.map((user) => {
            const isSelf = user.id === currentUser?.id;
            return (
              <tr key={user.id} className="border-b border-gray-100">
                <td className="py-2">{user.name}</td>
                <td>{user.email}</td>
                <td>
                  <span
                    className={
                      user.role === 'ADMIN'
                        ? 'rounded bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700'
                        : 'rounded bg-gray-100 px-2 py-1 text-xs text-gray-600'
                    }
                  >
                    {user.role}
                  </span>
                </td>
                <td>
                  {isSelf ? (
                    <span className="text-xs text-gray-400">본인 계정</span>
                  ) : user.role === 'ADMIN' ? (
                    <button
                      type="button"
                      onClick={() => handleRoleChange(user.id, user.email, 'CUSTOMER')}
                      className="text-xs text-red-500"
                    >
                      관리자 해제
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRoleChange(user.id, user.email, 'ADMIN')}
                      className="text-xs text-brand-700"
                    >
                      관리자로 추가
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {pagedUsers.length === 0 && (
            <tr>
              <td colSpan={4} className="py-4 text-sm text-gray-500">
                {search ? '검색 결과가 없습니다.' : '가입된 사용자가 없습니다.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}
