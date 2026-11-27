import { Injectable } from '@nestjs/common';

// 결제 정기 작업이 마지막으로 성공한 시각입니다. 크론이 조용히 멈추면(예외가 반복되거나
// 스케줄러가 멈춤) 미입금 주문 정리·환불 확인·대사가 모두 멈추는데, 로그만으로는 알아채기
// 어려워 헬스체크(/api/health/payments)로 노출하고 오래 멈추면 관리자에게 알립니다.
export const PAYMENT_JOB_STALE_MS = 15 * 60 * 1000;

@Injectable()
export class JobHeartbeatService {
  private readonly startedAt = new Date();
  private lastSuccessAt: Date | null = null;
  private lastFailureAt: Date | null = null;
  private lastError: string | null = null;

  markSuccess(): void {
    this.lastSuccessAt = new Date();
  }

  markFailure(error: unknown): void {
    this.lastFailureAt = new Date();
    this.lastError = error instanceof Error ? error.message : String(error);
  }

  // 서버가 막 뜬 직후(첫 실행 전)는 멈춘 것으로 보지 않습니다.
  isStale(now = Date.now()): boolean {
    const reference = this.lastSuccessAt ?? this.startedAt;
    return now - reference.getTime() > PAYMENT_JOB_STALE_MS;
  }

  snapshot(): {
    lastSuccessAt: Date | null;
    lastFailureAt: Date | null;
    lastError: string | null;
    stale: boolean;
  } {
    return {
      lastSuccessAt: this.lastSuccessAt,
      lastFailureAt: this.lastFailureAt,
      lastError: this.lastError,
      stale: this.isStale(),
    };
  }
}
