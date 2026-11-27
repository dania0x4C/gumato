'use client';

import { Fragment, useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { StockAdjustModal, type StockAdjustTarget } from '@/components/stock-adjust-modal';
import { Pagination } from '@/components/pagination';

interface AdminProduct {
  id: string;
  name: string;
  description: string;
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

interface PaginatedProducts {
  items: AdminProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface StockMovement {
  id: string;
  productName: string;
  optionName: string | null;
  reason: string;
  quantityChange: number;
  stockAfter: number;
  orderId: string | null;
  actorEmail: string | null;
  memo: string | null;
  createdAt: string;
}

interface ProductPriceHistoryEntry {
  id: string;
  productName: string;
  oldPrice: number;
  newPrice: number;
  oldCostPrice: number;
  newCostPrice: number;
  actorEmail: string;
  createdAt: string;
}

const STOCK_MOVEMENT_REASON_LABELS: Record<string, string> = {
  ORDER_SALE: '주문 판매',
  ORDER_CANCELED_RESTORE: '주문 취소 복구',
  ADMIN_ADJUSTMENT: '관리자 조정(이전 방식)',
  RESTOCK: '입고',
  DISPOSAL: '폐기',
  DAMAGE: '파손',
  STOCKTAKE: '실사 보정',
  RETURN: '반품 입고',
};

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

// 재고는 이미 목록의 인라인 입력이 전담하고 있어(재고 조정 이력까지 별도로 남김),
// 여기서도 다시 받으면 같은 값을 두 경로로 고치는 셈이라 혼란스러워 뺐습니다.
const EMPTY_EDIT_FORM = {
  name: '',
  category: '',
  origin: '',
  storageMethod: '',
  description: '',
  price: '',
  costPrice: '',
  imageUrl: '',
};

const PAGE_SIZE = 50;
const MOVEMENTS_PAGE_SIZE = 50;
const PRICE_HISTORY_PAGE_SIZE = 50;

export default function InventoryPage(): JSX.Element {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [options, setOptions] = useState<AdminProductOption[]>([]);
  const [optionForm, setOptionForm] = useState(EMPTY_OPTION_FORM);
  const [optionError, setOptionError] = useState<string | null>(null);
  const [isSubmittingOption, setIsSubmittingOption] = useState(false);

  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementsHasMore, setMovementsHasMore] = useState(false);
  const [movementsLimit, setMovementsLimit] = useState(MOVEMENTS_PAGE_SIZE);
  const [isLoadingMovements, setIsLoadingMovements] = useState(false);
  const [stockAdjustTarget, setStockAdjustTarget] = useState<StockAdjustTarget | null>(null);
  const [priceHistory, setPriceHistory] = useState<ProductPriceHistoryEntry[]>([]);
  const [priceHistoryHasMore, setPriceHistoryHasMore] = useState(false);
  const [priceHistoryLimit, setPriceHistoryLimit] = useState(PRICE_HISTORY_PAGE_SIZE);
  const [isLoadingPriceHistory, setIsLoadingPriceHistory] = useState(false);
  const [activePanel, setActivePanel] = useState<'options' | 'history' | 'priceHistory'>(
    'options',
  );

  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const [editingProduct, setEditingProduct] = useState<AdminProduct | null>(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);

  const [linkSearch, setLinkSearch] = useState('');
  const [linkOptions, setLinkOptions] = useState<AdminProduct[]>([]);

  const loadLinkOptions = (searchTerm: string): void => {
    // 상품 목록 테이블의 페이지네이션과 무관하게, 동일 상품 연결용으로 전체 카탈로그를
    // 대상으로 독립적으로 검색합니다(테이블에 안 보이는 페이지의 상품도 연결 가능해야 함).
    apiClient
      .get<PaginatedProducts>('/api/admin/products', {
        params: { limit: 50, page: 1, ...(searchTerm ? { search: searchTerm } : {}) },
      })
      .then((response) => setLinkOptions(response.data.items));
  };

  useEffect(() => {
    const timer = setTimeout(() => loadLinkOptions(linkSearch), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkSearch]);

  const loadProducts = (searchTerm = search, targetPage = page): void => {
    apiClient
      .get<PaginatedProducts>('/api/admin/products', {
        params: { limit: PAGE_SIZE, page: targetPage, ...(searchTerm ? { search: searchTerm } : {}) },
      })
      .then((response) => {
        setProducts(response.data.items);
        setTotal(response.data.total);
        setTotalPages(response.data.totalPages);
      });
  };

  useEffect(() => {
    // 검색어가 바뀌면 1페이지부터 다시 봅니다.
    setPage(1);
    // 입력할 때마다 바로 요청하지 않고, 타이핑이 잠시 멈춘 뒤에 검색합니다.
    const timer = setTimeout(() => loadProducts(search, 1), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    loadProducts(search, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const loadOptions = (productId: string): void => {
    apiClient
      .get<AdminProductOption[]>(`/api/admin/products/${productId}/options`)
      .then((response) => setOptions(response.data));
  };

  const loadMovements = (productId: string, limit: number = MOVEMENTS_PAGE_SIZE): void => {
    setIsLoadingMovements(true);
    apiClient
      .get<{ items: StockMovement[]; hasMore: boolean }>(
        `/api/admin/products/${productId}/stock-movements`,
        { params: { limit } },
      )
      .then((response) => {
        setMovements(response.data.items);
        setMovementsHasMore(response.data.hasMore);
        setMovementsLimit(limit);
      })
      .finally(() => setIsLoadingMovements(false));
  };

  // "더 보기"를 누르면 상한 없이 계속 쌓이던 예전과 달리, 서버가 1000개에서 다시 끊으므로
  // 정말 그만큼 쌓인 경우에는 이 버튼도 조용히 더 이상 늘어나지 않게 됩니다.
  const handleLoadMoreMovements = (): void => {
    if (!expandedProductId) {
      return;
    }
    loadMovements(expandedProductId, movementsLimit + MOVEMENTS_PAGE_SIZE);
  };

  const loadPriceHistory = (
    productId: string,
    limit: number = PRICE_HISTORY_PAGE_SIZE,
  ): void => {
    setIsLoadingPriceHistory(true);
    apiClient
      .get<{ items: ProductPriceHistoryEntry[]; hasMore: boolean }>(
        `/api/admin/products/${productId}/price-history`,
        { params: { limit } },
      )
      .then((response) => {
        setPriceHistory(response.data.items);
        setPriceHistoryHasMore(response.data.hasMore);
        setPriceHistoryLimit(limit);
      })
      .finally(() => setIsLoadingPriceHistory(false));
  };

  const handleLoadMorePriceHistory = (): void => {
    if (!expandedProductId) {
      return;
    }
    loadPriceHistory(expandedProductId, priceHistoryLimit + PRICE_HISTORY_PAGE_SIZE);
  };

  const handleToggleOptions = (productId: string): void => {
    if (expandedProductId === productId) {
      setExpandedProductId(null);
      setOptions([]);
      setMovements([]);
      setMovementsHasMore(false);
      setMovementsLimit(MOVEMENTS_PAGE_SIZE);
      setPriceHistory([]);
      setPriceHistoryHasMore(false);
      setPriceHistoryLimit(PRICE_HISTORY_PAGE_SIZE);
      return;
    }
    setExpandedProductId(productId);
    setActivePanel('options');
    setOptionForm(EMPTY_OPTION_FORM);
    setOptionError(null);
    loadOptions(productId);
    loadMovements(productId, MOVEMENTS_PAGE_SIZE);
    loadPriceHistory(productId, PRICE_HISTORY_PAGE_SIZE);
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
    if (!window.confirm('이 옵션을 판매중지 하시겠습니까? 고객 화면에서 즉시 사라집니다.')) {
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

  // 상품 자체(판매재개)와 달리 옵션은 그동안 되돌릴 방법이 UI에 없어, 옵션을 잘못
  // 판매중지하면 재고를 다시 넣을 수 없는 것처럼 보이는 문제가 있었습니다.
  const handleReactivateOption = async (optionId: string): Promise<void> => {
    if (!expandedProductId) {
      return;
    }
    setOptionError(null);
    try {
      await apiClient.patch(`/api/admin/products/${expandedProductId}/options/${optionId}`, {
        isActive: true,
      });
      loadOptions(expandedProductId);
    } catch (err) {
      setOptionError(getErrorMessage(err, '옵션 판매재개에 실패했습니다.'));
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
        { fileName: file.name, contentType: file.type, fileSize: file.size },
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
      setLinkSearch('');
      loadProducts();
      loadLinkOptions('');
    } catch (err) {
      setError(getErrorMessage(err, '상품 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStockAdjusted = (): void => {
    const target = stockAdjustTarget;
    setStockAdjustTarget(null);
    loadProducts();
    if (target && expandedProductId === target.productId) {
      // "더 보기"로 넓혀둔 범위가 있다면 재고 조정 후에도 유지합니다.
      loadMovements(target.productId, movementsLimit);
      loadOptions(target.productId);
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

  const openEditModal = (product: AdminProduct): void => {
    setEditingProduct(product);
    setEditForm({
      name: product.name,
      category: product.category,
      origin: product.origin ?? '',
      storageMethod: product.storageMethod ?? '',
      description: product.description,
      price: String(product.price),
      costPrice: String(product.costPrice),
      imageUrl: product.imageUrl ?? '',
    });
    setEditError(null);
  };

  const closeEditModal = (): void => {
    setEditingProduct(null);
  };

  const handleEditImageSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setEditError(null);
    setIsUploadingEditImage(true);
    try {
      const { data } = await apiClient.post<{ uploadUrl: string; fileUrl: string }>(
        '/api/admin/products/uploads/presign',
        { fileName: file.name, contentType: file.type, fileSize: file.size },
      );
      await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      setEditForm((current) => ({ ...current, imageUrl: data.fileUrl }));
    } catch (err) {
      setEditError(getErrorMessage(err, '이미지 업로드에 실패했습니다. (S3 설정이 필요할 수 있습니다)'));
    } finally {
      setIsUploadingEditImage(false);
    }
  };

  const handleSubmitEdit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!editingProduct || isSubmittingEdit) {
      return;
    }
    setEditError(null);
    setIsSubmittingEdit(true);
    try {
      await apiClient.patch(`/api/admin/products/${editingProduct.id}`, {
        name: editForm.name,
        category: editForm.category,
        origin: editForm.origin,
        storageMethod: editForm.storageMethod || undefined,
        description: editForm.description,
        price: Number(editForm.price),
        costPrice: Number(editForm.costPrice),
        imageUrl: editForm.imageUrl || undefined,
      });
      closeEditModal();
      loadProducts();
    } catch (err) {
      setEditError(getErrorMessage(err, '상품 수정에 실패했습니다.'));
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  return (
    <div>
      <h1 className="page-title mb-6">상품/재고 관리</h1>

      <form onSubmit={handleCreate} className="card mb-8 grid grid-cols-2 gap-2 md:grid-cols-3">
        <input
          placeholder="상품명"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          className="field"
          required
        />
        <input
          placeholder="카테고리 (예: 과일, 채소, 쌀/잡곡)"
          value={form.category}
          onChange={(event) => setForm({ ...form, category: event.target.value })}
          className="field"
          required
        />
        <input
          placeholder="원산지 (예: 국산 - 충남 논산)"
          value={form.origin}
          onChange={(event) => setForm({ ...form, origin: event.target.value })}
          className="field"
          required
        />
        <input
          placeholder="보관방법 (예: 냉장보관)"
          value={form.storageMethod}
          onChange={(event) => setForm({ ...form, storageMethod: event.target.value })}
          className="field"
        />
        <input
          placeholder="판매가"
          type="number"
          min={0}
          value={form.price}
          onChange={(event) => setForm({ ...form, price: event.target.value })}
          className="field"
          required
        />
        <input
          placeholder="원가"
          type="number"
          min={0}
          value={form.costPrice}
          onChange={(event) => setForm({ ...form, costPrice: event.target.value })}
          className="field"
          required
        />
        <input
          placeholder="재고"
          type="number"
          min={0}
          value={form.stock}
          onChange={(event) => setForm({ ...form, stock: event.target.value })}
          className="field"
          required
        />
        <div className="col-span-2 flex items-center gap-2 md:col-span-3">
          <input
            placeholder="이미지 URL (예: /products/apple.svg, S3 업로드 시 자동 입력)"
            value={form.imageUrl}
            onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
            className="field flex-1"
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
          <input
            type="search"
            placeholder="상품명으로 검색해서 좁혀보세요"
            value={linkSearch}
            onChange={(event) => setLinkSearch(event.target.value)}
            className="field mb-2 w-full"
          />
          <select
            value={form.linkFromProductId}
            onChange={(event) => setForm({ ...form, linkFromProductId: event.target.value })}
            className="field w-full"
          >
            <option value="">선택 안 함 (새로운 품목)</option>
            {linkOptions.map((product) => (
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
          className="field col-span-2 md:col-span-3"
          required
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="btn btn-primary col-span-2 md:col-span-3"
        >
          {isSubmitting ? '등록 중...' : '상품 등록'}
        </button>
      </form>
      {error && <p className="error-text mb-4">{error}</p>}

      <input
        type="search"
        placeholder="상품명으로 검색"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="field mb-4 w-full max-w-xs"
      />

      <div className="overflow-x-auto">
      <table className="table-base">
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
            <Fragment key={product.id}>
              <tr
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
                  <div className="flex items-center gap-2">
                    <span className="tabular">{product.stock}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setStockAdjustTarget({
                          productId: product.id,
                          optionId: null,
                          label: product.name,
                          currentStock: product.stock,
                        })
                      }
                      className="text-xs text-brand-700"
                    >
                      조정
                    </button>
                  </div>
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
                    onClick={() => openEditModal(product)}
                    className="text-xs text-gray-600"
                  >
                    수정
                  </button>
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
              {expandedProductId === product.id && (
                <tr>
                  <td colSpan={8} className="border-b border-gray-100 bg-gray-50 p-4">
                    <div className="mb-3 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setActivePanel('options')}
                        className={`text-sm font-bold ${activePanel === 'options' ? 'text-brand-700' : 'text-gray-400'}`}
                      >
                        옵션 관리
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePanel('history')}
                        className={`text-sm font-bold ${activePanel === 'history' ? 'text-brand-700' : 'text-gray-400'}`}
                      >
                        재고 입출고 이력
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePanel('priceHistory')}
                        className={`text-sm font-bold ${activePanel === 'priceHistory' ? 'text-brand-700' : 'text-gray-400'}`}
                      >
                        가격 변동 이력
                      </button>
                    </div>

                    {activePanel === 'options' && (
                      <>
                        <div className="overflow-x-auto">
                          <table className="table-base mb-4">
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
                                  <td>
                                    <span className="tabular">{option.stock}</span>{' '}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setStockAdjustTarget({
                                          productId: expandedProductId as string,
                                          optionId: option.id,
                                          label: option.name,
                                          currentStock: option.stock,
                                        })
                                      }
                                      className="text-xs text-brand-700"
                                    >
                                      조정
                                    </button>
                                  </td>
                                  <td>{option.isActive ? '판매중' : '판매중지'}</td>
                                  <td>
                                    {option.isActive ? (
                                      <button
                                        type="button"
                                        onClick={() => handleDeactivateOption(option.id)}
                                        className="text-xs text-red-500"
                                      >
                                        판매중지
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleReactivateOption(option.id)}
                                        className="text-xs text-brand-700"
                                      >
                                        판매재개
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                              {options.length === 0 && (
                                <tr>
                                  <td colSpan={5} className="py-2 text-xs text-gray-400">
                                    등록된 옵션이 없습니다. (옵션 없이도 기본 판매가로 주문할 수
                                    있습니다)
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
                            onChange={(event) =>
                              setOptionForm({ ...optionForm, name: event.target.value })
                            }
                            className="field"
                            required
                          />
                          <input
                            placeholder="가격"
                            type="number"
                            min={0}
                            value={optionForm.price}
                            onChange={(event) =>
                              setOptionForm({ ...optionForm, price: event.target.value })
                            }
                            className="field w-28"
                            required
                          />
                          <input
                            placeholder="재고"
                            type="number"
                            min={0}
                            value={optionForm.stock}
                            onChange={(event) =>
                              setOptionForm({ ...optionForm, stock: event.target.value })
                            }
                            className="field w-24"
                            required
                          />
                          <button
                            type="submit"
                            disabled={isSubmittingOption}
                            className="btn btn-primary btn-md"
                          >
                            {isSubmittingOption ? '등록 중...' : '옵션 추가'}
                          </button>
                        </form>
                        {optionError && <p className="error-text mt-2">{optionError}</p>}
                      </>
                    )}

                    {activePanel === 'history' && (
                      <div className="overflow-x-auto">
                        <table className="table-base">
                          <thead>
                            <tr className="border-b border-gray-200 text-gray-500">
                              <th className="py-1">일시</th>
                              <th>구분</th>
                              <th>옵션</th>
                              <th>변동</th>
                              <th>변동 후 재고</th>
                              <th>처리자</th>
                              <th>메모</th>
                            </tr>
                          </thead>
                          <tbody>
                            {movements.map((movement) => (
                              <tr key={movement.id} className="border-b border-gray-100">
                                <td className="py-1 text-xs text-gray-500">
                                  {new Date(movement.createdAt).toLocaleString('ko-KR')}
                                </td>
                                <td>{STOCK_MOVEMENT_REASON_LABELS[movement.reason] ?? movement.reason}</td>
                                <td>{movement.optionName ?? '-'}</td>
                                <td className={movement.quantityChange >= 0 ? 'text-brand-700' : 'text-red-500'}>
                                  {movement.quantityChange >= 0 ? '+' : ''}
                                  {movement.quantityChange}
                                </td>
                                <td>{movement.stockAfter}</td>
                                <td className="text-xs text-gray-500">{movement.actorEmail ?? '-'}</td>
                                <td className="text-xs text-gray-500">{movement.memo ?? '-'}</td>
                              </tr>
                            ))}
                            {!isLoadingMovements && movements.length === 0 && (
                              <tr>
                                <td colSpan={7} className="py-2 text-xs text-gray-400">
                                  재고 변동 이력이 없습니다.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                        {movementsHasMore && (
                          <button
                            type="button"
                            onClick={handleLoadMoreMovements}
                            disabled={isLoadingMovements}
                            className="mt-2 text-xs text-brand-700 disabled:text-gray-300"
                          >
                            {isLoadingMovements ? '불러오는 중...' : '더 보기'}
                          </button>
                        )}
                      </div>
                    )}

                    {activePanel === 'priceHistory' && (
                      <div className="overflow-x-auto">
                        <table className="table-base">
                          <thead>
                            <tr className="border-b border-gray-200 text-gray-500">
                              <th className="py-1">일시</th>
                              <th>판매가</th>
                              <th>원가</th>
                              <th>처리자</th>
                            </tr>
                          </thead>
                          <tbody>
                            {priceHistory.map((entry) => (
                              <tr key={entry.id} className="border-b border-gray-100">
                                <td className="py-1 text-xs text-gray-500">
                                  {new Date(entry.createdAt).toLocaleString('ko-KR')}
                                </td>
                                <td>
                                  {entry.oldPrice !== entry.newPrice ? (
                                    <>
                                      {entry.oldPrice.toLocaleString()}원 →{' '}
                                      <span className="font-medium text-gray-900">
                                        {entry.newPrice.toLocaleString()}원
                                      </span>
                                    </>
                                  ) : (
                                    `${entry.newPrice.toLocaleString()}원`
                                  )}
                                </td>
                                <td>
                                  {entry.oldCostPrice !== entry.newCostPrice ? (
                                    <>
                                      {entry.oldCostPrice.toLocaleString()}원 →{' '}
                                      <span className="font-medium text-gray-900">
                                        {entry.newCostPrice.toLocaleString()}원
                                      </span>
                                    </>
                                  ) : (
                                    `${entry.newCostPrice.toLocaleString()}원`
                                  )}
                                </td>
                                <td className="text-xs text-gray-500">{entry.actorEmail}</td>
                              </tr>
                            ))}
                            {!isLoadingPriceHistory && priceHistory.length === 0 && (
                              <tr>
                                <td colSpan={4} className="py-2 text-xs text-gray-400">
                                  가격 변동 이력이 없습니다.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                        {priceHistoryHasMore && (
                          <button
                            type="button"
                            onClick={handleLoadMorePriceHistory}
                            disabled={isLoadingPriceHistory}
                            className="mt-2 text-xs text-brand-700 disabled:text-gray-300"
                          >
                            {isLoadingPriceHistory ? '불러오는 중...' : '더 보기'}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      </div>

      {products.length === 0 && (
        <p className="mt-4 text-sm text-gray-400">
          {search ? `'${search}'에 대한 검색 결과가 없습니다.` : '등록된 상품이 없습니다.'}
        </p>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        onChange={setPage}
        totalLabel={`전체 ${total.toLocaleString()}개`}
      />

      {editingProduct && (
        <div className="overlay">
          <div className="modal-panel max-h-[90vh] max-w-lg overflow-y-auto">
            <h2 className="mb-4 text-base font-bold">상품 정보 수정</h2>
            <form onSubmit={handleSubmitEdit} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                상품명
                <input
                  value={editForm.name}
                  onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                  className="field"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                카테고리
                <input
                  value={editForm.category}
                  onChange={(event) => setEditForm({ ...editForm, category: event.target.value })}
                  className="field"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                원산지
                <input
                  value={editForm.origin}
                  onChange={(event) => setEditForm({ ...editForm, origin: event.target.value })}
                  className="field"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                보관방법
                <input
                  value={editForm.storageMethod}
                  onChange={(event) =>
                    setEditForm({ ...editForm, storageMethod: event.target.value })
                  }
                  className="field"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs text-gray-500">
                  판매가
                  <input
                    type="number"
                    min={0}
                    value={editForm.price}
                    onChange={(event) => setEditForm({ ...editForm, price: event.target.value })}
                    className="field"
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-500">
                  원가
                  <input
                    type="number"
                    min={0}
                    value={editForm.costPrice}
                    onChange={(event) =>
                      setEditForm({ ...editForm, costPrice: event.target.value })
                    }
                    className="field"
                    required
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                설명
                <input
                  value={editForm.description}
                  onChange={(event) =>
                    setEditForm({ ...editForm, description: event.target.value })
                  }
                  className="field"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500">
                이미지
                <div className="flex items-center gap-2">
                  <input
                    value={editForm.imageUrl}
                    onChange={(event) =>
                      setEditForm({ ...editForm, imageUrl: event.target.value })
                    }
                    className="field flex-1"
                  />
                  <label className="whitespace-nowrap rounded border border-gray-300 px-3 py-2 text-sm text-gray-600">
                    {isUploadingEditImage ? '업로드 중...' : '업로드'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleEditImageSelect}
                      disabled={isUploadingEditImage}
                      className="hidden"
                    />
                  </label>
                </div>
              </label>
              {editError && <p className="error-text">{editError}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="btn btn-secondary btn-md"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="btn btn-primary btn-md"
                >
                  {isSubmittingEdit ? '저장 중...' : '저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {stockAdjustTarget && (
        <StockAdjustModal
          target={stockAdjustTarget}
          onClose={() => setStockAdjustTarget(null)}
          onDone={handleStockAdjusted}
        />
      )}
    </div>
  );
}
