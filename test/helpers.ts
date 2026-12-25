import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { MessageQueueService, type CodeJob } from '../src/modules/notifications/services/message-queue.service.js';
import { StaffRole } from '../src/modules/roles/enums/staff-role.enum.js';
import { RolesService } from '../src/modules/roles/services/roles.service.js';
import { RedisService } from '../src/services/redis/redis.service.js';
import { StorageService } from '../src/services/storage/storage.service.js';
import { setup } from '../src/setup.js';

export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
export const PASSWORD = 'a-long-password';

/** The real API. Only the queue is replaced, so the tests can read the codes. */
export async function start() {
  const codes: CodeJob[] = [];
  const emails: string[] = [];
  const ref = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MessageQueueService).useValue({ code: async (j: CodeJob) => void codes.push(j), notification: async (id: string) => void emails.push(id) }).compile();
  const app = setup(ref.createNestApplication<NestExpressApplication>({ logger: ['error'] }));
  await app.init();
  await app.get(StorageService).prepare();
  const db = app.get(DataSource);
  const redis = app.get(RedisService).client;
  await redis.flushdb();
  const http = () => request(app.getHttpServer());
  const codeFor = (contact: string) => codes.findLast((c) => c.contact.value === contact)!.code;
  let n = 0;

  async function user(name = 'Kumari Perera', ...roles: string[]) {
    const contact = `user${++n}-${Date.now()}@example.lk`;
    await http().post('/api/auth/register').send({ name, contact, password: PASSWORD, language: 'en' }).expect(202);
    const res = await http().post('/api/auth/verify').send({ contact, code: codeFor(contact) }).expect(200);
    const token = res.body.accessToken as string;
    const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) => http()[m](`/api${path}`).set('Authorization', `Bearer ${token}`);
    const id = (await call('get', '/me').expect(200)).body.id as string;
    for (const r of roles) await app.get(RolesService).change(null, id, r as StaffRole, true);
    await redis.flushdb();
    return { id, contact, token, call, cookie: res.headers['set-cookie']?.[0] as string };
  }
  return { app, db, redis, http, codes, emails, codeFor, user };
}
export type World = Awaited<ReturnType<typeof start>>;
