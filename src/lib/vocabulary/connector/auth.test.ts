import assert from "node:assert/strict";
import test from "node:test";
import { resolveConnectorUser } from "./auth";

const env = { VOCAB_CONNECTOR_KEY: "right-key", VOCAB_CONNECTOR_USER_ID: "user-1" };
const request = (authorization?: string) =>
  new Request("https://example.test/api/mcp", { method: "POST", headers: authorization === undefined ? {} : { authorization } });

test("the right key acts as the configured user", async () => {
  assert.equal(await resolveConnectorUser(request("Bearer right-key"), env), "user-1");
});

test("a wrong or missing key is nobody", async () => {
  for (const header of [undefined, "", "Bearer ", "Bearer wrong-key", "right-key", "Bearer right-key-and-more"]) {
    assert.equal(await resolveConnectorUser(request(header), env), null, String(header));
  }
});

test("the connector is off until both the key and the user are set", async () => {
  assert.equal(await resolveConnectorUser(request("Bearer "), { ...env, VOCAB_CONNECTOR_KEY: "" }), null);
  assert.equal(await resolveConnectorUser(request("Bearer undefined"), { ...env, VOCAB_CONNECTOR_KEY: undefined }), null);
  assert.equal(await resolveConnectorUser(request("Bearer right-key"), { ...env, VOCAB_CONNECTOR_USER_ID: "" }), null);
});
