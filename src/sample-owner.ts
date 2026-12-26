import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { parseContact } from './common/validators/index.js';
import { isProduction } from './config/env.js';
import { SubscriptionService } from './modules/subscription/services/subscription.service.js';
import { UsersService } from './modules/users/services/users.service.js';

// Gives one of the invented shops from sample-data to your own account, to try the seller's pages:
//   npm run sample-owner -- you@example.com village-craft-house
const [who, slug = 'village-craft-house'] = process.argv.slice(2);
const contact = parseContact(who);
if (isProduction || !contact) {
  console.error(isProduction ? 'Sample shops are only for development.' : 'Use: npm run sample-owner -- <email or mobile> [shop, such as village-craft-house]');
  process.exit(1);
}
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const db = app.get(DataSource);
const user = await app.get(UsersService).findByContact(contact);
let problem = '';
if (!user?.verifiedAt) problem = 'Register and verify this account first.';
else if ((await db.query('SELECT 1 FROM businesses WHERE owner_user_id = $1', [user.id])).length) problem = 'This account already has a shop, or an application for one.';
else {
  // Only a shop that still belongs to its invented owner. A real shop can never change hands here.
  const [rows] = await db.query(`UPDATE businesses b SET owner_user_id = $1 FROM stores s, users u WHERE s.business_id = b.id AND u.id = b.owner_user_id AND s.slug = $2 AND u.email LIKE '%@sample.invalid' RETURNING b.name`, [user.id, slug]);
  if (rows.length) console.log(`${rows[0].name} is yours now. Log in and open /seller/orders.`);
  else problem = 'There is no free sample shop with this name.';
}
// Every approved shop has a plan. Also for a sample shop that you got before sample shops had one.
if (user) for (const b of await db.query(`SELECT id FROM businesses WHERE owner_user_id = $1 AND nic_number = 'SAMPLE'`, [user.id])) await app.get(SubscriptionService).startStandard(b.id);
if (problem) console.error(problem);
await app.close();
process.exit(problem ? 1 : 0);
