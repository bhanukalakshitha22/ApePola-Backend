import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** One login on one device. Only a hash of the token is saved. */
@Entity('sessions')
export class Session {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') userId: string;
  @Column('text') tokenHash: string;
  /** The token before the last renewal. Seeing it again later means it was copied. */
  @Column('text', { nullable: true }) previousHash: string | null;
  @Column('timestamptz') rotatedAt: Date;
  @Column('timestamptz') expiresAt: Date;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
