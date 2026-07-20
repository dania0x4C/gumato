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

type UserSortBy = 'newest' | 'oldest' | 'name';

const SORT_LABELS: Record<UserSortBy, string> = {
  newest: '가입 최신순',
  oldest: '가입 오래된순',
  name: '이름순',
};

export default function AdminUsersPage(): JSX.Element {
  const currentUser = useAuthStore((state) => state.user);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<UserSortBy>('newest');
  // 관리자 승격은 본인 비밀번호 재확인이 필요한데, window.prompt는 입력이 화면에
  // 그대로 노출돼(마스킹 없음) 옆에서 지켜보는 사람에게 그대로 보일 수 있었습니다.
  const [promotionTarget, setPromotionTarget] = useState<AdminUser | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  const loadUsers = (): void => {
    apiClient.get<AdminUser[]>('/api/admin/users').then((response) => setUsers(response.data));
  };

  useEffect(loadUsers, []);

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const filtered = !keyword
      ? users
      : users.filter(
          (user) =>
            user.email.toLowerCase().includes(keyword) ||
            user.name.toLowerCase().includes(keyword),
        );

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'name':
          return a.name.localeCompare(b.name, 'ko');
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [users, search, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleDemote = async (user: AdminUser): Promise<void> => {
    if (!window.confirm(`${user.email} 계정의 관리자 권한을 해제하시겠습니까?`)) {
      return;
    }
    setError(null);
    try {
      await apiClient.patch(`/api/admin/users/${user.id}/role`, { role: 'CUSTOMER' });
      loadUsers();
    } catch (err) {
      setError(getErrorMessage(err, '권한 변경에 실패했습니다.'));
    }
  };

  const closePromotionModal = (): void => {
    setPromotionTarget(null);
    setPasswordInput('');
  };

  const handleConfirmPromotion = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!promotionTarget || isConfirming) {
      return;
    }
    setIsConfirming(true);
    setError(null);
    try {
      await apiClient.patch(`/api/admin/users/${promotionTarget.id}/role`, {
        role: 'ADMIN',
        currentPassword: passwordInput,
      });
      loadUsers();
      closePromotionModal();
    } catch (err) {
      // 모달은 닫지 않고 그대로 둬서, 비밀번호를 잘못 입력했을 때 다시 열지 않고 바로 재시도할 수 있게 합니다.
      setError(getErrorMessage(err, '권한 변경에 실패했습니다.'));
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div>
      <h1 className="mb-2 text-xl font-bold">관리자 관리</h1>
      <p className="mb-6 text-sm text-gray-500">
        이메일을 확인하고 원하는 계정에 관리자 권한을 부여하거나 회수할 수 있습니다.
      </p>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="이름 또는 이메일로 검색"
          className="w-64 rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <span className="text-gray-600">정렬</span>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as UserSortBy)}
            className="rounded border border-gray-300 px-3 py-2"
          >
            {(Object.keys(SORT_LABELS) as UserSortBy[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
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
                      onClick={() => handleDemote(user)}
                      className="text-xs text-red-500"
                    >
                      관리자 해제
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPromotionTarget(user)}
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

      {promotionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded bg-white p-6 shadow-lg">
            <h2 className="mb-2 text-base font-bold">관리자 권한 부여</h2>
            <p className="mb-4 text-sm text-gray-600">
              <strong>{promotionTarget.email}</strong> 계정에 관리자 권한을 부여합니다. 본인 확인을
              위해 비밀번호를 입력해주세요.
            </p>
            <form onSubmit={handleConfirmPromotion} className="flex flex-col gap-3">
              <input
                type="password"
                autoFocus
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                placeholder="비밀번호"
                className="rounded border border-gray-300 px-3 py-2 text-sm"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closePromotionModal}
                  className="rounded px-4 py-2 text-sm text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isConfirming}
                  className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
                >
                  {isConfirming ? '확인 중...' : '권한 부여'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
