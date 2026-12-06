import { parseClientEvent, type ClientEvent, type ServerEvent } from '@foto-roulette/shared';
import type { TransportFactory, TransportListener } from '../net';

/** One mock connection attempt, driven by hand. */
export interface MockSocket {
  /** Every client event sent on this socket, validated against the contract. */
  sent: ClientEvent[];
  closed: boolean;
  open(): void;
  receive(event: ServerEvent): void;
  /** The server or network drops the connection. */
  drop(): void;
  listener: TransportListener;
  /** Set it to answer client events. */
  onSend?: (event: ClientEvent) => void;
}

export interface MockNetwork {
  transport: TransportFactory;
  sockets: MockSocket[];
  latest(): MockSocket;
}

export function createMockNetwork(onSocket?: (socket: MockSocket) => void): MockNetwork {
  const sockets: MockSocket[] = [];
  return {
    sockets,
    latest() {
      const socket = sockets.at(-1);
      if (!socket) throw new Error('No socket has been created');
      return socket;
    },
    transport(listener) {
      const socket: MockSocket = {
        sent: [],
        closed: false,
        listener,
        open: () => listener.open(),
        receive: (event) => listener.message(JSON.stringify(event)),
        drop() {
          socket.closed = true;
          listener.close();
        },
      };
      sockets.push(socket);
      onSocket?.(socket);
      return {
        send(data) {
          const event = parseClientEvent(JSON.parse(data));
          if (!event.success) throw new Error(`Invalid client event: ${event.error.message}`);
          socket.sent.push(event.data);
          socket.onSend?.(event.data);
        },
        close() {
          socket.closed = true;
        },
      };
    },
  };
}
