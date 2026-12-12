import type { Server as SocketIOServer } from 'socket.io';

let ioRef: SocketIOServer | null = null;

export function setIO(io: SocketIOServer) {
  ioRef = io;
}

export function getIO(): SocketIOServer | null {
  return ioRef;
}
