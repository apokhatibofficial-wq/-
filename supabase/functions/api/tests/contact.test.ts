// The home page's demo-request form: validation, the honeypot, the rate limit, and the email it sends.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.14";
import { test, TestApi } from "./harness.ts";

/** A fresh /24 per client, so this run does not share a rate-limit bucket with another. */
const net = () => `198.${18 + Math.floor(Math.random() * 2)}.${Math.floor(Math.random() * 256)}`;
const client = (api: TestApi) => {
  const c = api.anonymous();
  c.ip = `${net()}.7`;
  return c;
};

test("Contact form: emails a valid request, rejects bad input, ignores bots, is rate-limited", async () => {
  const api = await TestApi.create();
  const valid = { name: "  Test\r\nClinic  Owner ", organization: "Demo Clinic", phone: "+963 944 123 456", email: "", service: "records", message: "Line one\r\n\r\n\r\n\r\nLine two\u0007", lang: "en" };

  // 1. A valid request: 202 and one email to CONTACT_EMAIL, on one line per field, without control characters.
  const ok = await client(api).post("/public/contact", valid, false);
  assertEquals(ok.status, 202);
  assertEquals(api.email.sent.length, 1);
  const m = api.email.lastTo("info@test.invalid");
  assertEquals(m.kind, "contact");
  assertStringIncludes(m.subject, "Patient Medical CV System");
  assertStringIncludes(m.textBody, "Name: Test Clinic Owner\n");
  assertStringIncludes(m.textBody, "Organization: Demo Clinic\n");
  assertStringIncludes(m.textBody, "Phone: +963 944 123 456\n");
  assertStringIncludes(m.textBody, "Line one\n\nLine two");
  assert(!/[\u0000-\u0009\u000b-\u001f]/.test(m.textBody), "no control characters in the email");

  // 2. Validation: the field that is wrong, and nothing sent.
  const b = client(api);
  assertEquals((await b.post("/public/contact", { ...valid, service: "hacking" }, false)).body, { error: "VALIDATION", detail: { field: "service" } });
  assertEquals((await b.post("/public/contact", { ...valid, phone: "", email: "" }, false)).body, { error: "VALIDATION", detail: { field: "contact" } });
  const c = client(api);
  assertEquals((await c.post("/public/contact", { ...valid, phone: "", email: "not-an-email" }, false)).body, { error: "VALIDATION", detail: { field: "email" } });
  assertEquals(api.email.sent.length, 1);

  // 3. The hidden field: the same 202 a person gets, but no email.
  assertEquals((await c.post("/public/contact", { ...valid, website: "http://spam.example" }, false)).status, 202);
  assertEquals(api.email.sent.length, 1);

  // 4. A third request from the same address within the minute is refused.
  assertEquals((await c.post("/public/contact", valid, false)).status, 429);
  assertEquals(api.email.sent.length, 1);

  // 5. Without CONTACT_EMAIL the form is off.
  api.deps.config.contactEmail = "";
  assertEquals((await client(api).post("/public/contact", valid, false)).body, { error: "CONTACT_NOT_CONFIGURED" });
  assertEquals(api.email.sent.length, 1);
});
