const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5005";
const REQUEST_TIMEOUT_MS = 180_000;

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function filenameFromDisposition(
  disposition: string | null,
  fallback: string,
): string {
  if (!disposition) return fallback;
  const star = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* Use the plain filename if extended metadata is malformed. */
    }
  }
  const quoted = disposition.match(/filename\s*=\s*"((?:\\.|[^"\\])*)"/i);
  if (quoted) return quoted[1].replace(/\\(.)/g, "$1");
  return disposition.match(/filename\s*=\s*([^;]+)/i)?.[1].trim() || fallback;
}

async function callCryptoEndpoint(
  endpoint: "encrypt" | "decrypt",
  file: File,
  password: string,
  signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) abort.abort();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    abort.abort();
  }, REQUEST_TIMEOUT_MS);
  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("password", password);
    const response = await fetch(`${API_BASE}/api/${endpoint}`, {
      method: "POST",
      body: formData,
      signal: abort.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      // Proxy error pages are often HTML. Never show their body or parser errors.
      let message = "Could not process this request. Please try again.";
      if (response.status === 401)
        message = "Wrong password or corrupted file.";
      else if (response.status === 413)
        message = "This file exceeds the upload limit.";
      else if (response.status === 429)
        message = "Too many requests. Please try again later.";
      else if (response.status >= 500)
        message =
          "The server is unavailable or busy. Please try again shortly.";
      else if (response.status === 400) {
        const data = await response.json().catch(() => null);
        // Only display the backend's documented validation messages.
        const allowed = new Set([
          "No file uploaded",
          "Password is required",
          "Not a valid .veil file",
          "Please upload a .veil file",
          "This file is already a .veil file",
          "Invalid upload",
          "That file name is not supported",
          "Password is too long or contains invalid characters",
        ]);
        if (allowed.has(data?.error)) message = data.error;
      }
      throw new ApiError(message, response.status);
    }
    const filename = filenameFromDisposition(
      response.headers.get("Content-Disposition"),
      `output-${endpoint}`,
    );
    const blob = await response.blob();
    return { blob, filename };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (abort.signal.aborted)
      throw new ApiError(
        timedOut
          ? "The request timed out. Please try again."
          : "Request cancelled.",
        0,
      );
    throw new ApiError(
      "Could not reach the server. Check your connection and try again.",
      0,
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

export const encryptFile = (
  file: File,
  password: string,
  signal?: AbortSignal,
) => callCryptoEndpoint("encrypt", file, password, signal);
export const decryptFile = (
  file: File,
  password: string,
  signal?: AbortSignal,
) => callCryptoEndpoint("decrypt", file, password, signal);
