import { AsyncLocalStorage } from 'async_hooks';

// 감사로그(AuditLog)가 "누가 어디서" 접근했는지도 남기기 위한 값입니다. 이 값은
// 컨트롤러(요청) 계층에서만 얻을 수 있는데, record()는 여러 서비스 계층 깊숙이에서
// 호출됩니다. 모든 호출부의 시그니처를 바꾸는 대신, 요청 미들웨어에서 한 번만
// 채워두고 AuditLogService가 필요할 때 꺼내 씁니다.
export interface RequestContext {
  ipAddress: string;
  userAgent: string | null;
  // 요청 하나에 부여되는 고유 ID입니다. 로그 한 줄만으로는 어떤 요청 때문에 이 로그가
  // 남았는지 알 수 없는데, 이 값을 응답 헤더(X-Request-Id)로도 내려줘서 사용자가 겪은
  // 문제를 문의할 때 이 ID만 알려주면 관련 로그를 전부 찾을 수 있게 합니다.
  correlationId: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContext>();
