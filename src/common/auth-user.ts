/** The logged-in person. Set on the request by JwtAuthGuard. */
export class AuthUser {
  id: string;
  sessionId: string;
  roles: string[];
}
