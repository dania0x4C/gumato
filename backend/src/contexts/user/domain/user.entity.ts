import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserRole } from './user-role.enum';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  // select: false — Order/Review/WishlistItem 등이 User를 eager 로드할 때마다 매번 이
  // 해시가 함께 실리는 것을 막습니다. 필요한 곳(로그인, 관리자 승격 시 본인 비밀번호
  // 재확인)에서는 명시적으로 select에 포함시켜서 가져옵니다.
  @Column({ select: false })
  passwordHash: string;

  @Column()
  name: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.CUSTOMER })
  role: UserRole;

  // 원본 토큰은 알림(이메일/문자)으로만 전달되고 DB에는 해시만 저장됩니다.
  @Column({ type: 'varchar', nullable: true, select: false })
  passwordResetTokenHash: string | null;

  @Column({ type: 'timestamp', nullable: true })
  passwordResetExpiresAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
