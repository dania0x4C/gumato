export interface AiDatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  name: string;
}

// AI 챗봇이 상품 정보를 조회할 때 쓰는 별도 읽기전용 DB 접속 정보입니다. 메인 DB와 물리적으로
// 같은 MySQL 서버/스키마를 쓰지만, gumato_ai_ro 계정은 product_chat_view에 대한 SELECT 권한만
// 가지고 있어(회원/주문/결제 테이블 접근 불가) 코드 실수와 무관하게 DB 레벨에서 데이터
// 접근이 원천 차단됩니다(backend/docker/mysql-init/01-ai-readonly.sh 참고).
export const aiDatabaseConfig = (): { aiDatabase: AiDatabaseConfig } => ({
  aiDatabase: {
    host: process.env.AI_DB_HOST ?? process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.AI_DB_PORT ?? process.env.DB_PORT ?? 3306),
    user: process.env.AI_DB_USER ?? 'gumato_ai_ro',
    password: process.env.AI_DB_PASSWORD ?? '',
    name: process.env.AI_DB_NAME ?? process.env.DB_NAME ?? 'gumato',
  },
});
