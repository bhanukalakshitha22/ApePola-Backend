import { IsEnum } from 'class-validator';
import { StaffRole } from '../enums/staff-role.enum.js';

export class RoleDto { @IsEnum(StaffRole) role: StaffRole; }
