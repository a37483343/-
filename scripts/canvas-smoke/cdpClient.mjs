export class CdpClient {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleMessages = [];
    this.exceptions = [];
    this.logEntries = [];
  }

  async open() {
    this.ws = new WebSocket(this.webSocketUrl);
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.consoleAPICalled') {
        this.consoleMessages.push(message.params);
      }
      if (message.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(message.params);
      }
      if (message.method === 'Log.entryAdded') {
        this.logEntries.push(message.params.entry);
      }
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(message.error.message));
          return;
        }
        pending.resolve(message.result ?? {});
      }
    };
    this.ws.onclose = () => {
      const error = new Error('DevTools websocket closed.');
      for (const pending of this.pending.values()) {
        pending.reject(error);
      }
      this.pending.clear();
    };

    await new Promise((resolveOpen, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out opening DevTools websocket.')), 5000);
      this.ws.onopen = () => {
        clearTimeout(timer);
        resolveOpen();
      };
      this.ws.onerror = (error) => {
        clearTimeout(timer);
        reject(error);
      };
    });
  }

  send(method, params = {}, timeout = 15000) {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolveSend, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`${method} timed out.`));
        }
      }, timeout);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolveSend(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  fire(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
  }

  close() {
    this.ws?.close();
  }
}
