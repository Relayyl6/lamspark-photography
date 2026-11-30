const fs = require('fs');
const path = require('path');

function getDirSize(dir) {
  let size = 0;
  try {
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const f of files) {
      const full = path.join(dir, f.name);
      if (f.isDirectory()) {
        size += getDirSize(full);
      } else if (f.isFile()) {
        size += fs.statSync(full).size;
      }
    }
  } catch {}
  return size;
}

const items = fs.readdirSync('.', { withFileTypes: true });
for (const item of items) {
  if (item.isDirectory()) {
    const s = getDirSize(item.name);
    console.log(`${item.name}: ${(s / (1024*1024)).toFixed(2)} MB`);
  }
}
