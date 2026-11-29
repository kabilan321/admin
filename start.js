'use strict';
const http = require('http');
const path = require('path');

const PORT      = parseInt(process.env.PORT || '9000', 10);
const directory = path.join(__dirname, '.medusa', 'server');

// --- Temporary startup diagnostics ------------------------------------------
// If the backend fails to start, Hostinger only shows a generic 503. Instead,
// keep the process alive with a tiny fallback server that shows the startup
// log (secrets removed) at /__startup-log, so the cause can be read.
// Does nothing when the backend starts normally. Remove once fixed.
const recent = [];
function remember(chunk) {
  try {
    String(chunk).split('\n').forEach(function (line) {
      if (!line.trim()) return;
      recent.push(line.slice(0, 3000));
      if (recent.length > 80) recent.shift();
    });
  } catch (e) { /* ignore */ }
}
const stdoutWrite = process.stdout.write.bind(process.stdout);
const stderrWrite = process.stderr.write.bind(process.stderr);
process.stdout.write = function (chunk) { remember(chunk); return stdoutWrite.apply(null, arguments); };
process.stderr.write = function (chunk) { remember(chunk); return stderrWrite.apply(null, arguments); };

const SECRET_VARS = ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'COOKIE_SECRET', 'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'SENDGRID_API_KEY', 'STRIPE_API_KEY'];
function redact(text) {
  let out = text;
  SECRET_VARS.forEach(function (name) {
    const value = process.env[name];
    if (value && value.length > 3) out = out.split(value).join('[' + name + ']');
  });
  return out.replace(/([a-z]+:\/\/)[^\s@\/"']+@/gi, '$1***@');
}

let listening = false;
let fallbackStarted = false;
function startFallback(reason) {
  if (listening || fallbackStarted) return;
  fallbackStarted = true;
  remember('[start.js] backend failed to start (' + reason + '); serving /__startup-log');
  http.createServer(function (req, res) {
    const showLog = (req.url || '').indexOf('/__startup-log') === 0;
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(showLog
      ? redact(['Backend failed to start: ' + reason, 'node ' + process.version, ''].concat(recent).join('\n'))
      : 'Service temporarily unavailable');
  }).listen(PORT);
}
const realExit = process.exit.bind(process);
process.exit = function (code) {
  if (!listening && code) { startFallback('process.exit(' + code + ')'); return; }
  realExit(code);
};
process.on('uncaughtException', function (err) {
  remember('uncaughtException: ' + ((err && err.stack) || err));
  if (!listening) startFallback('uncaughtException'); else realExit(1);
});
process.on('unhandledRejection', function (err) {
  remember('unhandledRejection: ' + ((err && err.stack) || err));
  if (!listening) { startFallback('unhandledRejection'); return; }
  // After startup, behave like Node's default: log and exit
  stderrWrite('unhandledRejection: ' + ((err && err.stack) || err) + '\n');
  realExit(1);
});
// ---------------------------------------------------------------------------

process.stdout.write(JSON.stringify({
  level:     'info',
  message:   '[start.js] invoking medusa start',
  port:      PORT,
  directory: directory,
  cwd:       process.cwd(),
  node:      process.version,
}) + '\n');

// Call medusa's start() directly with an explicit directory so it finds:
//   - medusa-config.js at  directory/medusa-config.js
//   - admin build at       directory/public/admin/index.html
// This avoids all spawn / binary-path / CWD resolution issues.
let medusaStart;
try {
  medusaStart = require('@medusajs/medusa/commands/start').default;
} catch (err) {
  remember('[start.js] could not load medusa start: ' + ((err && err.stack) || err));
  startFallback('require failed');
}
if (medusaStart) {
  medusaStart({ port: PORT, directory: directory })
    .then(function (result) {
      if (result && result.server) listening = true;
    })
    .catch(function (err) {
      process.stdout.write(JSON.stringify({
        level:   'error',
        message: '[start.js] medusa start failed: ' + (err && err.message),
        stack:   err && err.stack,
      }) + '\n');
      startFallback('start() rejected');
    });
}
