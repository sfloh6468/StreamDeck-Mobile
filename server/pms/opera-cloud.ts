export interface OperaCloudConfig {
  gatewayUrl: string;
  clientId: string;
  clientSecret: string;
  enterpriseId: string;
  hotelId: string;
  appKey: string;
}

export interface OperaGuestData {
  roomNumber: string;
  lastName: string;
  firstName: string;
  reservationId: string;
  checkOutDate?: Date | null;
}

// Date-only hotel-local departures are not UTC instants. Do not invent a
// checkout hour/timezone; the front desk supplies an expiry for these stays.
export function parseDeparture(value: unknown): Date | null {
  if (typeof value !== "string" || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export type OperaEventType = "checkedIn" | "checkedOut" | "changed";

export interface OperaWebhookEvent {
  eventType: OperaEventType;
  guest: OperaGuestData;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

const tokenCache = new Map<string, TokenCache>();

function getCacheKey(config: OperaCloudConfig): string {
  return `${config.gatewayUrl}|${config.clientId}`;
}

export async function getAccessToken(config: OperaCloudConfig): Promise<string> {
  const key = getCacheKey(config);
  const cached = tokenCache.get(key);
  if (cached && Date.now() < cached.expiresAt - 60000) {
    return cached.accessToken;
  }

  const tokenUrl = `${config.gatewayUrl}/oauth/v1/tokens`;
  const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "x-app-key": config.appKey,
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OAuth token request failed (${response.status}): ${text}`);
  }

  const data = await response.json();
  const accessToken = data.access_token;
  const expiresIn = data.expires_in || 3600;

  tokenCache.set(key, {
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
  });

  return accessToken;
}

export function clearTokenCache(config: OperaCloudConfig): void {
  tokenCache.delete(getCacheKey(config));
}

export async function fetchInHouseGuests(config: OperaCloudConfig): Promise<OperaGuestData[]> {
  const token = await getAccessToken(config);
  const url = `${config.gatewayUrl}/reservation/v1/inHouseGuests?hotelId=${config.hotelId}&limit=1000`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      "x-app-key": config.appKey,
      "x-hotelid": config.hotelId,
      "Accept": "application/json",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to fetch in-house guests (${response.status}): ${text}`);
  }

  const data = await response.json();
  const guests: OperaGuestData[] = [];

  const reservations = data?.reservations?.reservation || data?.reservations || [];
  const reservationList = Array.isArray(reservations) ? reservations : [];

  for (const res of reservationList) {
    try {
      const roomId = res?.roomStay?.currentRoomInfo?.roomId
        || res?.roomStay?.roomRates?.[0]?.roomId
        || res?.roomId
        || "";
      const guestProfiles = res?.reservationGuests || res?.guestProfiles || [];
      const profileList = Array.isArray(guestProfiles) ? guestProfiles : [guestProfiles];
      let lastName = "";
      let firstName = "";
      for (const gp of profileList) {
        const profile = gp?.profileInfo?.profile || gp?.profile || gp;
        const name = profile?.customer?.personName?.[0] || profile?.customer?.personName || profile?.personName || {};
        lastName = name?.surname || name?.lastName || name?.name?.surname || "";
        firstName = name?.givenName || name?.firstName || name?.name?.givenName || "";
        if (lastName) break;
      }

      const resId = res?.reservationIdList?.[0]?.id
        || res?.reservationId?.id
        || res?.confirmationId
        || "";

      if (roomId && lastName) {
        guests.push({
          roomNumber: String(roomId),
          lastName,
          firstName: firstName || "",
          reservationId: String(resId),
          checkOutDate: parseDeparture(res?.roomStay?.departureDateTime || res?.roomStay?.departureDate),
        });
      }
    } catch {
      continue;
    }
  }

  return guests;
}

export function parseWebhookEvent(body: any): OperaWebhookEvent | null {
  try {
    const eventType = body?.type || body?.eventType || "";

    let mappedType: OperaEventType | null = null;
    if (eventType.includes("checkedIn") || eventType.includes("check_in") || eventType === "checkedIn") {
      mappedType = "checkedIn";
    } else if (eventType.includes("checkedOut") || eventType.includes("check_out") || eventType === "checkedOut") {
      mappedType = "checkedOut";
    } else if (eventType.includes("changed") || eventType.includes("modified") || eventType === "changed") {
      mappedType = "changed";
    }

    if (!mappedType) return null;

    const detail = body?.data || body?.detail || body?.payload || body;

    const roomNumber = detail?.roomId
      || detail?.roomNumber
      || detail?.room
      || detail?.roomStay?.currentRoomInfo?.roomId
      || "";

    const personName = detail?.guestName || detail?.guest || detail?.customer?.personName || {};
    const lastName = personName?.surname || personName?.lastName || detail?.lastName || detail?.guestLastName || "";
    const firstName = personName?.givenName || personName?.firstName || detail?.firstName || detail?.guestFirstName || "";

    const reservationId = detail?.reservationId?.id
      || detail?.reservationId
      || detail?.confirmationId
      || detail?.resId
      || "";

    if (!roomNumber) return null;
    if (mappedType !== "checkedOut" && !lastName) return null;

    return {
      eventType: mappedType,
      guest: {
        roomNumber: String(roomNumber),
        lastName: String(lastName || ""),
        firstName: String(firstName || ""),
        reservationId: String(reservationId || ""),
        checkOutDate: parseDeparture(detail?.roomStay?.departureDateTime || detail?.departureDateTime || detail?.roomStay?.departureDate || detail?.departureDate),
      },
    };
  } catch {
    return null;
  }
}
