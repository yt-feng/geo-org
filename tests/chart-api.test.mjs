import test from "node:test";
import assert from "node:assert/strict";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Writable } from "node:stream";
import { createHandler } from "../api/chart-render.mjs";
import { recommend } from "../charts/recommend.mjs";
import { samples } from "../charts/samples.mjs";

const secret = "test-only-not-a-production-secret";
const original = process.env.CHART_EXPORT_KEY;
const authorized = { authorization: "Bearer " + secret };
const valid = {
  templateId: "ranked-bars", title: "地区统计", duration: 4,
  data: [{ entity: "北区", value: 1 }, { entity: "南区", value: 2 }],
};

test.beforeEach(() => { process.env.CHART_EXPORT_KEY = secret; });
test.after(() => {
  if (original === undefined) delete process.env.CHART_EXPORT_KEY;
  else process.env.CHART_EXPORT_KEY = original;
});

async function invoke({ method = "POST", headers, body = valid, render } = {}) {
  const req = { method, headers: { "content-type": "application/json", ...headers }, body };
  const chunks = [];
  const res = new Writable({
    write(chunk, _encoding, cb) { chunks.push(chunk); cb(); }
  });
  const response = {};
  res.statusCode = 200;
  res.setHeader = (name, value) => { response[name.toLowerCase()] = value; };
  await createHandler(render ?? (() => { throw new Error("No renderer expected"); }))(req, res);
  const data = Buffer.concat(chunks);
  return {
    status: res.statusCode, headers: response,
    data: response["content-type"] === "video/mp4" ? data : JSON.parse(data),
  };
}

test("disabled without a key, and invalid headers do not authenticate", async () => {
  delete process.env.CHART_EXPORT_KEY;
  assert.equal((await invoke({ headers: authorized })).status, 503);
  assert.deepEqual((await invoke({ method: "GET", headers: authorized })).data, { ok: true, authorized: false });
  process.env.CHART_EXPORT_KEY = secret;
  assert.equal((await invoke()).status, 401);
  assert.equal((await invoke({ headers: { authorization: "Bearer wrong" } })).status, 401);
  assert.equal((await invoke({ method: "PUT" })).status, 405);
  assert.equal((await invoke({ headers: { ...authorized, "content-type": "text/plain" } })).status, 415);
});

test("origin checks also apply to status and logout", async () => {
  for (const method of ["POST", "GET", "DELETE"]) {
    for (const origin of ["null", "http://eco-geo.org", "https://eco-geo.org.invalid", "https://other.vercel.app"]) {
      assert.equal((await invoke({ method, headers: { ...authorized, origin } })).status, 403);
    }
  }
  assert.equal((await invoke({ method: "GET", headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  for (const origin of ["https://eco-geo.org", "https://www.eco-geo.org"]) {
    assert.equal((await invoke({ method: "GET", headers: { ...authorized, origin } })).data.authorized, true);
  }
});

test("payload, timeline and row limits are enforced before drawing", async () => {
  const post = body => invoke({ headers: authorized, body });
  assert.equal((await post("{")).status, 400);
  assert.equal((await post({ ...valid, data: Array(5001).fill(valid.data[0]) })).status, 413);
  assert.equal((await post({ ...valid, title: "中".repeat(270000) })).status, 413);
  assert.equal((await invoke({ headers: { ...authorized, "content-length": "800001" } })).status, 413);
  for (const fields of [
    { aspect: "3:2" }, { theme: "other" }, { templateId: "missing" }, { duration: 46 }, { duration: 3 }, { fps: 60 },
    { options: { mode: "wrong" } }, { options: { topN: 100 } }, { options: { xLabel: {} } }, { options: null },
    { data: [] }, { data: [valid.data[0], valid.data[0]] }, { data: [{ entity: "X", value: Infinity }] },
    { templateId: "scatter-trails" }, { templateId: "flow-network" }, { templateId: "force-clusters" },
    { templateId: "donut-race", data: [{ entity: "X", value: -1 }] },
  ]) assert.equal((await post({ ...valid, ...fields })).status, 400);
});

test("stream, temporary storage, signed session, key rotation and logout", async context => {
  let temp;
  const bytes = Buffer.alloc(5124000, 27);
  const result = await invoke({
    headers: authorized, body: JSON.stringify(valid),
    async render(project, directory) {
      temp = directory;
      assert.equal(project.aspect, "1:1");
      assert.equal(project.fps, 30);
      await writeFile(join(directory, "video.mp4"), bytes);
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, bytes);
  assert.equal(Number(result.headers["x-video-bytes"]), bytes.length);
  assert.equal(result.headers["content-length"], undefined);
  assert.match(result.headers["cache-control"], /no-store/);
  await assert.rejects(stat(temp), { code: "ENOENT" });
  const cookie = result.headers["set-cookie"];
  assert.ok(!cookie.includes(secret));
  assert.match(cookie, /Path=\/api\/chart-render; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict/);
  const session = cookie.split(";")[0];
  const get = value => invoke({ method: "GET", headers: { cookie: value } });
  assert.equal((await get(session)).data.authorized, true);
  assert.equal((await get(session + "x")).data.authorized, false);
  assert.equal((await get(session.replace(/\d{10}/, "9999999999"))).data.authorized, false);
  assert.equal((await invoke({ headers: { cookie: session, authorization: "Bearer bad" } })).status, 401);
  assert.match((await invoke({ method: "DELETE" })).headers["set-cookie"], /Max-Age=0/);
  const clock = context.mock.method(Date, "now", () => Number(session.match(/\d{10}/)[0]) * 1000);
  assert.equal((await get(session)).data.authorized, false);
  clock.mock.restore();
  process.env.CHART_EXPORT_KEY = "new-key";
  assert.equal((await get(session)).data.authorized, false);
});

test("failed encoder is cleaned up without exposing error detail or authorizing a session", async () => {
  let temp;
  const result = await invoke({
    headers: authorized,
    async render(_project, dir) {
      temp = dir;
      await writeFile(join(dir, "video.mp4"), "partial");
      throw new Error("private content");
    },
  });
  assert.equal(result.status, 500);
  assert.doesNotMatch(result.data.error, /private content/);
  assert.equal(result.headers["set-cookie"], undefined);
  await assert.rejects(stat(temp), { code: "ENOENT" });
});

test("every recommendation in the sample gallery is accepted", async () => {
  for (const sample of samples) {
    const { choices } = recommend(sample.rows);
    assert.ok(choices.length);
    for (const { project } of choices) {
      const result = await invoke({
        headers: authorized, body: project,
        render: (_p, dir) => writeFile(join(dir, "video.mp4"), "stub"),
      });
      assert.equal(result.status, 200, project.templateId);
    }
  }
});
