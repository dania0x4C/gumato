import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// 연결에 실패한 뒤 다시 시도하기까지 기다리는 시간입니다. 챗봇 요청마다 실패할 게 뻔한
// 접속을 반복하지 않게 하되, 운영자가 계정을 만든 뒤에는 재시작 없이 곧 붙도록 짧게 둡니다.
const RETRY_COOLDOWN_MS = 60_000;

// 챗봇 전용 읽기전용 커넥션(aiReadOnly)을 첫 사용 시점에 연결합니다.
// 앱 기동 시 바로 연결하면, 이 계정(gumato_ai_ro)이 아직 없는 DB(운영 DB에 생성
// 스크립트를 적용하기 전, CI 등)에서 TypeORM이 연결을 재시도하다 **앱 전체가 기동에
// 실패**합니다. 챗봇은 부가 기능이라 이 계정이 없어도 쇼핑몰은 정상 동작해야 하므로,
// app.module에서 manualInitialization으로 기동 시 연결을 건너뛰고 여기서 지연 연결합니다.
// 연결할 수 없으면 챗봇 요청만 503으로 거절합니다(쓰기 권한 있는 기본 계정으로 대체하지
// 않는 이유: DB 레벨 최소권한이 이 커넥션의 존재 이유라서, 조용히 우회하면 안 됩니다).
@Injectable()
export class AiReadOnlyConnection {
  private readonly logger = new Logger(AiReadOnlyConnection.name);
  private connecting: Promise<void> | null = null;
  private lastFailureAt: number | null = null;

  constructor(@InjectDataSource('aiReadOnly') private readonly dataSource: DataSource) {}

  async ensureConnected(): Promise<void> {
    if (this.dataSource.isInitialized) {
      return;
    }
    if (this.lastFailureAt !== null && Date.now() - this.lastFailureAt < RETRY_COOLDOWN_MS) {
      throw this.unavailable();
    }
    // 동시에 들어온 첫 요청들이 각자 initialize()를 부르지 않도록 진행 중인 연결을 공유합니다.
    this.connecting ??= this.dataSource
      .initialize()
      .then(() => undefined)
      .finally(() => {
        this.connecting = null;
      });
    try {
      await this.connecting;
    } catch (error) {
      this.lastFailureAt = Date.now();
      this.logger.error(`챗봇 읽기전용 DB 연결 실패 — 챗봇 요청을 거절합니다: ${error}`);
      throw this.unavailable();
    }
  }

  private unavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException(
      'AI 상담을 준비 중입니다. 잠시 후 다시 이용하시거나 1:1 문의를 이용해주세요.',
    );
  }
}
