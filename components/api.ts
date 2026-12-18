export async function api<T>(
  url: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(url, {
    method,
    signal,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const result = await res.json();
  if (!res.ok)
    throw Error(
      result.error?.fields
        ?.map(
          (f: { field: string; message: string }) =>
            f.field + " — " + f.message,
        )
        .join("; ") ||
        result.error?.message ||
        "Request failed.",
    );
  return result.data;
}
