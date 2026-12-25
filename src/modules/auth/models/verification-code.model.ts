import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { CodePurpose } from '../enums/code-purpose.enum.js';

@Entity('verification_codes')
export class VerificationCode {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') userId: string;
  @Column('text') purpose: CodePurpose;
  /** The email or phone the code was sent to. */
  @Column('text') target: string;
  @Column('text') codeHash: string;
  @Column('int', { default: 0 }) attempts: number;
  @Column('timestamptz') expiresAt: Date;
  @Column('timestamptz', { nullable: true }) usedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
