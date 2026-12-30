import { Queue, Worker } from "bullmq";
import { api, db, check } from "./api";
const app = api(process.env.INVITE_SECRET!);
const connection = { url: process.env.REDIS_URL! };
const queue = new Queue("verification", { connection });
async function start() {
  const worker = new Worker(
    "verification",
    async (job) => {
      if (job.name === "scan") {
        const due = await db.syncJob.findMany({
          where: { due: { lte: new Date() }, account: { enabled: true } },
          orderBy: { due: "asc" },
          take: 200,
        });
        for (const row of due)
          await queue.add(
            "check",
            { id: row.accountId },
            {
              jobId: row.accountId,
              attempts: 3,
              backoff: { type: "exponential", delay: 30000 },
              removeOnComplete: true,
              removeOnFail: true,
            },
          );
      } else if (job.name === "cleanup") {
        await db.submission.deleteMany({
          where: { at: { lt: new Date(Date.now() - 90 * 86400000) } },
        });
      } else await check(job.data.id);
    },
    { connection, limiter: { max: 1, duration: 3100 } },
  );
  worker.on("error", () => console.error("Verification worker unavailable"));
  await queue.upsertJobScheduler(
    "scan",
    { every: 60000 },
    { name: "scan", opts: { removeOnComplete: true, removeOnFail: 20 } },
  );
  await queue.upsertJobScheduler(
    "cleanup",
    { every: 86400000 },
    { name: "cleanup", opts: { removeOnComplete: true, removeOnFail: 20 } },
  );
  await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
  const stop = async () => {
    await app.close();
    await worker.close();
    await queue.close();
    await db.$disconnect();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
start().catch(() => {
  console.error("Startup failed. Check database, Redis and port.");
  process.exit(1);
});
