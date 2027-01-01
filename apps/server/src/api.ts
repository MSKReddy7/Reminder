import { protect, wake } from "./push";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { adapter, rules } from "../../../packages/platform-adapters";
import {
  clock,
  progress,
  stage,
  midnight,
} from "../../../packages/reminder-engine";
import type { Evidence, Schedule } from "../../../packages/shared-types";
import { githubCommits } from "../../../packages/platform-adapters/githubCommits";
export const db = new PrismaClient();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const config = z.object({
  zone: z
    .string()
    .max(64)
    .refine((v) => {
      try {
        clock(Date.now(), v);
        return !!v;
      } catch {
        return false;
      }
    }),
  minutes: z
    .array(z.int().min(0).max(1439))
    .length(3)
    .refine(([a, b, c]) => a < b && b < c),
});
const goal = z
  .object({
    platform: z.enum(["github", "codeforces", "codewars"]),
    handle: z.string().min(1).max(64),
    target: z.int().min(1).max(500),
    rule: z.string().max(32),
    enabled: z.boolean(),
  })
  .refine(
    (g) =>
      adapter(g.platform).validate(g.handle) &&
      rules(g.platform).includes(g.rule),
  );
export function api(invite: string) {
  if (!invite || invite.length < 32)
    throw Error("Set INVITE_SECRET with at least 32 random characters");
  const app = Fastify({ bodyLimit: 8192 });
  app.register(rateLimit, { max: 60, timeWindow: "1 minute" });
  app.setErrorHandler((err: any, req, res) => {
    const status = err instanceof z.ZodError ? 400 : (err.statusCode ?? 500);
    res.code(status).send({
      error:
        status === 400
          ? "Invalid input"
          : status === 429
            ? "Rate limited"
            : "Request failed",
    });
  });
  app.get("/health", async () => {
    await db.$queryRaw`SELECT 1`;
    return { ok: true };
  });
  app.post("/register", async (req, res) => {
    const input = config.extend({ invite: z.string() }).parse(req.body);
    if (
      !timingSafeEqual(
        Buffer.from(digest(invite)),
        Buffer.from(digest(input.invite)),
      )
    )
      return res.code(403).send();
    const secret = token();
    await db.user.create({
      data: {
        devices: { create: { digest: digest(secret) } },
        preferences: { create: { zone: input.zone } },
        schedule: { create: { minutes: input.minutes } },
      },
    });
    return { token: secret };
  });
  app.register(async (secure) => {
    const devices = new WeakMap<object, string>();
    const users = new WeakMap<object, string>();
    const user = (req: object) => users.get(req)!;
    secure.addHook("onRequest", async (req, res) => {
      const bearer = req.headers.authorization?.match(
        /^Bearer ([a-f0-9]{64})$/,
      )?.[1];
      const device =
        bearer &&
        (await db.device.findUnique({ where: { digest: digest(bearer) } }));
      if (!device) return res.code(401).send();
      users.set(req, device.userId);
      devices.set(req, device.id);
    });
    secure.put("/push", async (req) => {
      const { token } = z
        .object({
          token: z
            .string()
            .max(256)
            .regex(/^(Expo|Exponent)PushToken\[[a-zA-Z0-9_-]+\]$/)
            .nullable(),
        })
        .parse(req.body);
      const id = devices.get(req)!;
      await db.device.update({
        where: { id },
        data: { push: token ? protect(token, id) : null },
      });
      return { ok: true };
    });
    secure.post("/devices", async (req) => {
      const secret = token();
      await db.device.create({
        data: { userId: user(req), digest: digest(secret) },
      });
      return { token: secret };
    });
    secure.put("/settings", async (req) => {
      const { zone, minutes } = config.parse(req.body);
      await db.user.update({
        where: { id: user(req) },
        data: {
          preferences: { update: { zone } },
          schedule: { update: { minutes } },
        },
      });
      await db.syncJob.updateMany({
        where: { account: { userId: user(req) } },
        data: { due: new Date() },
      });
      return { ok: true };
    });
    secure.put("/accounts", async (req) => {
      const {
          handle,
          platform: platformId,
          enabled,
          ...g
        } = goal.parse(req.body),
        userId = user(req);
      const key = { userId, platformId, handle };
      const account = await db.$transaction(async (t) => {
        await t.platform.upsert({
          where: { id: platformId },
          create: { id: platformId },
          update: {},
        });
        return t.account.upsert({
          where: { userId_platformId_handle: key },
          create: {
            ...key,
            enabled,
            goal: { create: g },
            sync: { create: {} },
          },
          update: {
            enabled,
            goal: { update: g },
            sync: { update: { due: new Date() } },
          },
        });
      });
      return { id: account.id };
    });
    secure.get("/accounts", async (req) =>
      db.account.findMany({
        where: { userId: user(req) },
        include: {
          goal: true,
          sync: true,
          days: { orderBy: { day: "desc" }, take: 31 },
          submissions: { orderBy: { at: "desc" }, take: 500 },
        },
      }),
    );
    secure.delete("/accounts/:id", async (req) =>
      db.account.deleteMany({
        where: {
          userId: user(req),
          id: z.object({ id: z.uuid() }).parse(req.params).id,
        },
      }),
    );
    secure.delete("/me", async (req) => {
      await db.user.delete({ where: { id: user(req) } });
      return { ok: true };
    });
  });
  return app;
}
export async function check(
  id: string,
  read?: (h: string) => Promise<Evidence[]>,
) {
  const a = await db.account.findUnique({
    where: { id },
    include: {
      goal: true,
      user: { include: { preferences: true, schedule: true } },
    },
  });
  if (!a?.enabled || !a.goal) return;
  const zone = a.user.preferences!.zone;
  try {
    const events = read ? await read(a.handle)
      : a.platformId === "github" && a.goal.rule === "Commits"
        ? (await githubCommits({handle:a.handle, target:a.goal.target}, zone, undefined, fetch, Date.now())).events
        : await adapter(a.platformId).recent(a.handle);
    const now = Date.now(),
      { day, minute } = clock(now, zone);
    const end = midnight(now, zone);
    const changed = await db.$transaction(async (t) => {
      const inserted = await t.submission.createMany({
        data: events
          .filter((e) => e.at > now - 90 * 86400000 && e.at <= now)
          .map((e) => ({
            accountId: id,
            externalId: e.id,
            at: new Date(e.at),
            evidence: e,
          })),
        skipDuplicates: true,
      });
      const stored = await t.submission.findMany({
        where: { accountId: id, at: { gte: new Date(now - 36 * 3600000) } },
      });
      // An in-flight Codeforces submission can acquire its final verdict later.
      const latest = new Map(events.map((e) => [e.id, e]));
      let revised = false;
      for (const row of stored) {
        const current = latest.get(row.externalId);
        if (
          !current ||
          current.accepted === (row.evidence as Evidence).accepted
        )
          continue;
        await t.submission.update({
          where: {
            accountId_externalId: { accountId: id, externalId: row.externalId },
          },
          data: { evidence: current },
        });
        row.evidence = current;
        revised = true;
      }
      const { count, done } = progress(
        { ...a.goal!, platform: a.platformId, handle: a.handle },
        stored.map((s) => s.evidence as Evidence),
        now,
        zone,
      );
      const result = { count, status: done ? "completed" : "pending" };
      await t.completion.upsert({
        where: { accountId_day: { accountId: id, day } },
        create: { accountId: id, day, ...result },
        update: result,
      });
      const delay =
        (stage(minute, 1, a.user.schedule!.minutes as Schedule).poll || Math.max(1,(a.user.schedule!.minutes as Schedule)[0]-minute)) * 60000;
      await t.syncJob.update({
        where: { accountId: id },
        data: {
          due: new Date(done ? end : Math.min(end, now + delay)),
          checked: new Date(now),
          error: null,
        },
      });
      return revised || inserted.count > 0;
    });
    if (changed) await wake(db, a.userId).catch(() => {});
  } catch (err) {
    const message =
      err instanceof Error &&
      [
        "Rate limited",
        "Invalid username",
        "Offline or unreachable",
        "Authentication required",
      ].includes(err.message)
        ? err.message
        : "API unavailable";
    await db.syncJob.updateMany({
      where: { accountId: id },
      data: {
        error: message,
        due: new Date(
          Date.now() + (message === "Rate limited" ? 900000 : 300000),
        ),
      },
    });
    if (message !== "Rate limited" && message !== "Invalid username")
      throw Error(message);
  }
}
