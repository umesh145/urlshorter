const assert = require("node:assert/strict");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createAppServer, normalizeDestination } = require("../server");

let directory;
let storagePath;
let server;
let origin;

before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "snip-test-"));
  storagePath = path.join(directory, "links.json");
  server = await createAppServer({ storagePath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await rm(directory, { recursive: true, force: true });
});

test("normalizes valid HTTP URLs and rejects unsupported protocols", () => {
  assert.equal(normalizeDestination(" https://example.com/path "), "https://example.com/path");
  assert.throws(() => normalizeDestination("javascript:alert(1)"), /Only HTTP and HTTPS/);
  assert.throws(() => normalizeDestination("not a URL"), /valid URL/);
});

test("creates a persistent short URL that redirects to its destination", async () => {
  const response = await fetch(`${origin}/api/shorten`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/a/page?x=1" }),
  });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.match(created.code, /^[a-zA-Z0-9_-]+$/);
  assert.equal(created.shortUrl, `${origin}/${created.code}`);
  assert.equal(created.destination, "https://example.com/a/page?x=1");

  const redirect = await fetch(created.shortUrl, { redirect: "manual" });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("location"), created.destination);

  const savedLinks = JSON.parse(await readFile(storagePath, "utf8"));
  assert.equal(savedLinks[created.code], created.destination);

  const restartedServer = await createAppServer({ storagePath });
  await new Promise((resolve) => restartedServer.listen(0, "127.0.0.1", resolve));
  try {
    const restartedUrl = `http://127.0.0.1:${restartedServer.address().port}/${created.code}`;
    const restartedRedirect = await fetch(restartedUrl, { redirect: "manual" });
    assert.equal(restartedRedirect.status, 302);
    assert.equal(restartedRedirect.headers.get("location"), created.destination);
  } finally {
    await new Promise((resolve, reject) => {
      restartedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("rejects malformed or unsupported URL submissions", async () => {
  const response = await fetch(`${origin}/api/shorten`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "ftp://example.com/file" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Only HTTP and HTTPS/);
});
