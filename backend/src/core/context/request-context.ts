import { AsyncLocalStorage } from 'async_hooks';

// 감사로그(AuditLog)가 "누가 어디서" 접근했는지도 남기기 위한 값입니다. 이 값은
// 컨트롤러(요청) 계층에서만 얻을 수 있는데, record()는 여러 서비스 계층 깊숙이에서
// 호출됩니다. 모든 호출부의 시그니처를 바꾸는 대신, 요청 미들웨어에서 한 번만
// 채워두고 AuditLogService가 필요할 때 꺼내 씁니다.
export interface RequestContext {
  ipAddress: string;
  userAgent: string | null;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContext>();
