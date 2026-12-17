export async function readImportResponse<T>(
  response: Response,
  options: { engineeringUpload?: boolean; fallback?: string } = {},
): Promise<T> {
  const decoded: unknown = await response.json().catch(() => null);
  const data = decoded && typeof decoded === "object" ? decoded : null;
  if (response.ok && data && "ok" in data && data.ok === true) return data as T;
  if (data && "error" in data && typeof data.error === "string" && data.error)
    throw new Error(data.error);
  if (response.status === 413)
    throw new Error(options.engineeringUpload ? "engineering.importProxyTooLarge" : "import.proxyTooLarge");
  if ([408, 502, 503, 504].includes(response.status))
    throw new Error("import.gatewayError");
  throw new Error(options.fallback ?? "import.requestError");
}
