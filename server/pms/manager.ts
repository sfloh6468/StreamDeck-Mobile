import { FiasClient, type FiasGuestData } from "./fias";
import { storage } from "../storage";

interface ConnectionInfo {
  client: FiasClient;
  userId: number;
  status: "connecting" | "connected" | "disconnected" | "error";
  lastError?: string;
}

class PmsConnectionManager {
  private connections = new Map<number, ConnectionInfo>();

  async initialize(): Promise<void> {
    try {
      const pmsUsers = await storage.getPmsEnabledUsers();
      for (const user of pmsUsers) {
        if (user.pmsHost && user.pmsPort) {
          this.startConnection(user.id, user.pmsHost, user.pmsPort);
        }
      }
      console.log(`[PMS] Initialized ${pmsUsers.length} FIAS connection(s)`);
    } catch (err) {
      console.error("[PMS] Failed to initialize:", err);
    }
  }

  startConnection(userId: number, host: string, port: number): void {
    this.stopConnection(userId);

    const client = new FiasClient(host, port);
    const info: ConnectionInfo = {
      client,
      userId,
      status: "connecting",
    };

    client.on("connected", () => {
      info.status = "connected";
      info.lastError = undefined;
      console.log(`[PMS] Hotel ${userId}: Connected to FIAS at ${host}:${port}`);
    });

    client.on("disconnected", () => {
      info.status = "disconnected";
      console.log(`[PMS] Hotel ${userId}: Disconnected from FIAS`);
    });

    client.on("error", (err: Error) => {
      info.status = "error";
      info.lastError = err.message;
    });

    client.onGuestIn(async (data: FiasGuestData) => {
      try {
        await storage.deactivatePmsGuestByRoom(userId, data.roomNumber);
        await storage.createPmsGuest({
          userId,
          roomNumber: data.roomNumber,
          guestLastName: data.guestLastName,
          guestFirstName: data.guestFirstName || null,
          reservationId: data.reservationId || null,
          checkInDate: new Date(),
          isActive: true,
        });
        console.log(`[PMS] Hotel ${userId}: Guest IN - Room ${data.roomNumber}, ${data.guestLastName}`);
      } catch (err) {
        console.error(`[PMS] Hotel ${userId}: Failed to process GI:`, err);
      }
    });

    client.onGuestOut(async (data: FiasGuestData) => {
      try {
        await storage.deactivatePmsGuestByRoom(userId, data.roomNumber);
        console.log(`[PMS] Hotel ${userId}: Guest OUT - Room ${data.roomNumber}`);
      } catch (err) {
        console.error(`[PMS] Hotel ${userId}: Failed to process GO:`, err);
      }
    });

    client.onGuestChange(async (data: FiasGuestData) => {
      try {
        const existing = await storage.getPmsGuestByRoom(userId, data.roomNumber);
        if (existing) {
          await storage.updatePmsGuestByRoom(userId, data.roomNumber, {
            guestLastName: data.guestLastName,
            guestFirstName: data.guestFirstName || null,
            reservationId: data.reservationId || null,
          });
          console.log(`[PMS] Hotel ${userId}: Guest CHANGE - Room ${data.roomNumber}, ${data.guestLastName}`);
        } else {
          await storage.createPmsGuest({
            userId,
            roomNumber: data.roomNumber,
            guestLastName: data.guestLastName,
            guestFirstName: data.guestFirstName || null,
            reservationId: data.reservationId || null,
            checkInDate: new Date(),
            isActive: true,
          });
          console.log(`[PMS] Hotel ${userId}: Guest CHANGE (new) - Room ${data.roomNumber}, ${data.guestLastName}`);
        }
      } catch (err) {
        console.error(`[PMS] Hotel ${userId}: Failed to process GC:`, err);
      }
    });

    this.connections.set(userId, info);
    client.connect();
  }

  stopConnection(userId: number): void {
    const info = this.connections.get(userId);
    if (info) {
      info.client.disconnect();
      this.connections.delete(userId);
    }
  }

  reconnect(userId: number): void {
    const info = this.connections.get(userId);
    if (info) {
      info.client.disconnect();
      info.client.connect();
      info.status = "connecting";
    }
  }

  getStatus(userId: number): { status: string; lastError?: string } {
    const info = this.connections.get(userId);
    if (!info) {
      return { status: "not_configured" };
    }
    return {
      status: info.status,
      lastError: info.lastError,
    };
  }

  async handlePmsSettingsChange(userId: number, pmsEnabled: boolean, pmsHost: string | null, pmsPort: number | null): Promise<void> {
    if (pmsEnabled && pmsHost && pmsPort) {
      this.startConnection(userId, pmsHost, pmsPort);
    } else {
      this.stopConnection(userId);
    }
  }
}

export const pmsManager = new PmsConnectionManager();
