import { createHmac, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { constants, createReadStream } from "node:fs";
import { access, chmod, copyFile, mkdtemp, rmdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";

const limit = 800000;
const lifetime = 30 * 86400;
const cookieName = "__Secure-eco_chart";
import { Invalid, validate } from "../charts/project.mjs";

function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (origin === undefined) return req.headers["sec-fetch-site"] !== "cross-site";
  const allowed = ["https://eco-geo.org", "https://www.eco-geo.org"];
  for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
    if (host) allowed.push("https://" + host);
  }
  return allowed.includes(origin);
}

function mac(key, message) {
  return createHmac("sha256", key).update(message).digest("base64url");
}

function authenticated(headers, key) {
  if (!key) return false;
  if (headers.authorization !== undefined) {
    const match = /^Bearer ([^\s]+)$/i.exec(headers.authorization);
    return !!match && timingSafeEqual(Buffer.from(mac(key, "auth:" + match[1])), Buffer.from(mac(key, "auth:" + key)));
  }
  const pair = (headers.cookie ?? "").split(/;\s*/).find(c => c.startsWith(cookieName + "="));
  if (!pair) return false;
  const match = /^(\d{10})\.([\w-]{43})$/.exec(pair.slice(cookieName.length + 1));
  return !!match && Number(match[1]) > Math.floor(Date.now() / 1000)
    && timingSafeEqual(Buffer.from(match[2]), Buffer.from(mac(key, "chart-session:" + match[1])));
}

function cookie(key) {
  const expires = Math.floor(Date.now() / 1000) + lifetime;
  const value = key ? expires + "." + mac(key, "chart-session:" + expires) : "";
  return cookieName + "=" + value + "; Path=/api/chart-render; Max-Age=" + (key ? lifetime : 0)
    + "; HttpOnly; Secure; SameSite=Strict";
}


async function readProject(req) {
  const size = n => {
    if (n > limit) throw new Invalid(413, "绘图数据超过 800 KB，请减少行数或列数。");
  };
  size(Number(req.headers["content-length"]));
  try {
    // Vercel supplies a lazy JSON getter. Plain Node requests are readable streams.
    let body = req.body;
    if (body === undefined) {
      let length = 0;
      const parts = [];
      for await (const chunk of req) {
        const bytes = Buffer.from(chunk);
        length += bytes.length;
        size(length);
        parts.push(bytes);
      }
      body = Buffer.concat(parts);
    }
    if (Buffer.isBuffer(body) || typeof body === "string") {
      size(Buffer.byteLength(body));
      return JSON.parse(body.toString());
    }
    size(Buffer.byteLength(JSON.stringify(body)));
    return body;
  } catch (error) {
    if (error instanceof Invalid) throw error;
    throw new Invalid(400, "无法读取项目 JSON。");
  }
}


const fontRoot = join(process.cwd(), "node_modules/@expo-google-fonts/noto-sans-sc");
const binary = join(process.cwd(), "node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
let fontsReady = false;

async function encode(project, path, signal) {
  const [canvasModule, { createRenderer }] =
    await Promise.all([import("@napi-rs/canvas"), import("../charts/draw.mjs")]);
  const { createCanvas, GlobalFonts } = canvasModule.default ?? canvasModule;
  if (!fontsReady) {
    for (const face of ["400Regular", "700Bold"]) {
      const font = join(fontRoot, face, "NotoSansSC_" + face + ".ttf");
      if (!GlobalFonts.registerFromPath(font, "Noto Sans CJK SC")) throw new Error("font");
    }
    fontsReady = true;
  }
  let ffmpeg = binary;
  try {
    await access(ffmpeg, constants.X_OK);
  } catch {
    ffmpeg = join(path, "ffmpeg");
    await copyFile(binary, ffmpeg, constants.COPYFILE_EXCL);
    await chmod(ffmpeg, 0o700);
  }
  const width = project.aspect === "16:9" ? 1920 : 1080;
  const height = project.aspect === "9:16" ? 1920 : 1080;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false });
  const draw = createRenderer(project);
  const frames = Math.round(project.fps * project.duration);
  signal.throwIfAborted();
  const proc = spawn(ffmpeg, [
    "-nostdin", "-loglevel", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgba",
    "-s", width + "x" + height, "-r", String(project.fps), "-i", "pipe:0",
    "-an", "-threads", "2", "-c:v", "libx264", "-preset", "ultrafast",
    "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(path, "video.mp4"),
  ], { stdio: ["pipe", "ignore", "ignore"], env: {}, signal });
  const finished = new Promise((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", code => code === 0 ? resolve() : reject(new Error("ffmpeg")));
  });
  // canvas.data() is a live RGBA view. Wait for the previous write callback
  // before mutating the canvas to avoid tearing or allocating a copy per frame.
  const send = async () => {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      ctx.save();
      draw(ctx, i / (frames - 1));
      ctx.restore();
      await new Promise((resolve, reject) => {
        proc.stdin.write(canvas.data(), error => error ? reject(error) : resolve());
      });
    }
    proc.stdin.end();
  };
  proc.stdin.on("error", () => proc.kill());
  try {
    await Promise.all([finished, send()]);
  } catch (error) {
    proc.stdin.destroy();
    proc.kill();
    await finished.catch(() => {});
    throw error;
  }
}

function json(res, status, content) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(content));
}

export function createHandler(render = encode) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, no-transform");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Vary", "Origin, Cookie, Authorization");
    if (!allowedOrigin(req)) return json(res, 403, { error: "仅允许从本站使用导出功能。" });
    const key = process.env.CHART_EXPORT_KEY?.trim();
    const authorized = authenticated(req.headers, key);
    if (req.method === "GET") return json(res, 200, { ok: true, authorized });
    if (req.method === "DELETE") {
      res.setHeader("Set-Cookie", cookie());
      return json(res, 200, { ok: true, authorized: false });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return json(res, 405, { error: "请使用 POST 提交项目。" });
    }
    if (!key) return json(res, 503, { error: "云端导出尚未配置。" });
    if (!authorized) return json(res, 401, { error: "请检查导出密钥或重新登录。" });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
      return json(res, 415, { error: "仅支持 application/json。" });
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.once("close", abort);
    let dir;
    try {
      const project = validate(await readProject(req));
      if (res.destroyed) return;
      dir = await mkdtemp(join(tmpdir(), "eco-charts-"));
      await render(project, dir, controller.signal);
      const file = join(dir, "video.mp4");
      const { size } = await stat(file);
      if (!size) throw new Error("empty");
      if (req.headers.authorization) res.setHeader("Set-Cookie", cookie(key));
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Disposition", 'attachment; filename="eco-chart.mp4"');
      res.setHeader("X-Video-Bytes", String(size));
      await pipeline(createReadStream(file, { highWaterMark: 128 * 1024 }), res);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (error instanceof Invalid) return json(res, error.status, { error: error.message });
      return json(res, 500, { error: "云端生成失败，请稍后重试。" });
    } finally {
      res.off("close", abort);
      if (dir) {
        for (const name of ["video.mp4", "ffmpeg"]) {
          await unlink(join(dir, name)).catch(error => {
            if (error.code !== "ENOENT") console.warn("Chart temporary file cleanup failed");
          });
        }
        await rmdir(dir).catch(() => console.warn("Chart temporary directory cleanup failed"));
      }
    }
  };
}

export default createHandler();
