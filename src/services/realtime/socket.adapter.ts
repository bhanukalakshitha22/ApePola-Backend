import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server, ServerOptions } from 'socket.io';
import { env } from '../../config/env.js';
import { RedisService } from '../redis/redis.service.js';

/** Socket.IO through Redis, so a message reaches a person who is connected to another API container. */
export class SocketAdapter extends IoAdapter {
  constructor(private readonly app: INestApplicationContext) { super(app); }
  override createIOServer(port: number, options?: ServerOptions) {
    const server: Server = super.createIOServer(port, { ...options, path: '/api/socket.io', cors: { origin: env.WEB_URL, credentials: true }, maxHttpBufferSize: 10_000 } as ServerOptions);
    const { publisher, subscriber } = this.app.get(RedisService).pubSub();
    server.adapter(createAdapter(publisher, subscriber, { key: `apepola-${env.NODE_ENV}` }));
    return server;
  }
}
