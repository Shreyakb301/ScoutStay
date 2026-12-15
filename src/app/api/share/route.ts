import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { decodePayload } from "@/lib/share-payload";

const directory = join(process.cwd(), ".next-dev", "shares");
const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const local = process.env.NODE_ENV === "development" && !redisUrl && !redisToken;
const headers = { "Cache-Control": "private, no-store" };

async function redis(command: string[]) {
  if (!redisUrl || !redisToken) throw new Error("No share store");
  const response = await fetch(redisUrl, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(3500),
    headers: { Authorization: `Bearer ${redisToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error("Share store unavailable");
  const data = await response.json();
  if (data.error) throw new Error("Share store error");
  return data.result;
}

export async function POST(request: Request) {
  const limit = checkRateLimit(request, "create-share", { limit: 20, windowMs: 60000 });
  if (!limit.allowed) return rateLimitResponse(limit);
  if (request.headers.get("content-type") !== "application/json" ||
      Number(request.headers.get("content-length") ?? Infinity) > 65000) {
    return new Response(null, { status: 400 });
  }
  const token = await request.json().catch(() => null);
  if (typeof token !== "string" || !/^[gr][\w-]{1,63999}$/.test(token)) return new Response(null, { status: 400 });
  const data = await decodePayload(token);
  if (!data || typeof data !== "object" ||
      !(("listings" in data && Array.isArray(data.listings)) || ("s" in data && Array.isArray(data.s)))) {
    return new Response(null, { status: 400 });
  }
  const id = randomBytes(12).toString("base64url");
  try {
    if (local) {
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, id), token, { flag: "wx", mode: 0o600 });
    } else if (await redis(["SET", "scoutstay:" + id, token, "NX"]) !== "OK") {
      throw new Error("Could not save share");
    }
    return Response.json({ id }, { headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[\w-]{16}$/.test(id)) return new Response(null, { status: 400, headers });
  try {
    const token = local ? await readFile(join(directory, id), "utf8") : await redis(["GET", "scoutstay:" + id]);
    if (typeof token === "string") return Response.json({ token }, { headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return new Response(null, { status: 503, headers });
  }
  return new Response(null, { status: 404, headers });
}
