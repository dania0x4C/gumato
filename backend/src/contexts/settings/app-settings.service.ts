import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { AppSettings } from './domain/app-settings.entity';
import { UpdateAppSettingsDto } from './dto/update-app-settings.dto';
import { AuditLogService } from '../audit-log/audit-log.service';

@Injectable()
export class AppSettingsService {
  constructor(
    @InjectRepository(AppSettings)
    private readonly settingsRepository: Repository<AppSettings>,
    private readonly configService: ConfigService,
    private readonly auditLogService: AuditLogService,
  ) {}

  // 설정은 한 행만 존재하는 싱글턴입니다. 처음 조회될 때 행이 없으면 기존
  // 환경변수(SHIPPING_FEE 등) 기본값으로 자동 생성해, 이 기능 배포 직후에도
  // 운영 중이던 배송비/재고임계치가 갑자기 바뀌지 않도록 합니다.
  async get(): Promise<AppSettings> {
    const [existing] = await this.settingsRepository.find({ take: 1 });
    if (existing) {
      return existing;
    }
    const seeded = this.settingsRepository.create({
      shippingFee: this.configService.get<number>('shipping.fee') ?? 3000,
      freeShippingThreshold: this.configService.get<number>('shipping.freeThreshold') ?? 30000,
      lowStockThreshold: this.configService.get<number>('inventory.lowStockThreshold') ?? 5,
    });
    return this.settingsRepository.save(seeded);
  }

  async update(dto: UpdateAppSettingsDto, actorEmail: string): Promise<AppSettings> {
    const settings = await this.get();
    Object.assign(settings, dto);
    const saved = await this.settingsRepository.save(settings);
    await this.auditLogService.record('app_settings.update', actorEmail, saved.id, { ...dto });
    return saved;
  }
}
