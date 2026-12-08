/** The parts of a `ws` socket the heartbeat uses. */
export interface PingableSocket {
  readonly readyState: number;
  readonly OPEN: number;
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
      clearInterval(timer);
      socket.terminate();
      return;
    }
    // While closing, nothing can be pinged. A close that never finishes is terminated next tick.
    answered = false;
    if (socket.readyState !== socket.OPEN) return;
    socket.ping();
  }, intervalMs);
  socket.on('pong', () => {
    answered = true;
  });
  socket.on('close', () => clearInterval(timer));
}
