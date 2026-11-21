const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5005";

interface ApiError {
  error: string;
}

function filenameFromDisposition(
  disposition: string | null,
  fallback: string,
): string {
  if (!disposition) return fallback;
  const star = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* fall through to the plain filename */
    }
  }
  const plain = disposition.match(/filename\s*=\s*"?([^";]+)"?/i);
  return plain ? plain[1].trim() : fallback;
}

async function callCryptoEndpoint(
  endpoint: "encrypt" | "decrypt",
  file: File,
  password: string,
): Promise<{ blob: Blob; filename: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("password", password);

  const response = await fetch(`${API_BASE}/api/${endpoint}`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const data: ApiError = await response.json();
    throw new Error(data.error || "Something went wrong");
  }

  const disposition = response.headers.get("Content-Disposition");
  const filename = filenameFromDisposition(disposition, `output-${endpoint}`);

  const blob = await response.blob();
  return { blob, filename };
}

export const encryptFile = (file: File, password: string) =>
  callCryptoEndpoint("encrypt", file, password);

export const decryptFile = (file: File, password: string) =>
  callCryptoEndpoint("decrypt", file, password);
