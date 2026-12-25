import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/** A charge that is empty means: this courier does not go there. */
@Entity('couriers')
export class Courier {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') name: string;
  @Column('numeric', { nullable: true }) sameDistrictCharge: string | null;
  @Column('numeric', { nullable: true }) sameProvinceCharge: string | null;
  @Column('numeric', { nullable: true }) islandwideCharge: string | null;
  @Column('text', { nullable: true }) sameDistrictTime: string | null;
  @Column('text', { nullable: true }) sameProvinceTime: string | null;
  @Column('text', { nullable: true }) islandwideTime: string | null;
  /** Empty means all of Sri Lanka. */
  @Column('int', { array: true, nullable: true }) provinceIds: number[] | null;
  @Column('boolean') isActive: boolean;
}
@Entity('store_couriers')
export class StoreCourier {
  @PrimaryColumn('uuid') storeId: string;
  @PrimaryColumn('uuid') courierId: string;
}
@Entity('store_delivery_settings')
export class StoreDeliverySettings {
  @PrimaryColumn('uuid') storeId: string;
  @Column('boolean') ownEnabled: boolean;
  /** The seller's own delivery is free when the products cost this much. */
  @Column('numeric', { nullable: true }) freeAbove: string | null;
  @Column('boolean') courierEnabled: boolean;
  @Column('boolean') pickupEnabled: boolean;
}
@Entity('store_delivery_areas')
export class StoreDeliveryArea {
  @PrimaryColumn('uuid') storeId: string;
  @PrimaryColumn('int') districtId: number;
  @Column('numeric') charge: string;
  @Column('text') timeText: string;
}
