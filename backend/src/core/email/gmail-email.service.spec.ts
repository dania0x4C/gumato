import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { GmailEmailService } from './gmail-email.service';
import { ConsoleEmailService } from './console-email.service';

jest.mock('nodemailer');

describe('GmailEmailService', () => {
  let configService: jest.Mocked<Pick<ConfigService, 'get'>>;
  let fallback: jest.Mocked<Pick<ConsoleEmailService, 'send'>>;
  let transporterMock: { sendMail: jest.Mock; verify: jest.Mock; close: jest.Mock };
  let service: GmailEmailService;

  beforeEach(() => {
    transporterMock = {
      sendMail: jest.fn().mockResolvedValue(undefined),
      verify: jest.fn().mockResolvedValue(true),
      close: jest.fn(),
    };
    (nodemailer.createTransport as jest.Mock).mockReturnValue(transporterMock);
    fallback = { send: jest.fn().mockResolvedValue(undefined) };
    configService = { get: jest.fn() };

    service = new GmailEmailService(
      configService as unknown as ConfigService,
      fallback as unknown as ConsoleEmailService,
    );
  });

  describe('onModuleInit', () => {
    it('자격증명이 없으면 transporter를 만들지 않는다', async () => {
      configService.get.mockReturnValue('');

      await service.onModuleInit();

      expect(nodemailer.createTransport).not.toHaveBeenCalled();
    });

    it('자격증명이 있으면 transporter를 만들고 검증한다', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'email.gmailUser' ? 'me@gmail.com' : 'app-password',
      );

      await service.onModuleInit();

      expect(nodemailer.createTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          service: 'gmail',
          auth: { user: 'me@gmail.com', pass: 'app-password' },
        }),
      );
      expect(transporterMock.verify).toHaveBeenCalled();
    });

    it('검증이 실패해도 예외를 던지지 않는다(서버 부팅을 막지 않음)', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'email.gmailUser' ? 'me@gmail.com' : 'app-password',
      );
      transporterMock.verify.mockRejectedValue(new Error('handshake failed'));

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });
  });

  describe('send', () => {
    it('transporter가 없으면(자격증명 미설정) 콘솔 대체로 보낸다', async () => {
      configService.get.mockReturnValue('');
      await service.onModuleInit();

      await service.send('user@example.com', '제목', '내용');

      expect(fallback.send).toHaveBeenCalledWith('user@example.com', '제목', '내용');
      expect(transporterMock.sendMail).not.toHaveBeenCalled();
    });

    it('transporter가 있으면 실제로 발송한다', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email.gmailUser') return 'me@gmail.com';
        if (key === 'email.gmailAppPassword') return 'app-password';
        if (key === 'email.fromAddress') return 'no-reply@gumato.kro.kr';
        return '';
      });
      await service.onModuleInit();

      await service.send('user@example.com', '제목', '내용');

      expect(transporterMock.sendMail).toHaveBeenCalledWith({
        from: 'no-reply@gumato.kro.kr',
        to: 'user@example.com',
        subject: '제목',
        text: '내용',
      });
    });

    it('발신 주소가 비어있으면 gmailUser를 발신 주소로 쓴다', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email.gmailUser') return 'me@gmail.com';
        if (key === 'email.gmailAppPassword') return 'app-password';
        return '';
      });
      await service.onModuleInit();

      await service.send('user@example.com', '제목', '내용');

      expect(transporterMock.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'me@gmail.com' }),
      );
    });

    it('발송 실패 시 에러를 던진다', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'email.gmailUser' ? 'me@gmail.com' : 'app-password',
      );
      await service.onModuleInit();
      transporterMock.sendMail.mockRejectedValue(new Error('SMTP down'));

      await expect(service.send('user@example.com', '제목', '내용')).rejects.toThrow(
        '이메일 발송에 실패했습니다.',
      );
    });
  });
});
