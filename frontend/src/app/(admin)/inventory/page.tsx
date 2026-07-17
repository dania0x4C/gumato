'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';

interface AdminProduct {
  id: string;
  name: string;
  category: string;
  origin: string | null;
  storageMethod: string | null;
  price: number;
  costPrice: number;
  stock: number;
  imageUrl: string | null;
  isActive: boolean;
  groupId: string | null;
}

interface AdminProductOption {
  id: string;
  name: string;
  price: number;
  stock: number;
  isActive: boolean;
}

const EMPTY_FORM = {
  name: '',
  category: '',
  origin: '',
  storageMethod: '',
  description: '',
  price: '',
  costPrice: '',
  stock: '',
  imageUrl: '',
  linkFromProductId: '',
};

const EMPTY_OPTION_FORM = { name: '', price: '', stock: '' };

export default function InventoryPage(): JSX.Element {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [options, setOptions] = useState<AdminProductOption[]>([]);
  const [optionForm, setOptionForm] = useState(EMPTY_OPTION_FORM);
  const [optionError, setOptionError] = useState<string | null>(null);
  const [isSubmittingOption, setIsSubmittingOption] = useState(false);

  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const loadProducts = (searchTerm = search): void => {
    apiClient
      .get<AdminProduct[]>('/api/admin/products', { params: searchTerm ? { search: searchTerm } : {} })
      .then((response) => setProducts(response.data));
  };

  useEffect(() => {
    // 입력할 때마다 바로 요청하지 않고, 타이핑이 잠시 멈춘 뒤에 검색합니다.
    const timer = setTimeout(() => loadProducts(search), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const loadOptions = (productId: string): void => {
    apiClient
      .get<AdminProductOption[]>(`/api/admin/products/${productId}/options`)
      .then((response) => setOptions(response.data));
  };

  const handleToggleOptions = (productId: string): void => {
    if (expandedProductId === productId) {
      setExpandedProductId(null);
      setOptions([]);
      return;
    }
    setExpandedProductId(productId);
    setOptionForm(EMPTY_OPTION_FORM);
    setOptionError(null);
    loadOptions(productId);
  };

  const handleCreateOption = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmittingOption || !expandedProductId) {
      return;
    }
    setOptionError(null);
    setIsSubmittingOption(true);
    try {
      await apiClient.post(`/api/admin/products/${expandedProductId}/options`, {
        name: optionForm.name,
        price: Number(optionForm.price),
        stock: Number(optionForm.stock),
      });
      setOptionForm(EMPTY_OPTION_FORM);
      loadOptions(expandedProductId);
    } catch (err) {
      setOptionError(getErrorMessage(err, '옵션 등록에 실패했습니다.'));
    } finally {
      setIsSubmittingOption(false);
    }
  };

  const handleDeactivateOption = async (optionId: string): Promise<void> => {
    if (!expandedProductId) {
      return;
    }
    setOptionError(null);
    try {
      await apiClient.patch(
        `/api/admin/products/${expandedProductId}/options/${optionId}/deactivate`,
      );
      loadOptions(expandedProductId);
    } catch (err) {
      setOptionError(getErrorMessage(err, '옵션 비활성화에 실패했습니다.'));
    }
  };

  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setError(null);
    setIsUploadingImage(true);
    try {
      const { data } = await apiClient.post<{ uploadUrl: string; fileUrl: string }>(
        '/api/admin/products/uploads/presign',
        { fileName: file.name, contentType: file.type },
      );
      // presigned URL은 서명에 포함된 헤더만 허용하므로, 인증 토큰이 붙는 apiClient 대신 순수 fetch로 업로드합니다.
      await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      setForm((current) => ({ ...current, imageUrl: data.fileUrl }));
    } catch (err) {
      setError(getErrorMessage(err, '이미지 업로드에 실패했습니다. (S3 설정이 필요할 수 있습니다)'));
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleCreate = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await apiClient.post('/api/admin/products', {
        name: form.name,
        category: form.category,
        origin: form.origin || undefined,
        storageMethod: form.storageMethod || undefined,
        description: form.description,
        price: Number(form.price),
        costPrice: Number(form.costPrice),
        stock: Number(form.stock),
        imageUrl: form.imageUrl || undefined,
        linkFromProductId: form.linkFromProductId || undefined,
      });
      setForm(EMPTY_FORM);
      loadProducts();
    } catch (err) {
      setError(getErrorMessage(err, '상품 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStockChange = async (id: string, stock: number): Promise<void> => {
    setError(null);
    try {
      await apiClient.patch(`/api/admin/products/${id}`, { stock });
      loadProducts();
    } catch (err) {
      setError(getErrorMessage(err, '재고 수정에 실패했습니다.'));
    }
  };

  const handleActiveToggle = async (id: string, isActive: boolean): Promise<void> => {
    if (isActive && !window.confirm('이 상품을 판매중지 하시겠습니까? 고객 화면에서 즉시 사라집니다.')) {
      return;
    }
    setError(null);
    try {
      if (isActive) {
        await apiClient.patch(`/api/admin/products/${id}/deactivate`);
      } else {
        await apiClient.patch(`/api/admin/products/${id}`, { isActive: true });
      }
      loadProducts();
    } catch (err) {
      setError(getErrorMessage(err, '상품 상태 변경에 실패했습니다.'));
    }
  };

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold">상품/재고 관리</h1>

      <form onSubmit={handleCreate} className="mb-8 grid grid-cols-2 gap-2 rounded border border-gray-200 p-4 md:grid-cols-3">
        <input
          placeholder="상품명"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="카테고리 (예: 과일, 채소, 쌀/잡곡)"
          value={form.category}
          onChange={(event) => setForm({ ...form, category: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="원산지 (예: 국산 - 충남 논산)"
          value={form.origin}
          onChange={(event) => setForm({ ...form, origin: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="보관방법 (예: 냉장보관)"
          value={form.storageMethod}
          onChange={(event) => setForm({ ...form, storageMethod: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
        />
        <input
          placeholder="판매가"
          type="number"
          min={0}
          value={form.price}
          onChange={(event) => setForm({ ...form, price: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="원가"
          type="number"
          min={0}
          value={form.costPrice}
          onChange={(event) => setForm({ ...form, costPrice: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <input
          placeholder="재고"
          type="number"
          min={0}
          value={form.stock}
          onChange={(event) => setForm({ ...form, stock: event.target.value })}
          className="rounded border border-gray-300 px-3 py-2"
          required
        />
        <div className="col-span-2 flex items-center gap-2 md:col-span-3">
          <input
            placeholder="이미지 URL (예: /products/apple.svg, S3 업로드 시 자동 입력)"
            value={form.imageUrl}
            onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
            className="flex-1 rounded border border-gray-300 px-3 py-2"
          />
          <label className="whitespace-nowrap rounded border border-gray-300 px-3 py-2 text-sm text-gray-600">
            {isUploadingImage ? '업로드 중...' : '이미지 업로드'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleImageSelect}
              disabled={isUploadingImage}
              className="hidden"
            />
          </label>
        </div>
        <div className="col-span-2 md:col-span-3">
          <label className="mb-1 block text-xs text-gray-500">
            동일 상품(선택) — 이름이 달라도 예전에 등록했던 같은 품목이면 골라주세요. 매출
            통계에서 하나로 합쳐서 보여드립니다.
          </label>
          <select
            value={form.linkFromProductId}
            onChange={(event) => setForm({ ...form, linkFromProductId: event.target.value })}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">선택 안 함 (새로운 품목)</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name} {product.isActive ? '' : '(판매중지)'}
              </option>
            ))}
          </select>
        </div>
        <input
          placeholder="설명"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          className="col-span-2 rounded border border-gray-300 px-3 py-2 md:col-span-3"
          required
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="col-span-2 rounded bg-brand-600 px-4 py-2 font-medium text-white disabled:bg-gray-300 md:col-span-3"
        >
          {isSubmitting ? '등록 중...' : '상품 등록'}
        </button>
      </form>
      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <input
        type="search"
        placeholder="상품명으로 검색"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="mb-4 w-full max-w-xs rounded border border-gray-300 px-3 py-2 text-sm"
      />

      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2">사진</th>
            <th>상품명</th>
            <th>카테고리</th>
            <th>판매가</th>
            <th>원가</th>
            <th>재고</th>
            <th>상태</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr
              key={product.id}
              className={`border-b border-gray-100 ${product.isActive ? '' : 'opacity-50'}`}
            >
              <td className="py-2">
                {product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="h-10 w-10 rounded object-cover"
                  />
                ) : (
                  <div className="h-10 w-10 rounded bg-gray-100" />
                )}
              </td>
              <td>
                {product.name}
                {product.groupId && (
                  <span className="ml-1 text-xs text-gray-400" title="다른 상품과 매출 통계가 합산됩니다">
                    🔗
                  </span>
                )}
              </td>
              <td>{product.category}</td>
              <td>{product.price.toLocaleString()}원</td>
              <td>{product.costPrice.toLocaleString()}원</td>
              <td>
                <input
                  type="number"
                  min={0}
                  defaultValue={product.stock}
                  className="w-20 rounded border border-gray-300 px-2 py-1"
                  onBlur={(event) => handleStockChange(product.id, Number(event.target.value))}
                />
              </td>
              <td>
                <span
                  className={
                    product.isActive
                      ? 'rounded bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700'
                      : 'rounded bg-gray-100 px-2 py-1 text-xs text-gray-500'
                  }
                >
                  {product.isActive ? '판매중' : '판매중지'}
                </span>
              </td>
              <td className="flex flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={() => handleActiveToggle(product.id, product.isActive)}
                  className="text-xs text-red-500"
                >
                  {product.isActive ? '판매중지' : '판매재개'}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleOptions(product.id)}
                  className="text-xs text-brand-700"
                >
                  {expandedProductId === product.id ? '옵션 닫기' : '옵션 관리'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      {expandedProductId && (
        <div className="mt-6 rounded border border-gray-200 p-4">
          <h2 className="mb-3 text-sm font-bold">
            옵션 관리 - {products.find((product) => product.id === expandedProductId)?.name}
          </h2>
          <div className="overflow-x-auto">
          <table className="mb-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-gray-500">
                <th className="py-1">옵션명</th>
                <th>가격</th>
                <th>재고</th>
                <th>상태</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {options.map((option) => (
                <tr
                  key={option.id}
                  className={`border-b border-gray-100 ${option.isActive ? '' : 'opacity-50'}`}
                >
                  <td className="py-1">{option.name}</td>
                  <td>{option.price.toLocaleString()}원</td>
                  <td>{option.stock}</td>
                  <td>{option.isActive ? '판매중' : '판매중지'}</td>
                  <td>
                    {option.isActive && (
                      <button
                        type="button"
                        onClick={() => handleDeactivateOption(option.id)}
                        className="text-xs text-red-500"
                      >
                        판매중지
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {options.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-2 text-xs text-gray-400">
                    등록된 옵션이 없습니다. (옵션 없이도 기본 판매가로 주문할 수 있습니다)
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>

          <form onSubmit={handleCreateOption} className="flex flex-wrap items-end gap-2">
            <input
              placeholder="옵션명 (예: 1kg, 10개입)"
              value={optionForm.name}
              onChange={(event) => setOptionForm({ ...optionForm, name: event.target.value })}
              className="rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
            <input
              placeholder="가격"
              type="number"
              min={0}
              value={optionForm.price}
              onChange={(event) => setOptionForm({ ...optionForm, price: event.target.value })}
              className="w-28 rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
            <input
              placeholder="재고"
              type="number"
              min={0}
              value={optionForm.stock}
              onChange={(event) => setOptionForm({ ...optionForm, stock: event.target.value })}
              className="w-24 rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
            <button
              type="submit"
              disabled={isSubmittingOption}
              className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
            >
              {isSubmittingOption ? '등록 중...' : '옵션 추가'}
            </button>
          </form>
          {optionError && <p className="mt-2 text-sm text-red-500">{optionError}</p>}
        </div>
      )}
    </div>
  );
}
