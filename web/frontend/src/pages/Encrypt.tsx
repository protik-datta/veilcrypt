import { useEffect, useRef, useState } from "react";
import { LockIcon } from "lucide-react";
import FileDropzone from "../components/app/FileDropzone";
import PasswordField from "../components/app/PasswordField";
import ProcessButton from "../components/app/ProcessButton";
import ResultPanel from "../components/app/ResultPanel";
import { encryptFile } from "../lib/api";
import { trackEvent } from "../lib/analytics";

interface EncryptResult {
  fileName: string;
  downloadUrl: string;
}

export default function Encrypt() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<EncryptResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    const url = result?.downloadUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [result]);

  const handleSubmit = async () => {
    if (!file || !password) return;
    const request = new AbortController();
    activeRequest.current = request;
    setIsProcessing(true);
    setError(null);
    try {
      trackEvent("encrypt_file_attempt");
      const { blob, filename } = await encryptFile(
        file,
        password,
        request.signal,
      );
      if (request.signal.aborted) return;
      const downloadUrl = URL.createObjectURL(blob);
      setResult({ fileName: filename, downloadUrl });
      trackEvent("encrypt_file_success");
    } catch (err) {
      trackEvent("encrypt_file_failure");
      if (!request.signal.aborted)
        setError(err instanceof Error ? err.message : "Encryption failed.");
    } finally {
      if (!request.signal.aborted) setIsProcessing(false);
      if (activeRequest.current === request) activeRequest.current = null;
    }
  };

  const handleReset = () => {
    if (result) {
      URL.revokeObjectURL(result.downloadUrl);
    }
    setFile(null);
    setPassword("");
    setResult(null);
    setError(null);
  };

  return (
    <section className="max-w-md mx-auto px-4 pt-32 pb-20">
      <div className="text-center mb-10">
        <div className="w-12 h-12 mx-auto rounded-xl bg-accent/10 flex items-center justify-center text-accent mb-4">
          <LockIcon size={22} />
        </div>
        <h1 className="text-2xl font-medium text-foreground mb-2">
          Encrypt a File
        </h1>
        <p className="text-sm text-muted-foreground">
          Your file and password are sent to the server for AES-256-GCM
          encryption. Use the CLI to process files on your own machine.
        </p>
      </div>

      {!result && (
        <div className="space-y-4">
          <FileDropzone file={file} setFile={setFile} />
          <PasswordField password={password} setPassword={setPassword} />
          <ProcessButton
            label="Encrypt File"
            disabled={!file || !password}
            isProcessing={isProcessing}
            onClick={handleSubmit}
          />
        </div>
      )}

      {error && (
        <p className="text-sm text-red-400 text-center mt-4">{error}</p>
      )}

      {result && (
        <div className="mt-6">
          <ResultPanel
            fileName={result.fileName}
            downloadUrl={result.downloadUrl}
            successLabel="Sealed."
            onReset={handleReset}
          />
        </div>
      )}
    </section>
  );
}
