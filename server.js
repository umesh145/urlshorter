const { randomBytes } = require("node:crypto");
const { createServer } = require("node:http");
const { mkdir, readFile, rename, unlink, writeFile } = require("node:fs/promises");
const path = require("node:path");

const publicDirectory = path.join(__dirname, "public");
const codePattern = /^[a-zA-Z0-9_-]{1,32}$/;

function normalizeDestination(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError("Enter a URL to shorten.");
  }

  let destination;
  try {
    destination = new URL(value.trim());
  } catch {
    throw new TypeError("Enter a valid URL, including https:// or http://.");
  }

  if (destination.protocol !== "http:" && destination.protocol !== "https:") {
    throw new TypeError("Only HTTP and HTTPS URLs can be shortened.");
  }

  return destination.toString();
}

function createCode() {
  return randomBytes(5).toString("base64url");
}

async function loadLinks(storagePath) {
  await mkdir(path.dirname(storagePath), { recursive: true });

  try {
    const savedLinks = JSON.parse(await readFile(storagePath, "utf8"));
    if (!savedLinks || typeof savedLinks !== "object" || Array.isArray(savedLinks)) {
      throw new Error("The saved links file must contain an object.");
    }

    for (const [code, destination] of Object.entries(savedLinks)) {
      if (!codePattern.test(code) || typeof destination !== "string") {
        throw new Error(`Invalid saved link for code "${code}".`);
      }
      normalizeDestination(destination);
    }
    return new Map(Object.entries(savedLinks));
  } catch (error) {
    if (error.code === "ENOENT") {
      return new Map();
    }
    throw error;
  }
}

async function writeLinks(storagePath, links) {
  const temporaryPath = `${storagePath}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify(Object.fromEntries(links), null, 2), "utf8");
    await rename(temporaryPath, storagePath);
  } catch (error) {
    try {
      await unlink(temporaryPath);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") {
        throw new AggregateError([error, cleanupError], "Could not save shortened links.");
      }
    }
    throw error;
  }
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

async function createAppServer(options = {}) {
  const storagePath = options.storagePath || process.env.URLS_FILE || path.join(__dirname, "data", "urls.json");
  const links = await loadLinks(storagePath);
  let writeQueue = Promise.resolve();

  function createShortLink(destination) {
    const operation = writeQueue.then(async () => {
      let code;
      do {
        code = createCode();
      } while (links.has(code));

      links.set(code, destination);
      try {
        await writeLinks(storagePath, links);
      } catch (error) {
        links.delete(code);
        throw error;
      }
      return code;
    });
    writeQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  return createServer(async (request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(requestUrl.pathname);

    if (request.method === "POST" && pathname === "/api/shorten") {
      try {
        const body = await readJsonBody(request);
        const destination = normalizeDestination(body.url);
        const code = await createShortLink(destination);
        const shortUrl = new URL(`/${code}`, `http://${request.headers.host || "localhost"}`).toString();
        sendJson(response, 201, { code, destination, shortUrl });
      } catch (error) {
        const statusCode = error.statusCode || (error instanceof TypeError ? 400 : 500);
        if (statusCode === 500) {
          console.error("Could not create shortened URL:", error);
          sendJson(response, statusCode, { error: "Could not save this link. Please try again." });
        } else {
          sendJson(response, statusCode, { error: error.message });
        }
      }
      return;
    }

    if (request.method === "GET" && pathname === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(await readFile(path.join(publicDirectory, "index.html")));
      return;
    }

    if (request.method === "GET" && (pathname === "/styles.css" || pathname === "/app.js")) {
      const filename = pathname === "/styles.css" ? "styles.css" : "app.js";
      const contentType = filename.endsWith(".css") ? "text/css" : "text/javascript";
      response.writeHead(200, { "Content-Type": `${contentType}; charset=utf-8` });
      response.end(await readFile(path.join(publicDirectory, filename)));
      return;
    }

    if (request.method === "GET" && codePattern.test(pathname.slice(1))) {
      const destination = links.get(pathname.slice(1));
      if (destination) {
        response.writeHead(302, { Location: destination, "Cache-Control": "no-store" });
        response.end();
        return;
      }
    }

    sendJson(response, 404, { error: "That short link could not be found." });
  });
}

if (require.main === module) {
  createAppServer()
    .then((server) => {
      const port = Number(process.env.PORT) || 3000;
      server.listen(port, () => {
        console.log(`Snip is ready at http://localhost:${port}`);
      });
    })
    .catch((error) => {
      console.error("Could not start Snip:", error);
      process.exitCode = 1;
    });
}

module.exports = { createAppServer, normalizeDestination };
