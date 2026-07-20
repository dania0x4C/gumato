import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { EmailService } from './email.interface';
import { ConsoleEmailService } from './console-email.service';

@Injectable()
export class GmailEmailService implements EmailService, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Email');
  private transporter: nodemailer.Transporter | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly fallback: ConsoleEmailService,
  ) {}

  async onModuleInit(): Promise<void> {
    const user = this.configService.get<string>('email.gmailUser');
    const pass = this.configService.get<string>('email.gmailAppPassword');
    // 자격증명이 없으면(로컬 개발 등) transporter를 아예 만들지 않고 항상 콘솔 로그로 대체합니다.
    if (!user || !pass) {
      return;
    }

    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
    });

    // Gmail과의 실제 네트워크 핸드셰이크가 필요한 연결 검증은 부가 기능(이메일 발송)일
    // 뿐이므로, 여기서 실패를 던지면 서버 전체 부팅이 막힙니다. Gmail이 일시적으로
    // 느리거나 검증이 실패해도 서버는 뜨게 하고, 실제 send() 호출 시점에 진짜 실패라면
    // 그때 예외가 발생하도록 완화합니다.
    try {
      await this.transporter.verify();
      this.logger.log('Gmail transporter 초기화 및 검증 완료');
    } catch (error) {
      this.logger.warn(
        `Gmail transporter 검증 실패(서버는 계속 기동하며, 이 문제가 해결되기 전까지 이메일 발송이 실패할 수 있습니다): ${error}`,
      );
    }
  }

  onModuleDestroy(): void {
    this.transporter?.close();
  }

  async send(to: string, subject: string, body: string): Promise<void> {
    if (!this.transporter) {
      return this.fallback.send(to, subject, body);
    }

    const fromAddress = this.configService.get<string>('email.fromAddress');
    const gmailUser = this.configService.get<string>('email.gmailUser');

    try {
      await this.transporter.sendMail({
        from: fromAddress || gmailUser,
        to,
        subject,
        text: body,
      });
    } catch (error) {
      this.logger.error(
        `Gmail 발송 실패: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new Error('이메일 발송에 실패했습니다.');
    }
  }
}
