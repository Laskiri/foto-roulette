/** What a transport reports back. `close` is called once, also when connecting fails. */
export interface TransportListener {
  open(): void;
  message(data: unknown): void;
  close(): void;
}

/** One connection attempt. `close` is silent: it does not call the listener. */
export interface Transport {
  send(data: string): void;
  close(): void;
}

/** Starts connecting. Replace it to run the app against a mock socket. */
export type TransportFactory = (listener: TransportListener) => Transport;

export function webSocketTransport(url: string): TransportFactory {
  return (listener) => {
    const socket = new WebSocket(url);
    socket.onopen = () => listener.open();
    socket.onmessage = (message: MessageEvent<unknown>) => listener.message(message.data);
    // A failed socket always reports `close` after `error`.
    socket.onclose = () => listener.close();
    return {
      send: (data) => socket.send(data),
      close() {
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
      },
    };
  };
}
