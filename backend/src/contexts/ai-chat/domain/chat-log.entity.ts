import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

// 질문/답변은 저장 전 redactPii()로 마스킹합니다(core/redact-pii.util.ts). AI 상호작용을
// 사후에 검토할 수 있는 감사 기록이자, 평가(eval)용 실사용 데이터 원천입니다.
@Entity('chat_logs')
export class ChatLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  question: string;

  @Column({ type: 'text' })
  answer: string;

  @Column()
  inputTokens: number;

  @Column()
  outputTokens: number;

  @Column({ type: 'enum', enum: ['up', 'down'], nullable: true })
  feedback: 'up' | 'down' | null;

  @CreateDateColumn()
  createdAt: Date;
}
