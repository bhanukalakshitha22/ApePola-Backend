import { Entity, PrimaryColumn } from 'typeorm';
import type { StaffRole } from '../enums/staff-role.enum.js';

@Entity('user_roles')
export class UserRole {
  @PrimaryColumn('uuid') userId: string;
  @PrimaryColumn('text') role: StaffRole;
}
