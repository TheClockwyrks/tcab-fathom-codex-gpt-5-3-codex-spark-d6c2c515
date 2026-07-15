const fs = require("node:fs");
const path = require("node:path");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirectory(src, dst) {
  if (!fs.existsSync(src)) return;
  ensureDir(dst);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

const root = process.cwd();
const out = path.join(root, "dist");
if (fs.existsSync(out)) fs.rmSync(out, { recursive: true, force: true });
ensureDir(out);

copyDirectory(path.join(root, "src"), out);
copyDirectory(path.join(root, "assets"), path.join(out, "assets"));
