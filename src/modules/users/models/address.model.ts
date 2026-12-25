import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('addresses')
export class Address {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') userId: string;
  @Column('int') districtId: number;
  @Column('text') label: string;
  @Column('text') receiverName: string;
  @Column('text') phone: string;
  @Column('text') line: string;
  @Column('text') town: string;
  @Column('boolean') isDefault: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
