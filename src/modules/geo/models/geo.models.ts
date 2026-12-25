import { Column, Entity, PrimaryColumn } from 'typeorm';

abstract class Place {
  @PrimaryColumn('int') id: number;
  @Column('text') nameEn: string;
  @Column('text') nameSi: string;
  @Column('text') nameTa: string;
}
@Entity('provinces') export class Province extends Place {}
@Entity('districts')
export class District extends Place {
  @Column('int') provinceId: number;
  @Column('text') slug: string;
}
@Entity('towns')
export class Town extends Place {
  @Column('int') districtId: number;
}
