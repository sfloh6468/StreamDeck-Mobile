import { FiasClient, type FiasGuestData } from "./fias";
import { fetchInHouseGuests, type OperaCloudConfig, type OperaWebhookEvent } from "./opera-cloud";
import { storage } from "../storage";

interface FiasConnectionInfo {
  type: "fias";
  client: FiasClient;
  userId: number;
  status: "connecting" | "connected" | "disconnected" | "error";
  lastError?: string;
}

interface OperaCloudConnectionInfo {
  type: "opera_cloud";
  userId: number;
  config: OperaCloudConfig;
  pollInterval: ReturnType<typeof setInterval> | null;
  lastPollTime: Date | null;
  lastPollError?: string;
  lastWebhookTime: Date | null;
  nextPollTime: Date | null;
  status: "polling" | "error" | "idle";
}

type ConnectionInfo = FiasConnectionInfo | OperaCloudConnectionInfo;

class PmsConnectionManager {
  private connections = new Map<number, ConnectionInfo>();

  async initialize(): Promise<void> {
    try {
      const pmsUsers = await storage.getPmsEnabledUsers();
      let fiasCount = 0;
      let operaCount = 0;
      for (const user of pmsUsers) {
        const pmsType = user.pmsType || (user.pmsHost && user.pmsPort ? "fias" : null);
        if (pmsType === "fias" && user.pmsHost && user.pmsPort) {
          this.startFiasConnection(user.id, user.pmsHost, user.pmsPort);
          fiasCount++;
        } else if (pmsType === "opera_cloud" && user.operaGatewayUrl && user.operaClientId && user.operaClientSecret && user.operaHotelId && user.operaAppKey) {
          this.startOperaCloudPolling(user.id, {
            gatewayUrl: user.operaGatewayUrl,
            clientId: user.operaClientId,
            clientSecret: user.operaClientSecret,
            enterpriseId: user.operaEnterpriseId || "",
            hotelId: user.operaHotelId,
            appKey: user.operaAppKey,
          });
          operaCount++;
        }
      }
      console.log(`[PMS] Initialized ${fiasCount} FIAS + ${operaCount} Opera Cloud connection(s)`);
    } catch (err) {
      console.error("[PMS] Failed to initialize:", err);
    }
  }

  startFiasConnection(userId: number, host: string, port: number): void {
    this.stopConnection(userId);

    const client = new FiasClient(host, port);
    const info: FiasConnectionInfo = {
      type: "fias",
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

  startOperaCloudPolling(userId: number, config: OperaCloudConfig): void {
    this.stopConnection(userId);

    const POLL_INTERVAL_MS = 5 * 60 * 1000;
    const info: OperaCloudConnectionInfo = {
      type: "opera_cloud",
      userId,
      config,
      pollInterval: null,
      lastPollTime: null,
      lastWebhookTime: null,
      nextPollTime: null,
      status: "idle",
    };

    const doPoll = async () => {
      try {
        const guests = await fetchInHouseGuests(config);
        const existingGuests = await storage.getPmsGuestsByUserId(userId);
        const existingRooms = new Set(existingGuests.map(g => g.roomNumber));
        const polledRooms = new Set(guests.map(g => g.roomNumber));

        for (const guest of guests) {
          const existing = await storage.getPmsGuestByRoom(userId, guest.roomNumber);
          if (existing) {
            if (existing.guestLastName.toLowerCase() !== guest.lastName.toLowerCase() ||
                (existing.guestFirstName || "").toLowerCase() !== (guest.firstName || "").toLowerCase() ||
                existing.reservationId !== (guest.reservationId || null) ||
                existing.checkOutDate?.getTime() !== guest.checkOutDate?.getTime()) {
              await storage.updatePmsGuestByRoom(userId, guest.roomNumber, {
                guestLastName: guest.lastName,
                guestFirstName: guest.firstName || null,
                reservationId: guest.reservationId || null,
                checkOutDate: guest.checkOutDate ?? null,
              });
            }
          } else {
            await storage.deactivatePmsGuestByRoom(userId, guest.roomNumber);
            await storage.createPmsGuest({
              userId,
              roomNumber: guest.roomNumber,
              guestLastName: guest.lastName,
              guestFirstName: guest.firstName || null,
              reservationId: guest.reservationId || null,
              checkOutDate: guest.checkOutDate ?? null,
              checkInDate: new Date(),
              isActive: true,
            });
          }
        }

        const roomsToDeactivate = Array.from(existingRooms).filter(room => !polledRooms.has(room));
        for (let i = 0; i < roomsToDeactivate.length; i++) {
          await storage.deactivatePmsGuestByRoom(userId, roomsToDeactivate[i]);
        }

        info.lastPollTime = new Date();
        info.nextPollTime = new Date(Date.now() + POLL_INTERVAL_MS);
        info.status = "polling";
        info.lastPollError = undefined;
        console.log(`[PMS] Hotel ${userId}: Opera Cloud poll complete - ${guests.length} in-house guest(s)`);
      } catch (err: any) {
        info.status = "error";
        info.lastPollError = err.message;
        info.nextPollTime = new Date(Date.now() + POLL_INTERVAL_MS);
        console.error(`[PMS] Hotel ${userId}: Opera Cloud poll failed:`, err.message);
      }
    };

    info.pollInterval = setInterval(doPoll, POLL_INTERVAL_MS);
    info.nextPollTime = new Date(Date.now() + 1000);
    this.connections.set(userId, info);

    doPoll();
  }

  async handleWebhookEvent(userId: number, event: OperaWebhookEvent): Promise<void> {
    const info = this.connections.get(userId);
    if (info && info.type === "opera_cloud") {
      info.lastWebhookTime = new Date();
    }

    const { eventType, guest } = event;

    switch (eventType) {
      case "checkedIn":
        await storage.deactivatePmsGuestByRoom(userId, guest.roomNumber);
        await storage.createPmsGuest({
          userId,
          roomNumber: guest.roomNumber,
          guestLastName: guest.lastName,
          guestFirstName: guest.firstName || null,
          reservationId: guest.reservationId || null,
          checkOutDate: guest.checkOutDate ?? null,
          checkInDate: new Date(),
          isActive: true,
        });
        console.log(`[PMS] Hotel ${userId}: Opera webhook CHECK-IN - Room ${guest.roomNumber}, ${guest.lastName}`);
        break;

      case "checkedOut":
        await storage.deactivatePmsGuestByRoom(userId, guest.roomNumber);
        console.log(`[PMS] Hotel ${userId}: Opera webhook CHECK-OUT - Room ${guest.roomNumber}`);
        break;

      case "changed": {
        const existing = await storage.getPmsGuestByRoom(userId, guest.roomNumber);
        if (existing) {
          await storage.updatePmsGuestByRoom(userId, guest.roomNumber, {
            guestLastName: guest.lastName,
            guestFirstName: guest.firstName || null,
            reservationId: guest.reservationId || null,
            ...(guest.checkOutDate ? { checkOutDate: guest.checkOutDate } : {}),
          });
        } else {
          await storage.createPmsGuest({
            userId,
            roomNumber: guest.roomNumber,
            guestLastName: guest.lastName,
            guestFirstName: guest.firstName || null,
            reservationId: guest.reservationId || null,
            checkOutDate: guest.checkOutDate ?? null,
            checkInDate: new Date(),
            isActive: true,
          });
        }
        console.log(`[PMS] Hotel ${userId}: Opera webhook CHANGE - Room ${guest.roomNumber}, ${guest.lastName}`);
        break;
      }
    }
  }

  stopConnection(userId: number): void {
    const info = this.connections.get(userId);
    if (info) {
      if (info.type === "fias") {
        info.client.disconnect();
      } else if (info.type === "opera_cloud" && info.pollInterval) {
        clearInterval(info.pollInterval);
      }
      this.connections.delete(userId);
    }
  }

  reconnect(userId: number): void {
    const info = this.connections.get(userId);
    if (!info) return;
    if (info.type === "fias") {
      info.client.disconnect();
      info.client.connect();
      info.status = "connecting";
    } else if (info.type === "opera_cloud") {
      this.startOperaCloudPolling(userId, info.config);
    }
  }

  getStatus(userId: number): {
    status: string;
    pmsType?: string;
    lastError?: string;
    lastPollTime?: string | null;
    lastWebhookTime?: string | null;
    nextPollTime?: string | null;
  } {
    const info = this.connections.get(userId);
    if (!info) {
      return { status: "not_configured" };
    }
    if (info.type === "fias") {
      return {
        status: info.status,
        pmsType: "fias",
        lastError: info.lastError,
      };
    } else {
      return {
        status: info.status,
        pmsType: "opera_cloud",
        lastError: info.lastPollError,
        lastPollTime: info.lastPollTime?.toISOString() || null,
        lastWebhookTime: info.lastWebhookTime?.toISOString() || null,
        nextPollTime: info.nextPollTime?.toISOString() || null,
      };
    }
  }

  async handlePmsSettingsChange(
    userId: number,
    pmsEnabled: boolean,
    pmsType: string | null,
    pmsHost: string | null,
    pmsPort: number | null,
    operaConfig?: OperaCloudConfig | null
  ): Promise<void> {
    if (!pmsEnabled) {
      this.stopConnection(userId);
      return;
    }

    if (pmsType === "fias" && pmsHost && pmsPort) {
      this.startFiasConnection(userId, pmsHost, pmsPort);
    } else if (pmsType === "opera_cloud" && operaConfig && operaConfig.gatewayUrl && operaConfig.clientId && operaConfig.clientSecret && operaConfig.hotelId && operaConfig.appKey) {
      this.startOperaCloudPolling(userId, operaConfig);
    } else {
      this.stopConnection(userId);
    }
  }
}

export const pmsManager = new PmsConnectionManager();
