import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { AppSettingsService } from './app-settings.service';
import { AppSettings } from './domain/app-settings.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('AppSettingsService', () => {
  let settingsRepository: jest.Mocked<Pick<Repository<AppSettings>, 'find' | 'create' | 'save'>>;
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let service: AppSettingsService;

  beforeEach(() => {
    settingsRepository = {
      find: jest.fn(),
      create: jest.fn().mockImplementation((value) => value),
      save: jest
        .fn()
        .mockImplementation((value) => Promise.resolve({ id: 'settings-1', ...value })),
    };
    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'shipping.fee') return 3000;
        if (key === 'shipping.freeThreshold') return 30000;
        if (key === 'inventory.lowStockThreshold') return 5;
        return undefined;
      }),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new AppSettingsService(
      settingsRepository as unknown as Repository<AppSettings>,
      configService as unknown as ConfigService,
      auditLogService as unknown as AuditLogService,
    );
  });

  describe('get', () => {
    it('행이 없으면 기존 환경변수 기본값으로 자동 생성한다', async () => {
      settingsRepository.find.mockResolvedValue([]);

      const settings = await service.get();

      expect(settingsRepository.create).toHaveBeenCalledWith({
        shippingFee: 3000,
        freeShippingThreshold: 30000,
        lowStockThreshold: 5,
      });
      expect(settings.shippingFee).toBe(3000);
    });

    it('환경변수가 설정되지 않았으면 하드코딩된 기본값을 쓴다', async () => {
      settingsRepository.find.mockResolvedValue([]);
      configService.get.mockReturnValue(undefined);

      const settings = await service.get();

      expect(settings.shippingFee).toBe(3000);
      expect(settings.freeShippingThreshold).toBe(30000);
      expect(settings.lowStockThreshold).toBe(5);
    });

    it('이미 행이 있으면 새로 만들지 않고 그대로 반환한다', async () => {
      const existing = {
        id: 'settings-1',
        shippingFee: 5000,
        freeShippingThreshold: 50000,
        lowStockThreshold: 10,
        updatedAt: new Date(),
      } as AppSettings;
      settingsRepository.find.mockResolvedValue([existing]);

      const settings = await service.get();

      expect(settings).toBe(existing);
      expect(settingsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('일부 값만 보내도 나머지 값은 유지한 채로 병합해 저장하고 감사로그를 남긴다', async () => {
      const existing = {
        id: 'settings-1',
        shippingFee: 3000,
        freeShippingThreshold: 30000,
        lowStockThreshold: 5,
        updatedAt: new Date(),
      } as AppSettings;
      settingsRepository.find.mockResolvedValue([existing]);

      const result = await service.update({ shippingFee: 4000 }, 'admin@example.com');

      expect(result.shippingFee).toBe(4000);
      expect(result.freeShippingThreshold).toBe(30000);
      expect(result.lowStockThreshold).toBe(5);
      expect(auditLogService.record).toHaveBeenCalledWith(
        'app_settings.update',
        'admin@example.com',
        'settings-1',
        { shippingFee: 4000 },
      );
    });
  });
});
