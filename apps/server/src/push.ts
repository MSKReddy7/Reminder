import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
function key() {
  const k = process.env.PUSH_KEY;
  if (!k || !/^[a-f0-9]{64}$/.test(k)) throw Error("Push disabled");
  return Buffer.from(k, "hex");
}
export function protect(token: string, deviceId: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(deviceId));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function open(value: string, id: string) {
  const data = Buffer.from(value, "base64"),
    cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString();
}
export async function wake(db: PrismaClient, userId: string) {
  if (!process.env.PUSH_KEY) return;
  const devices = await db.device.findMany({
    where: { userId, push: { not: null } },
  });
  for (const d of devices) {
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN
            ? { Authorization: "Bearer " + process.env.EXPO_ACCESS_TOKEN }
            : {}),
        },
        body: JSON.stringify({
          to: open(d.push!, d.id),
          _contentAvailable: true,
          data: { kind: "refresh" },
          ttl: 300,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const ticket = await res.json();
      if (!res.ok || ticket.data?.status !== "ok") throw Error("Push rejected");
      await db.notification.create({
        data: { kind: "refresh-ticket", userId },
      });
    } catch {
      console.warn("Background refresh ticket unavailable");
    }
  }
}
