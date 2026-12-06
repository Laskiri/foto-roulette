/** The parts of a `ws` socket the heartbeat uses. */
export interface PingableSocket {
  ping(): void;
  terminate(): void;
  on(event: 'pong' | 'close', listener: () => void): unknown;
}

/**
 * Pings the socket every `intervalMs` and terminates it when the previous ping went unanswered. A
 * phone that loses its network never closes the socket, so without this it would stay "connected".
 */
export function startHeartbeat(socket: PingableSocket, intervalMs: number): void {
  let answered = true;
  const timer = setInterval(() => {
    if (!answered) {
      socket.terminate();
      return;
    }
    answered = false;
    socket.ping();
  }, intervalMs);
  socket.on('pong', () => {
    answered = true;
  });
  socket.on('close', () => clearInterval(timer));
}
