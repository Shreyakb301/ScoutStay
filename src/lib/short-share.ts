// A tilde distinguishes short references from existing gzip and raw tokens.
export async function shortenShare(token: string): Promise<string> {
  if (typeof window === "undefined" || token.length > 64000) return token;
  try {
    const response = await fetch("/api/share", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(token), signal: AbortSignal.timeout(6000),
    });
    if (response.ok) {
      const { id } = await response.json();
      if (/^[\w-]{16}$/.test(id)) return "~" + id;
    }
  } catch { /* Keep the full link usable if storage is offline. */ }
  return token;
}

export async function resolveShare(token: string): Promise<string> {
  if (!token.startsWith("~")) return token;
  if (!/^~[\w-]{16}$/.test(token)) return "";
  try {
    const response = await fetch("/api/share?id=" + token.slice(1), { cache: "no-store" });
    if (response.ok) return (await response.json()).token;
  } catch { /* The receiving page handles unavailable comparisons. */ }
  return "";
}
