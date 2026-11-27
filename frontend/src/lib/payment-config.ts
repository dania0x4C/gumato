'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

// 서버의 결제 설정(GET /api/payments/config)입니다. 결제 키는 백엔드에만 있으므로 온라인 결제
// 가능 여부와 테스트(샌드박스) 모드를 서버에 물어봅니다.
export interface PaymentConfig {
  onlinePaymentEnabled: boolean;
  testMode: boolean;
  bankTransferEnabled: boolean;
}

const UNAVAILABLE: PaymentConfig = {
  onlinePaymentEnabled: false,
  testMode: false,
  bankTransferEnabled: false,
};

let cached: Promise<PaymentConfig> | null = null;

export function loadPaymentConfig(): Promise<PaymentConfig> {
  if (!cached) {
    cached = apiClient
      .get<PaymentConfig>('/api/payments/config')
      .then(({ data }) => data)
      .catch(() => {
        // 실패한 결과는 기억하지 않고 다음에 다시 물어봅니다.
        cached = null;
        return UNAVAILABLE;
      });
  }
  return cached;
}

// 불러오는 중에는 null입니다.
export function usePaymentConfig(): PaymentConfig | null {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    let active = true;
    void loadPaymentConfig().then((value) => {
      if (active) {
        setConfig(value);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return config;
}
