import * as net from "net";
import { EventEmitter } from "events";

export interface FiasGuestData {
  roomNumber: string;
  guestLastName: string;
  guestFirstName: string;
  reservationId: string;
}

export class FiasClient extends EventEmitter {
  private socket: net.Socket | null = null;
  private host: string;
  private port: number;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private maxReconnectDelay = 30000;
  private baseReconnectDelay = 1000;
  private intentionalClose = false;
  private buffer = "";
  private _connected = false;

  constructor(host: string, port: number) {
    super();
    this.host = host;
    this.port = port;
  }

  get connected(): boolean {
    return this._connected;
  }

  connect(): void {
    this.intentionalClose = false;
    this.doConnect();
  }

  private doConnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.destroy();
      this.socket = null;
    }

    this.socket = new net.Socket();
    this.buffer = "";

    this.socket.on("connect", () => {
      this._connected = true;
      this.reconnectAttempts = 0;
      this.emit("connected");
      console.log(`[FIAS] Connected to ${this.host}:${this.port}`);
    });

    this.socket.on("data", (data: Buffer) => {
      this.buffer += data.toString("utf8");
      this.processBuffer();
    });

    this.socket.on("close", () => {
      this._connected = false;
      this.emit("disconnected");
      if (!this.intentionalClose) {
        this.scheduleReconnect();
      }
    });

    this.socket.on("error", (err: Error) => {
      console.error(`[FIAS] Connection error (${this.host}:${this.port}):`, err.message);
      this.emit("error", err);
    });

    this.socket.connect(this.port, this.host);
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.destroy();
      this.socket = null;
    }
    this._connected = false;
    this.emit("disconnected");
  }

  private scheduleReconnect(): void {
    if (this.intentionalClose) return;
    this.reconnectAttempts++;
    const delay = Math.min(
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      this.maxReconnectDelay
    );
    console.log(`[FIAS] Reconnecting to ${this.host}:${this.port} in ${delay}ms (attempt ${this.reconnectAttempts})`);
    this.reconnectTimer = setTimeout(() => {
      this.doConnect();
    }, delay);
  }

  private processBuffer(): void {
    const lines = this.buffer.split(/\r\n|\r|\n/);
    this.buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      this.parseMessage(trimmed);
    }
  }

  private parseMessage(message: string): void {
    const fields = this.extractFields(message);
    const recordType = message.substring(0, 2).toUpperCase();

    switch (recordType) {
      case "GI": {
        const guest = this.buildGuestData(fields);
        if (guest.roomNumber) {
          this.emit("guestIn", guest);
        }
        break;
      }
      case "GO": {
        const guest = this.buildGuestData(fields);
        if (guest.roomNumber) {
          this.emit("guestOut", guest);
        }
        break;
      }
      case "GC": {
        const guest = this.buildGuestData(fields);
        if (guest.roomNumber) {
          this.emit("guestChange", guest);
        }
        break;
      }
      case "LA": {
        this.sendLinkAlive();
        break;
      }
      case "LD": {
        console.log(`[FIAS] Link dead received from ${this.host}:${this.port}`);
        break;
      }
      default: {
        break;
      }
    }
  }

  private extractFields(message: string): Map<string, string> {
    const fields = new Map<string, string>();
    const parts = message.split("|");
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.length < 2) continue;
      const key = trimmed.substring(0, 2).toUpperCase();
      const value = trimmed.substring(2).trim();
      fields.set(key, value);
    }
    return fields;
  }

  private buildGuestData(fields: Map<string, string>): FiasGuestData {
    const guestName = fields.get("GN") || "";
    let lastName = "";
    let firstName = "";
    if (guestName.includes("/")) {
      const parts = guestName.split("/");
      lastName = parts[0].trim();
      firstName = parts.slice(1).join("/").trim();
    } else if (guestName.includes(",")) {
      const parts = guestName.split(",");
      lastName = parts[0].trim();
      firstName = parts.slice(1).join(",").trim();
    } else {
      lastName = guestName.trim();
    }

    return {
      roomNumber: fields.get("RN") || "",
      guestLastName: lastName,
      guestFirstName: firstName,
      reservationId: fields.get("G#") || fields.get("RI") || "",
    };
  }

  private sendLinkAlive(): void {
    if (this.socket && this._connected) {
      try {
        this.socket.write("LA\r\n");
      } catch {
      }
    }
  }

  onGuestIn(callback: (data: FiasGuestData) => void): void {
    this.on("guestIn", callback);
  }

  onGuestOut(callback: (data: FiasGuestData) => void): void {
    this.on("guestOut", callback);
  }

  onGuestChange(callback: (data: FiasGuestData) => void): void {
    this.on("guestChange", callback);
  }
}
