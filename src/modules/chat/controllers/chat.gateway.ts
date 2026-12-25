import { type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { SessionsService } from '../../auth/services/sessions.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';

/**
 * Tells a website at once that something is new. The website connects to the namespace "/chat" with `auth: { token }`.
 * Only IDs are sent. The website then loads the message with a normal request, which checks the permission every time (B2B-08).
 */
@WebSocketGateway({ namespace: 'chat' })
export class ChatGateway implements OnGatewayInit {
  @WebSocketServer() private readonly server?: Namespace;
  constructor(private readonly sessions: SessionsService, private readonly sellers: ApplicationsService) {}

  afterInit(server: Namespace) {
    server.use((socket, next) => { this.login(socket).then(() => next(), () => next(new Error('LOGIN_NEEDED'))); });
  }
  private async login(socket: Socket) {
    const token = String(socket.handshake.auth?.token ?? '');
    const user = await this.sessions.authenticate(token);
    await socket.join(await this.sellers.approvedBusinessId(user.id));
    // The connection ends with the token. The website connects again with a new one.
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { exp: number };
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
    socket.on('disconnect', () => clearTimeout(timer));
  }
  /** The worker has no web server, so there it does nothing. */
  tell(businessIds: string[], event: 'message' | 'read' | 'order', data: Record<string, unknown>) { this.server?.to(businessIds).emit(event, data); }
}
