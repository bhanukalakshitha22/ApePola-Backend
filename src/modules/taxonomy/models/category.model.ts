import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { nullable: true }) parentId: string | null;
  @Column('text') slug: string;
  @Column('text') nameEn: string;
  @Column('text') nameSi: string;
  @Column('text') nameTa: string;
  @Column('boolean') isRestricted: boolean;
  /** Products here need ingredients and shelf life (PRD-08). Set on the main category. */
  @Column('boolean') needsFoodDetails: boolean;
  /** Fresh food can be returned for 24 hours, not 7 days (D4). Set on the main category. */
  @Column('boolean') isFresh: boolean;
  @Column('int') position: number;
}
