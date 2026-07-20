import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Inquiry } from './domain/inquiry.entity';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { InquiryQueryDto } from './dto/inquiry-query.dto';
import { AdminInquiryQueryDto } from './dto/admin-inquiry-query.dto';
import { InquiryStatus } from './dto/inquiry-status.enum';
import { AuditLogService } from '../audit-log/audit-log.service';
import { EMAIL_SERVICE, EmailService } from '../../core/email/email.interface';

export interface PaginatedInquiries {
  items: Inquiry[];
  total: number;
}

@Injectable()
export class InquiryService {
  constructor(
    @InjectRepository(Inquiry)
    private readonly inquiryRepository: Repository<Inquiry>,
    private readonly auditLogService: AuditLogService,
    @Inject(EMAIL_SERVICE)
    private readonly emailService: EmailService,
  ) {}

  async create(userId: string, dto: CreateInquiryDto): Promise<Inquiry> {
    const inquiry = this.inquiryRepository.create({
      user: { id: userId },
      title: dto.title,
      content: dto.content,
    });
    const saved = await this.inquiryRepository.save(inquiry);
    return this.findByIdOrFail(saved.id);
  }

  async findAllForUser(userId: string, query: InquiryQueryDto): Promise<PaginatedInquiries> {
    const [items, total] = await this.inquiryRepository.findAndCount({
      where: { user: { id: userId } },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return { items, total };
  }

  async findByIdForUser(userId: string, id: string): Promise<Inquiry> {
    const inquiry = await this.findByIdOrFail(id);
    if (inquiry.user.id !== userId) {
      throw new ForbiddenException('본인이 작성한 문의만 조회할 수 있습니다.');
    }
    return inquiry;
  }

  async findAllForAdmin(query: AdminInquiryQueryDto): Promise<PaginatedInquiries> {
    const qb = this.inquiryRepository
      .createQueryBuilder('inquiry')
      .leftJoinAndSelect('inquiry.user', 'user')
      .orderBy('inquiry.createdAt', 'DESC');

    if (query.status === InquiryStatus.PENDING) {
      qb.andWhere('inquiry.answer IS NULL');
    } else if (query.status === InquiryStatus.ANSWERED) {
      qb.andWhere('inquiry.answer IS NOT NULL');
    }

    const total = await qb.getCount();
    if (total === 0) {
      return { items: [], total: 0 };
    }

    const items = await qb
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getMany();
    return { items, total };
  }

  async findByIdForAdmin(id: string): Promise<Inquiry> {
    return this.findByIdOrFail(id);
  }

  async answer(id: string, answerText: string, actorEmail: string): Promise<Inquiry> {
    const inquiry = await this.findByIdOrFail(id);
    inquiry.answer = answerText;
    inquiry.answeredAt = new Date();
    const saved = await this.inquiryRepository.save(inquiry);
    await this.auditLogService.record('inquiry.answer', actorEmail, id, { answer: answerText });

    // 이메일이 설정되지 않은 환경(콘솔 로그 대체)에서도 실패하지 않도록 fire-and-forget이
    // 아니라 await하되, 발송 실패가 답변 저장 자체를 실패시키지 않도록 여기서 막습니다.
    try {
      await this.emailService.send(
        saved.user.email,
        '[규마토] 문의하신 내용에 답변이 등록되었습니다',
        `문의하신 "${saved.title}"에 대한 답변이 등록되었습니다.\n\n${answerText}\n\n마이페이지에서 전체 내용을 확인하실 수 있습니다.`,
      );
    } catch {
      // 이메일 발송 실패는 답변 등록 자체를 막을 이유가 아닙니다(고객은 마이페이지에서 확인 가능).
    }

    return saved;
  }

  private async findByIdOrFail(id: string): Promise<Inquiry> {
    const inquiry = await this.inquiryRepository.findOne({ where: { id } });
    if (!inquiry) {
      throw new NotFoundException('문의를 찾을 수 없습니다.');
    }
    return inquiry;
  }
}
