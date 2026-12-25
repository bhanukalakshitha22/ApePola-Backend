import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** Old NIC: 9 digits and V or X. New NIC: 12 digits. */
export const IsNic = () => applyDecorators(
  Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : value)),
  Matches(/^(\d{9}[VX]|\d{12})$/, { message: 'Enter a NIC number like 851234567V or 198512345678.' }),
);
