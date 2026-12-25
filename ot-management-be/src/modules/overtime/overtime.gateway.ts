import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { JwtPayload } from '@/common';
import { isWeekend, isWeekendOvertimeHiddenFrom } from '@/utils';
import { OvertimeResponseDto } from './overtime.response';

export type OvertimeEventType = 'created' | 'updated' | 'deleted';

export interface OvertimeEventPayload {
  overtime: OvertimeResponseDto;
  actor: { id: string; name: string };
}

/** Sockets of users who may see everyone's weekend overtime. */
const WEEKEND_ROOM = 'overtime:weekend';
const userRoom = (userId: string) => `user:${userId}`;

const rawOrigins = process.env.CORS_ORIGINS?.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

@Injectable()
@WebSocketGateway({
  // Same HTTP server/port as the REST API; browser connects to `/socket.io`.
  cors: { origin: rawOrigins && rawOrigins.length ? rawOrigins : true, credentials: true },
})
export class OvertimeGateway implements OnGatewayConnection {
  @WebSocketServer() private readonly server!: Server;

  constructor(private readonly jwtService: JwtService) {}

  handleConnection(client: Socket): void {
    const user = this.identify(client);
    if (!user) return;
    void client.join(userRoom(user.id));
    if (!isWeekendOvertimeHiddenFrom(user)) void client.join(WEEKEND_ROOM);
  }

  /**
   * The signed-in user behind a socket, or null. The token only decides which
   * events arrive, so an expired one still counts: a reconnect can happen
   * before the client has refreshed it.
   */
  private identify(client: Socket): JwtPayload | null {
    const token: unknown = client.handshake.auth?.token;
    if (typeof token !== 'string') return null;
    try {
      return this.jwtService.verify<JwtPayload>(token, { ignoreExpiration: true });
    } catch {
      return null;
    }
  }

  /**
   * Broadcast a change. Weekend overtime only reaches its owner and the sockets
   * known to be allowed to see it — an unidentified socket gets none.
   * `previous` is the entry before an update.
   */
  emit(type: OvertimeEventType, payload: OvertimeEventPayload, previous?: OvertimeResponseDto): void {
    // `server` is undefined until the socket adapter attaches; guard for safety.
    if (!this.server) return;

    const { overtime, actor } = payload;
    if (!isWeekend(new Date(overtime.date))) {
      this.server.emit(`overtime:${type}`, payload);
      return;
    }

    const allowed = [WEEKEND_ROOM, userRoom(overtime.userId)];
    this.server.to(allowed).emit(`overtime:${type}`, payload);

    // Moved from a weekday onto a weekend: for everyone else it is simply gone.
    if (previous && !isWeekend(new Date(previous.date))) {
      this.server.except(allowed).emit('overtime:deleted', { overtime: previous, actor });
    }
  }
}
