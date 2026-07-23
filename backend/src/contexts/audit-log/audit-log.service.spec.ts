import { Repository } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { AdminAuditLog } from './domain/audit-log.entity';
import { requestContextStorage } from '../../core/context/request-context';

describe('AuditLogService', () => {
  let auditLogRepository: jest.Mocked<
    Pick<Repository<AdminAuditLog>, 'create' | 'save' | 'findAndCount'>
  >;
  let service: AuditLogService;

  beforeEach(() => {
    auditLogRepository = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve(value)),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    service = new AuditLogService(auditLogRepository as unknown as Repository<AdminAuditLog>);
  });

  describe('record', () => {
    it('행동/행위자/대상/상세정보를 저장한다', async () => {
      await service.record('product.update', 'admin@example.com', 'product-1', { price: 5000 });

      expect(auditLogRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'product.update',
          actorEmail: 'admin@example.com',
          targetId: 'product-1',
          detail: { price: 5000 },
        }),
      );
    });

    it('상세정보 없이 호출하면 detail을 null로 저장한다', async () => {
      await service.record('review.delete', 'admin@example.com', 'review-1');

      expect(auditLogRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ detail: null }),
      );
    });

    it('요청 컨텍스트(IP/User-Agent)가 있으면 함께 저장한다', async () => {
      await requestContextStorage.run(
        {
          ipAddress: '203.0.113.10',
          userAgent: 'Mozilla/5.0',
          correlationId: 'test-correlation-id',
        },
        () => service.record('product.update', 'admin@example.com', 'product-1'),
      );

      expect(auditLogRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ ipAddress: '203.0.113.10', userAgent: 'Mozilla/5.0' }),
      );
    });

    it('요청 컨텍스트 밖(배치/크론 등)에서 호출되면 IP/User-Agent를 null로 저장한다', async () => {
      await service.record('order.system_cancel', 'system', 'order-1');

      expect(auditLogRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ ipAddress: null, userAgent: null }),
      );
    });
  });

  describe('findAll', () => {
    it('페이지/개수에 맞춰 skip·take를 계산해 조회한다', async () => {
      await service.findAll(3, 10);

      expect(auditLogRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 10, order: { createdAt: 'DESC' } }),
      );
    });

    it('총 개수(total)와 항목(items)을 그대로 반환한다', async () => {
      const logs = [{ id: 'log-1' }] as AdminAuditLog[];
      auditLogRepository.findAndCount.mockResolvedValue([logs, 1]);

      const result = await service.findAll(1, 20);

      expect(result.items).toBe(logs);
      expect(result.total).toBe(1);
    });
  });
});
