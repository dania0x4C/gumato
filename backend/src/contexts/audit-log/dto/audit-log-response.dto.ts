import { AdminAuditLog } from '../domain/audit-log.entity';

export interface AuditLogResponseDto {
  id: string;
  action: string;
  actorEmail: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export const toAuditLogResponseDto = (log: AdminAuditLog): AuditLogResponseDto => ({
  id: log.id,
  action: log.action,
  actorEmail: log.actorEmail,
  targetId: log.targetId,
  detail: log.detail,
  ipAddress: log.ipAddress,
  userAgent: log.userAgent,
  createdAt: log.createdAt,
});

export interface PaginatedAuditLogsResponseDto {
  items: AuditLogResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
