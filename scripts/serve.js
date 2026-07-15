const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const url = require("node:url");

const args = process.argv.slice(2);
const getArg = (key, fallback) => {
  const match = args.find((entry) => entry === key || entry.startsWith(`${key}=`));
  if (!match) return fallback;
  if (match === key) {
    const next = args[args.indexOf(match) + 1];
    return next || "";
  }
  return match.split("=").slice(1).join("=");
};

const PORT = Number(getArg("--port", "4173"));
const DIR = path.resolve(process.cwd(), getArg("--dir", "dist"));
const BASE = getArg("--base", "/").replace(/\/+$/, "");
const HOST = getArg("--host", "0.0.0.0");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".webm": "video/webm",
};

function send(res, filePath) {
  const ext = path.extname(filePath);
  const type = TYPES[ext] || "application/octet-stream";
  const body = fs.readFileSync(filePath);
  res.writeHead(200, {
    "Content-Type": type,
    "Cache-Control": "no-cache",
    "Content-Length": body.length,
  });
  res.end(body);
}

function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("not found");
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url || "/");
  let pathname = decodeURIComponent(parsed.pathname || "/");
  if (BASE && BASE !== "/" && pathname.startsWith(BASE)) {
    pathname = pathname.slice(BASE.length) || "/";
  }
  if (pathname.startsWith("/")) pathname = pathname.slice(1);
  if (!pathname) pathname = "/";
  if (!pathname || pathname.endsWith("/")) pathname = `${pathname}index.html`;

  let fullPath = path.join(DIR, pathname);
  if (!fullPath.startsWith(DIR) || !fs.existsSync(fullPath)) {
    const fallback = path.join(DIR, "index.html");
    if (!fallback.startsWith(DIR) || !fs.existsSync(fallback)) return notFound(res);
    return send(res, fallback);
  }
  return send(res, fullPath);
});

server.listen(PORT, HOST, () => {
  console.log(`Serving ${DIR} at http://localhost:${PORT}${BASE || "/"} (base stripped if set)`);
});
