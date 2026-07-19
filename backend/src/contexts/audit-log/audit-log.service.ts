import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdminAuditLog } from './domain/audit-log.entity';
import { requestContextStorage } from '../../core/context/request-context';

export interface PaginatedAuditLogs {
  items: AdminAuditLog[];
  total: number;
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AdminAuditLog)
    private readonly auditLogRepository: Repository<AdminAuditLog>,
  ) {}

  async record(
    action: string,
    actorEmail: string,
    targetId: string | null,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    // 이 호출부(서비스 계층)에서는 요청 정보를 직접 알 수 없으므로, 요청 미들웨어가
    // AsyncLocalStorage에 채워둔 값을 꺼내 씁니다. 배치/크론처럼 요청 컨텍스트 밖에서
    // 호출되는 경우(예: 시스템 자동 취소)에는 store가 없어 null로 남습니다.
    const context = requestContextStorage.getStore();
    const log = this.auditLogRepository.create({
      action,
      actorEmail,
      targetId,
      detail: detail ?? null,
      ipAddress: context?.ipAddress ?? null,
      userAgent: context?.userAgent ?? null,
    });
    await this.auditLogRepository.save(log);
  }

  async findAll(page: number, limit: number): Promise<PaginatedAuditLogs> {
    const [items, total] = await this.auditLogRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total };
  }
}
