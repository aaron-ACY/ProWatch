const { getDefaultConfig } = require('expo/metro-config');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Thư mục gốc lưu ảnh chụp mockup không nền: d:\Spring\smart-watch\view-app
const VIEW_APP_DIR = path.resolve(__dirname, '../../view-app');

const prevEnhanceMiddleware = config.server?.enhanceMiddleware;

// Chống lưu trùng lặp (duplicate) nếu trình duyệt gửi 2 request liên tiếp
let lastSavedRecord = {
  hash: '',
  timestamp: 0,
  responsePayload: null,
};

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, metroServer) => {
    const baseMiddleware = prevEnhanceMiddleware
      ? prevEnhanceMiddleware(middleware, metroServer)
      : middleware;

    return (req, res, next) => {
      if (req.url && req.url.startsWith('/__save-view-app')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk.toString();
          });
          req.on('end', () => {
            try {
              const payload = JSON.parse(body || '{}');
              const dataUrl = String(payload.dataUrl || '');
              const rawName = String(payload.filename || `prowatch-${Date.now()}.png`);
              const safeName = path
                .basename(rawName)
                .replace(/[^a-zA-Z0-9._-]/g, '_');
              const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;

              const base64Match = dataUrl.match(/^data:image\/png;base64,(.+)$/);
              if (!base64Match) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ success: false, error: 'Invalid PNG dataUrl' }));
                return;
              }

              const buffer = Buffer.from(base64Match[1], 'base64');
              const hash = crypto.createHash('sha1').update(buffer).digest('hex');
              const nowMs = Date.now();

              // Nếu cùng 1 ảnh hoặc bấm đúp trong vòng 1.5 giây thì trả về kết quả cũ, không ghi đúp file
              if (
                lastSavedRecord.responsePayload &&
                (nowMs - lastSavedRecord.timestamp < 1500 ||
                  (lastSavedRecord.hash === hash && nowMs - lastSavedRecord.timestamp < 4000))
              ) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify(lastSavedRecord.responsePayload));
                return;
              }

              fs.mkdirSync(VIEW_APP_DIR, { recursive: true });
              const outPath = path.join(VIEW_APP_DIR, finalName);
              fs.writeFileSync(outPath, buffer);

              const responsePayload = {
                success: true,
                filename: finalName,
                savedPath: `view-app/${finalName}`,
                absolutePath: outPath,
              };

              lastSavedRecord = {
                hash,
                timestamp: nowMs,
                responsePayload,
              };

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify(responsePayload));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(
                JSON.stringify({
                  success: false,
                  error: err && err.message ? err.message : 'Failed to save PNG',
                })
              );
            }
          });
          return;
        }
      }

      return baseMiddleware(req, res, next);
    };
  },
};

module.exports = config;
