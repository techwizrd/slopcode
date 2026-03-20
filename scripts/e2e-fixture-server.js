// @ts-check

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const rootDir = path.resolve(__dirname, "..");
const fixturesDir = path.join(rootDir, "tests", "e2e", "fixtures");
const xpiPath = process.env.SLOPCODE_E2E_XPI_PATH || "";
const port = Number(process.env.SLOPCODE_E2E_SERVER_PORT || "8787");

/**
 * @param {http.ServerResponse} response
 * @param {number} code
 * @param {string} message
 */
function sendText(response, code, message) {
  response.writeHead(code, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(message);
}

/**
 * @param {string} filePath
 * @param {http.ServerResponse} response
 */
function sendFile(filePath, response) {
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    sendText(response, 500, "Could not read file");
  });
  stream.pipe(response);
}

const server = http.createServer((request, response) => {
  const requestUrl = request.url || "/";

  if (requestUrl === "/health") {
    sendText(response, 200, "ok");
    return;
  }

  if (requestUrl === "/onboarding") {
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    });
    sendFile(path.join(fixturesDir, "onboarding-assert.html"), response);
    return;
  }

  if (requestUrl === "/replacement") {
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    });
    sendFile(path.join(fixturesDir, "replacement-assert.html"), response);
    return;
  }

  if (requestUrl === "/slopcode.xpi") {
    if (!xpiPath || !fs.existsSync(xpiPath)) {
      sendText(response, 404, "XPI artifact is unavailable");
      return;
    }

    response.writeHead(200, {
      "Content-Type": "application/x-xpinstall",
      "Cache-Control": "no-store",
      "Content-Disposition": "attachment; filename=slopcode.xpi"
    });
    sendFile(xpiPath, response);
    return;
  }

  sendText(response, 404, "Not found");
});

server.listen(port, "0.0.0.0", () => {
  process.stdout.write(`Fixture server listening on http://0.0.0.0:${port}\n`);
});
