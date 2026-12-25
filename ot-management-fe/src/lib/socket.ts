import { io, type Socket } from 'socket.io-client';
import { env } from '@/config/env';
import { useAuthStore } from '@/features/auth/store/auth.store';

// The REST base looks like `http://host:5000/api`; the socket lives on the
// same origin without the `/api` suffix (`http://host:5000`).
const SOCKET_URL = env.backendApiUrl.replace(/\/api\/?$/, '');

let socket: Socket | null = null;

/** Lazily-created shared socket connection. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      // Read on every (re)connect. The server decides from it which events this user may see.
      auth: (cb) => cb({ token: useAuthStore.getState().accessToken }),
    });
    // The server identifies a socket once, on connect — start over when the user changes.
    useAuthStore.subscribe((state, previous) => {
      if (state.user?.id !== previous.user?.id) socket?.disconnect().connect();
    });
  }
  return socket;
}
