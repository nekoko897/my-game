'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const ALLOWED_ROOTS = [
  path.resolve(PROJECT_ROOT, 'prototype', 'hd2d'),
  path.resolve(PROJECT_ROOT, 'img')
];
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8'
};

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(message);
}

function isWithinAllowedRoot(filePath) {
  return ALLOWED_ROOTS.some((root) => {
    const relativePath = path.relative(root, filePath);
    return relativePath === '' || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath));
  });
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      Allow: 'GET, HEAD',
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    sendText(res, 404, '找不到頁面');
    return;
  }

  if (pathname.includes('\\') || pathname.includes('\0')) {
    sendText(res, 404, '找不到頁面');
    return;
  }

  if (pathname === '/') {
    res.writeHead(302, {
      Location: '/prototype/hd2d/',
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }

  if (pathname === '/prototype/hd2d') {
    res.writeHead(302, {
      Location: '/prototype/hd2d/',
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }

  const isPrototypePath = pathname.startsWith('/prototype/hd2d/');
  const isImagePath = pathname.startsWith('/img/');
  if (!isPrototypePath && !isImagePath) {
    sendText(res, 404, '找不到頁面');
    return;
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.'))) {
    sendText(res, 404, '找不到頁面');
    return;
  }

  let filePath = path.resolve(PROJECT_ROOT, `.${pathname}`);
  if (!isWithinAllowedRoot(filePath)) {
    sendText(res, 404, '找不到頁面');
    return;
  }

  if (pathname.endsWith('/')) {
    if (!isPrototypePath) {
      sendText(res, 404, '找不到頁面');
      return;
    }
    filePath = path.resolve(filePath, 'index.html');
    if (!isWithinAllowedRoot(filePath)) {
      sendText(res, 404, '找不到頁面');
      return;
    }
  }

  fs.stat(filePath, (statError, fileStat) => {
    if (statError || !fileStat.isFile()) {
      sendText(res, 404, '找不到頁面');
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': fileStat.size,
      'Cache-Control': 'no-store'
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const fileStream = fs.createReadStream(filePath);
    fileStream.on('error', () => {
      if (!res.headersSent) {
        sendText(res, 500, '讀取檔案失敗');
      } else {
        res.destroy();
      }
    });
    fileStream.pipe(res);
  });
});

const port = Number(process.env.PORT || 5178);
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`埠號 ${port} 已被占用，請更換 PORT 環境變數後重試。`);
  } else {
    console.error(`伺服器啟動失敗：${error.message}`);
  }
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`服務已啟動：http://127.0.0.1:${port}/`);
});
