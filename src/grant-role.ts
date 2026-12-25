import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { parseContact } from './common/validators/index.js';
import { StaffRole } from './modules/roles/enums/staff-role.enum.js';
import { RolesService } from './modules/roles/services/roles.service.js';
import { UsersService } from './modules/users/services/users.service.js';

// Makes the first administrator:  npm run grant-role -- you@example.com admin
const [who, role] = process.argv.slice(2);
const contact = parseContact(who);
if (!contact || !Object.values(StaffRole).includes(role as StaffRole)) {
  console.error('Use: npm run grant-role -- <email or mobile> <admin|finance|support>');
  process.exit(1);
}
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const user = await app.get(UsersService).findByContact(contact);
if (!user?.verifiedAt) console.error('Register and verify this account first.');
else console.log('Roles now:', (await app.get(RolesService).change(null, user.id, role as StaffRole, true)).roles.join(', '));
await app.close();
process.exit(user?.verifiedAt ? 0 : 1);
