export class LedgerRoom implements DurableObject {
  constructor(private ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/broadcast' && request.method === 'POST') {
      const message = await request.text();
      const sockets = this.ctx.getWebSockets();
      for (const socket of sockets) {
        try {
          socket.send(message);
        } catch {
          try {
            socket.close(1011, 'send failed');
          } catch {
            // already closed
          }
        }
      }
      return Response.json({ delivered: sockets.length });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: 'connected' }));

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    if (message === 'ping') {
      try {
        socket.send('pong');
      } catch {
        // socket closed
      }
    }
  }

  webSocketClose(socket: WebSocket): void {
    try {
      socket.close();
    } catch {
      // already closed
    }
  }

  webSocketError(socket: WebSocket): void {
    try {
      socket.close(1011, 'socket error');
    } catch {
      // already closed
    }
  }
}
