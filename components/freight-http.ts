export async function freightRequest<T>(
  url: string,
  input?: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(
    url,
    input
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal,
        }
      : { cache: "no-store", signal },
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "freight.requestFailed");
  return result as T;
}

export function freightError(error: unknown) {
  return error instanceof Error ? error.message : "freight.requestFailed";
}
