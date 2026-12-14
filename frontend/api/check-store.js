import { setTimeout as delay } from "node:timers/promises";

export default async function checkStore(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).end();
  }

  const url = new URL("/health/ready", process.env.VITE_API_BASE);
  // Allow time for Render to start after idle periods, then retry once.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await fetch(url, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(100_000)
      });
      if (result.ok && (await result.json()).status === "ready") {
        return res.status(200).json({ status: "ready" });
      }
      console.warn("Store readiness check failed", attempt, result.status);
    } catch (error) {
      console.warn("Store readiness check failed", attempt, error.name);
    }
    if (attempt === 1) await delay(5000);
  }
  console.error("Store unavailable after two attempts");
  return res.status(503).json({ status: "unavailable" });
}
