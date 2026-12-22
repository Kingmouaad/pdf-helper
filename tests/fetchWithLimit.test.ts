import * as http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fetchWithLimit } from "../electron/ai/fetchWithLimit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let url = "";
const server = http.createServer(async (req, res) => {
  if (req.url === "/silent") return;
  res.write("a");
  if (req.url === "/stops") return;
  for (let i = 0; i < 5; i++) {
    await wait(80);
    res.write("b");
  }
  res.end();
});

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const get = fetchWithLimit(200);

it("gives up when nothing comes, before or during the answer", async () => {
  await expect(get(`${url}/silent`)).rejects.toThrow("No answer");
  await expect(get(`${url}/stops`).then((r) => r.text())).rejects.toThrow("No answer");
});

it("lets a slow answer finish when it keeps coming", async () => {
  expect(await (await get(`${url}/slow`)).text()).toBe("abbbbb"); // 400 ms in total
});

it("still reports a cancel as a cancel", async () => {
  const user = new AbortController();
  const answer = get(`${url}/silent`, { signal: user.signal });
  user.abort();
  await expect(answer).rejects.toMatchObject({ name: "AbortError" });
});
