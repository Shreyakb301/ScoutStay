// --- base64url helpers -----------------------------------------------------

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// --- gzip helpers (graceful fallback when unavailable) ---------------------

function supportsCompression(): boolean {
  return (
    typeof CompressionStream !== "undefined" &&
    typeof DecompressionStream !== "undefined"
  );
}

async function gzip(
  bytes: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new CompressionStream("gzip");
  const readable = new Blob([bytes]).stream().pipeThrough(stream);
  const buffer = await new Response(readable).arrayBuffer();
  return new Uint8Array(buffer);
}

async function gunzip(
  bytes: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new DecompressionStream("gzip");
  const readable = new Blob([bytes]).stream().pipeThrough(stream);
  const reader = readable.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 512_000) {
      await reader.cancel();
      throw new Error("Comparison too large");
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export async function encodePayload(value: unknown): Promise<string> {
  const json = JSON.stringify(value);
  const raw = new Uint8Array(new TextEncoder().encode(json));
  if (raw.length > 512_000) throw new Error("Comparison too large");
  if (supportsCompression()) {
    try {
      return `g${bytesToBase64Url(await gzip(raw))}`;
    } catch {
      // fall through to raw on any stream failure
    }
  }
  return `r${bytesToBase64Url(raw)}`;
}

export async function decodePayload(
  token: string
): Promise<unknown> {
  try {
    const mode = token[0];
    const body = token.slice(1);
    if (!body) return null;
    let bytes = base64UrlToBytes(body);
    if (mode === "g") {
      if (!supportsCompression()) return null;
      bytes = await gunzip(bytes);
    } else if (mode !== "r") {
      return null;
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parsed;
  } catch {
    return null;
  }
}
