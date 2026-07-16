import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdminAuditLog } from './domain/audit-log.entity';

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
    const log = this.auditLogRepository.create({
      action,
      actorEmail,
      targetId,
      detail: detail ?? null,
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
