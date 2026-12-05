const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");
const cp = require("node:child_process");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check) => {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await delay(10);
  }
  throw new Error("Expected lifecycle condition did not settle");
};

test(
  "local API security and lifecycle regressions",
  { timeout: 30000 },
  async (t) => {
    const root = await fs.mkdtemp(
      path.join(os.tmpdir(), "veilcrypt-api-test-"),
    );
    process.env.UPLOAD_ROOT = root;
    process.env.MAX_FILE_SIZE_MB = "1";
    process.env.MAX_CONCURRENT_JOBS = "1";
    process.env.RATE_LIMIT_MAX = "50";
    process.env.TRUST_PROXY = "0";
    process.env.CORS_ORIGINS = "https://veilcrypt.me,https://www.veilcrypt.me";
    process.env.VEILCRYPT_BINARY_PATH = path.resolve(
      __dirname,
      "../../../veilcrypt-engine/build/veilcrypt",
    );
    const password = crypto.randomBytes(24).toString("hex") + "\r\n";
    let activeChildren = 0;
    let engineFixture = null;
    let unsafeArgs = false;
    const execFile = cp.execFile;
    cp.execFile = (...args) => {
      unsafeArgs ||=
        args[1].some((arg) => arg.includes(password)) ||
        args[1][2] !== "--password-stdin";
      const child = engineFixture
        ? execFile(process.execPath, ["-e", engineFixture], args[2], args[3])
        : execFile(...args);
      activeChildren++;
      child.once("close", () => activeChildren--);
      return child;
    };
    const logs = [];
    const errorLog = console.error;
    console.error = (...args) => logs.push(args.join(" "));
    const app = require("../app");
    const env = require("../src/config/env.config");
    const { sweepStaleTempDirs } = require("../src/utils/tempDir");
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const empty = () =>
      until(
        async () =>
          (await fs.readdir(root)).length === 0 && activeChildren === 0,
      );
    const send = async (endpoint, data, filename, pw = password) => {
      const body = new FormData();
      body.append("file", new Blob([data]), filename);
      body.append("password", pw);
      const response = await fetch(`${base}/api/${endpoint}`, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(5000),
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      await empty();
      return { response, bytes };
    };
    try {
      let archive;
      await t.test("round trip uses stdin, VLT1 and no-store", async () => {
        const data = crypto.randomBytes(256);
        const encrypted = await send("encrypt", data, "fixture.txt");
        assert.equal(encrypted.response.status, 200);
        assert.equal(encrypted.response.headers.get("x-powered-by"), null);
        assert.equal(
          encrypted.response.headers.get("x-content-type-options"),
          "nosniff",
        );
        assert.ok(
          encrypted.response.headers.get("cache-control").includes("no-store"),
        );
        assert.ok(encrypted.bytes.subarray(0, 4).equals(Buffer.from("VLT1")));
        archive = encrypted.bytes;
        const decrypted = await send("decrypt", archive, "fixture.veil");
        assert.equal(decrypted.response.status, 200);
        assert.ok(decrypted.bytes.equals(data));
        assert.equal(unsafeArgs, false);
      });
      await t.test(
        "wrong password and corrupted ciphertext preserve 401",
        async () => {
          const wrong = await send(
            "decrypt",
            archive,
            "fixture.veil",
            "different",
          );
          assert.equal(wrong.response.status, 401);
          const tampered = Buffer.from(archive);
          tampered[tampered.length - 1] ^= 1;
          assert.equal(
            (await send("decrypt", tampered, "fixture.veil")).response.status,
            401,
          );
        },
      );
      await t.test("dotfiles round-trip as private downloads", async () => {
        const data = Buffer.from("synthetic dotfile contents");
        const encrypted = await send("encrypt", data, ".env");
        assert.equal(encrypted.response.status, 200);
        const decrypted = await send(
          "decrypt",
          encrypted.bytes,
          "fixture.veil",
        );
        assert.equal(decrypted.response.status, 200);
        assert.ok(decrypted.bytes.equals(data));
        assert.match(
          decrypted.response.headers.get("content-disposition"),
          /filename=(?:"\.env"|\.env)(?:;|$)/,
        );
        assert.ok(
          decrypted.response.headers.get("cache-control").includes("no-store"),
        );
      });
      await t.test(
        "upload size boundaries round-trip and oversize returns 413",
        async () => {
          const encrypted = await send(
            "encrypt",
            Buffer.alloc(1024 * 1024 - 1),
            "fixture.txt",
          );
          assert.equal(encrypted.response.status, 200);
          assert.equal(
            (await send("decrypt", encrypted.bytes, "fixture.veil")).response
              .status,
            200,
          );
          assert.equal(
            (
              await send(
                "encrypt",
                Buffer.alloc(1024 * 1024 + 1),
                "fixture.txt",
              )
            ).response.status,
            413,
          );
        },
      );
      await t.test(
        "arrow, Unicode and former upload collision names work",
        async () => {
          for (const name of ["first -> second.txt", "বাংলা.txt"]) {
            const encrypted = await send("encrypt", Buffer.alloc(16), name);
            assert.equal(encrypted.response.status, 200);
            const decrypted = await send(
              "decrypt",
              encrypted.bytes,
              "fixture.veil",
            );
            assert.equal(decrypted.response.status, 200);
            assert.ok(
              decrypted.response.headers
                .get("content-disposition")
                .includes(
                  name === "বাংলা.txt" ? encodeURIComponent(name) : name,
                ),
            );
          }
          const length = archive.readUInt16LE(48);
          const name = Buffer.from("upload.veil");
          const field = Buffer.alloc(2);
          field.writeUInt16LE(name.length);
          const changed = Buffer.concat([
            archive.subarray(0, 48),
            field,
            name,
            archive.subarray(50 + length),
          ]);
          assert.equal(
            (await send("decrypt", changed, "fixture.veil")).response.status,
            200,
          );
        },
      );
      await t.test("malformed body never reflects submitted data", async () => {
        const marker = crypto.randomBytes(8).toString("hex");
        const response = await fetch(`${base}/api/encrypt`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: `{"${marker}":}`,
        });
        assert.equal(response.status, 400);
        assert.equal((await response.text()).includes(marker), false);
        await empty();
      });
      await t.test("validation failures clean their directories", async () => {
        assert.equal(
          (await send("encrypt", Buffer.alloc(16), "fixture.txt", "")).response
            .status,
          400,
        );
        assert.equal(
          (
            await send(
              "encrypt",
              Buffer.alloc(16),
              "fixture.txt",
              "a".repeat(1025),
            )
          ).response.status,
          400,
        );
        assert.equal(
          (await send("decrypt", Buffer.alloc(16), "fixture.txt")).response
            .status,
          400,
        );
      });
      await t.test(
        "abort cancels upload; admission and sweeping protect active work",
        async () => {
          const request = http.request(`${base}/api/encrypt`, {
            method: "POST",
            headers: {
              "Content-Type": "multipart/form-data; boundary=fixture",
              "Content-Length": "1000000",
            },
          });
          request.on("error", () => {});
          request.write(
            '--fixture\r\nContent-Disposition: form-data; name="file"; filename="fixture.txt"\r\n\r\n',
          );
          request.write(Buffer.alloc(4096));
          try {
            await until(async () => (await fs.readdir(root)).length === 1);
            const dir = path.join(root, (await fs.readdir(root))[0]);
            assert.equal((await fs.stat(dir)).mode & 0o777, 0o700);
            await until(async () => (await fs.readdir(dir)).length === 1);
            assert.equal(
              (await fs.stat(path.join(dir, (await fs.readdir(dir))[0]))).mode &
                0o777,
              0o600,
            );
            assert.equal(await sweepStaleTempDirs(0), 0);
            const overloaded = await fetch(`${base}/api/encrypt`, {
              method: "POST",
            });
            assert.equal(overloaded.status, 503);
            assert.equal(overloaded.headers.get("retry-after"), "5");
            await overloaded.arrayBuffer();
          } finally {
            request.destroy();
          }
          await empty();
        },
      );
      await t.test(
        "abort during engine processing releases process and directory",
        async () => {
          const body = new FormData();
          body.append(
            "file",
            new Blob([Buffer.alloc(512 * 1024)]),
            "fixture.txt",
          );
          body.append("password", password);
          const controller = new AbortController();
          const request = fetch(`${base}/api/encrypt`, {
            method: "POST",
            body,
            signal: controller.signal,
          }).catch(() => null);
          await until(() => activeChildren > 0);
          controller.abort();
          await request;
          await empty();
        },
      );
      await t.test(
        "absolute deadline stops trickling uploads and releases admission",
        async () => {
          const original = env.JOB_TIMEOUT_MS;
          env.JOB_TIMEOUT_MS = 200;
          const request = http.request(`${base}/api/encrypt`, {
            method: "POST",
            headers: {
              "Content-Type": "multipart/form-data; boundary=fixture",
            },
          });
          request.on("error", () => {});
          request.write(
            '--fixture\r\nContent-Disposition: form-data; name="file"; filename="fixture.txt"\r\n\r\n',
          );
          const trickle = setInterval(
            () => request.write(Buffer.alloc(16)),
            20,
          );
          try {
            await until(async () => (await fs.readdir(root)).length === 1);
            await until(() => request.destroyed);
            await empty();
          } finally {
            clearInterval(trickle);
            request.destroy();
            env.JOB_TIMEOUT_MS = original;
            await empty();
          }
          assert.equal(
            (await send("encrypt", Buffer.alloc(16), "fixture.txt")).response
              .status,
            200,
          );
        },
      );
      await t.test(
        "absolute deadline kills a running engine before cleanup",
        async () => {
          const original = env.JOB_TIMEOUT_MS;
          env.JOB_TIMEOUT_MS = 200;
          engineFixture = "process.stdin.resume(); setInterval(() => {}, 1000)";
          const body = new FormData();
          body.append("file", new Blob(["synthetic"]), "fixture.txt");
          body.append("password", password);
          const controller = new AbortController();
          const pending = fetch(`${base}/api/encrypt`, {
            method: "POST",
            body,
            signal: controller.signal,
          }).catch(() => null);
          try {
            await until(() => activeChildren === 1);
            await empty();
            assert.equal(await pending, null);
          } finally {
            controller.abort();
            await pending;
            env.JOB_TIMEOUT_MS = original;
            engineFixture = null;
            await empty();
          }
          assert.equal(
            (await send("encrypt", Buffer.alloc(16), "fixture.txt")).response
              .status,
            200,
          );
        },
      );
      await t.test(
        "absolute deadline releases a download that the client stops reading",
        async () => {
          const original = env.JOB_TIMEOUT_MS;
          env.JOB_TIMEOUT_MS = 500;
          // Exceed the socket buffers so the response cannot finish without a reader.
          engineFixture =
            "require('fs').writeFileSync('result.veil', Buffer.alloc(16 * 1024 * 1024))";
          const request = http.request(`${base}/api/encrypt`, {
            method: "POST",
            headers: {
              "Content-Type": "multipart/form-data; boundary=fixture",
            },
          });
          request.on("error", () => {});
          let response;
          try {
            const headers = new Promise((resolve, reject) => {
              request.once("response", resolve);
              request.once("error", reject);
            });
            request.end(
              '--fixture\r\nContent-Disposition: form-data; name="file"; filename="fixture.txt"\r\n\r\nsynthetic\r\n' +
                '--fixture\r\nContent-Disposition: form-data; name="password"\r\n\r\ntest-only\r\n--fixture--\r\n',
            );
            response = await headers;
            response.on("error", () => {});
            response.pause();
            assert.equal(response.statusCode, 200);
            const busy = await fetch(`${base}/api/encrypt`, { method: "POST" });
            await busy.arrayBuffer();
            assert.equal(busy.status, 503);
            await empty();
          } finally {
            response?.destroy();
            request.destroy();
            env.JOB_TIMEOUT_MS = original;
            engineFixture = null;
            await empty();
          }
          assert.equal(
            (await send("encrypt", Buffer.alloc(16), "fixture.txt")).response
              .status,
            200,
          );
        },
      );
      await t.test("missing executable produces a safe 500", async () => {
        const original = env.VEILCRYPT_BINARY_PATH;
        env.VEILCRYPT_BINARY_PATH = path.join(root, "missing");
        try {
          assert.equal(
            (await send("encrypt", Buffer.alloc(16), "fixture.txt")).response
              .status,
            500,
          );
        } finally {
          env.VEILCRYPT_BINARY_PATH = original;
        }
        assert.equal(
          logs.some(
            (line) =>
              line.includes(password) ||
              line.includes("fixture") ||
              line.includes(root),
          ),
          false,
        );
      });
      await t.test(
        "sweeper removes stale directories but not symlinks",
        async () => {
          const stale = path.join(root, crypto.randomUUID());
          await fs.mkdir(stale);
          const link = path.join(root, crypto.randomUUID());
          await fs.symlink(os.tmpdir(), link);
          assert.equal(await sweepStaleTempDirs(0), 1);
          assert.ok((await fs.lstat(link)).isSymbolicLink());
          await fs.unlink(link);
          await empty();
        },
      );
      await t.test(
        "CORS retains both domains and rejects unlisted origins",
        async () => {
          for (const origin of [
            "https://veilcrypt.me",
            "https://www.veilcrypt.me",
            "https://untrusted.invalid",
          ]) {
            const response = await fetch(`${base}/health`, {
              headers: { Origin: origin },
            });
            assert.equal(
              response.headers.get("access-control-allow-origin"),
              origin.includes("untrusted") ? null : origin,
            );
            await response.arrayBuffer();
          }
        },
      );
      await t.test(
        "rate limit returns JSON 429 without allocating uploads",
        async () => {
          let response;
          for (let i = 0; i < 51; i++) {
            response = await fetch(`${base}/api/missing`);
            await response.arrayBuffer();
            if (response.status === 429) break;
          }
          assert.equal(response.status, 429);
          assert.ok(
            response.headers.get("content-type").includes("application/json"),
          );
          await empty();
        },
      );
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      cp.execFile = execFile;
      console.error = errorLog;
      await fs.rm(root, { recursive: true, force: true });
    }
  },
);
