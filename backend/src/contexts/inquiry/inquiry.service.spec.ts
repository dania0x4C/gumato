import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { InquiryService } from './inquiry.service';
import { Inquiry } from './domain/inquiry.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { EmailService } from '../../core/email/email.interface';
import { InquiryStatus } from './dto/inquiry-status.enum';

describe('InquiryService', () => {
  const dto = { title: '배송 문의', content: '언제 도착하나요?' };

  let inquiryRepository: jest.Mocked<
    Pick<Repository<Inquiry>, 'create' | 'save' | 'findOne' | 'findAndCount' | 'createQueryBuilder'>
  >;
  let auditLogService: jest.Mocked<Pick<AuditLogService, 'record'>>;
  let emailService: jest.Mocked<Pick<EmailService, 'send'>>;
  let queryBuilderMock: {
    leftJoinAndSelect: jest.Mock;
    orderBy: jest.Mock;
    andWhere: jest.Mock;
    getCount: jest.Mock;
    skip: jest.Mock;
    take: jest.Mock;
    getMany: jest.Mock;
  };
  let service: InquiryService;

  const buildInquiry = (overrides: Partial<Inquiry> = {}): Inquiry =>
    ({
      id: 'inquiry-1',
      user: { id: 'user-1', name: '홍길동', email: 'user@example.com' },
      title: dto.title,
      content: dto.content,
      answer: null,
      answeredAt: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
      ...overrides,
    }) as Inquiry;

  beforeEach(() => {
    queryBuilderMock = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    inquiryRepository = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation((value) => Promise.resolve({ id: 'inquiry-1', ...value })),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
    };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    emailService = { send: jest.fn().mockResolvedValue(undefined) };

    service = new InquiryService(
      inquiryRepository as unknown as Repository<Inquiry>,
      auditLogService as unknown as AuditLogService,
      emailService as unknown as EmailService,
    );
  });

  describe('create', () => {
    it('문의를 생성하고 다시 조회해서 반환한다', async () => {
      inquiryRepository.findOne.mockResolvedValue(buildInquiry());

      const result = await service.create('user-1', dto);

      expect(inquiryRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ user: { id: 'user-1' }, title: dto.title, content: dto.content }),
      );
      expect(result.id).toBe('inquiry-1');
    });
  });

  describe('findByIdForUser', () => {
    it('본인이 작성한 문의가 아니면 조회를 거부한다', async () => {
      inquiryRepository.findOne.mockResolvedValue(
        buildInquiry({ user: { id: 'other-user' } as never }),
      );

      await expect(service.findByIdForUser('user-1', 'inquiry-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('존재하지 않는 문의면 NotFoundException을 던진다', async () => {
      inquiryRepository.findOne.mockResolvedValue(null);

      await expect(service.findByIdForUser('user-1', 'missing')).rejects.toThrow(NotFoundException);
    });

    it('본인이 작성한 문의는 조회할 수 있다', async () => {
      inquiryRepository.findOne.mockResolvedValue(buildInquiry());

      const result = await service.findByIdForUser('user-1', 'inquiry-1');

      expect(result.id).toBe('inquiry-1');
    });
  });

  describe('findAllForAdmin', () => {
    it('status가 PENDING이면 미답변 조건을 추가한다', async () => {
      await service.findAllForAdmin({ page: 1, limit: 20, status: InquiryStatus.PENDING });

      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith('inquiry.answer IS NULL');
    });

    it('status가 ANSWERED면 답변완료 조건을 추가한다', async () => {
      await service.findAllForAdmin({ page: 1, limit: 20, status: InquiryStatus.ANSWERED });

      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith('inquiry.answer IS NOT NULL');
    });

    it('전체 건수가 0이면 쿼리 없이 빈 목록을 반환한다', async () => {
      queryBuilderMock.getCount.mockResolvedValue(0);

      const result = await service.findAllForAdmin({ page: 1, limit: 20 });

      expect(result).toEqual({ items: [], total: 0 });
      expect(queryBuilderMock.getMany).not.toHaveBeenCalled();
    });
  });

  describe('answer', () => {
    it('답변을 저장하고 감사로그를 남기고 이메일로 알린다', async () => {
      inquiryRepository.findOne.mockResolvedValue(buildInquiry());

      const result = await service.answer(
        'inquiry-1',
        '내일 도착 예정입니다.',
        'admin@example.com',
      );

      expect(inquiryRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ answer: '내일 도착 예정입니다.' }),
      );
      expect(auditLogService.record).toHaveBeenCalledWith(
        'inquiry.answer',
        'admin@example.com',
        'inquiry-1',
        expect.objectContaining({ answer: '내일 도착 예정입니다.' }),
      );
      expect(emailService.send).toHaveBeenCalledWith(
        'user@example.com',
        expect.stringContaining('답변'),
        expect.stringContaining('내일 도착 예정입니다.'),
      );
      expect(result.answer).toBe('내일 도착 예정입니다.');
    });

    it('이메일 발송이 실패해도 답변 저장 자체는 성공한다', async () => {
      inquiryRepository.findOne.mockResolvedValue(buildInquiry());
      emailService.send.mockRejectedValue(new Error('SMTP down'));

      const result = await service.answer('inquiry-1', '확인 중입니다.', 'admin@example.com');

      expect(result.answer).toBe('확인 중입니다.');
    });
  });
});
