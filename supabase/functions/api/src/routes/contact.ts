// The demo-request form on the home page (medlink.website): checked, then emailed to CONTACT_EMAIL. Nothing is stored.
import type { Hono } from "hono";
import { anonymous, route } from "../app.ts";
import { trySend } from "../email.ts";
import { body, type Ctx, deps, type Env, json, str } from "../http.ts";

export const ContactServices = ["booking", "records", "profile", "erx", "pharmacy", "other"] as const;
type Service = (typeof ContactServices)[number];

const ServiceNames: Record<Service, string> = {
  booking: "نظام حجز المواعيد / Appointment booking",
  records: "Patient Medical CV System",
  profile: "Digital Profile",
  erx: "الوصفة الإلكترونية والصيدليات / e-Prescriptions",
  pharmacy: "الصيدليات المناوبة / On-duty pharmacies",
  other: "أخرى / Other",
};

/** Trims, turns any control character or line break into a space (no header or layout tricks), and collapses spaces. */
const oneLine = (v: string) => v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
/** The message keeps its line breaks (at most two in a row) but no other control characters. */
const multiLine = (v: string) =>
  v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export const validContactPhone = (v: string) => /^\+?\d{7,15}$/.test(v.replace(/[\s\-()]/g, ""));
export const validContactEmail = (v: string) => v.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(v);

const fail = (c: Ctx, field: string) => json(c, { error: "VALIDATION", detail: { field } }, 422);

export function contactRoutes(app: Hono<Env>) {
  route(app, "POST", "/public/contact", anonymous, async (c) => {
    const d = deps(c);
    const b = await body(c);
    // A hidden field people never see: a form that fills it is a bot. It gets the same answer and nothing is sent.
    if (oneLine(str(b, "website") ?? "") !== "") return json(c, { ok: true }, 202);
    if (!d.config.contactEmail) return json(c, { error: "CONTACT_NOT_CONFIGURED" }, 503);

    const name = oneLine(str(b, "name") ?? "");
    const organization = oneLine(str(b, "organization") ?? "");
    const phone = oneLine(str(b, "phone") ?? "");
    const email = oneLine(str(b, "email") ?? "");
    const service = str(b, "service") ?? "";
    const message = multiLine(str(b, "message") ?? "");
    const lang = str(b, "lang") === "en" ? "en" : "ar";

    if (name.length < 2 || name.length > 100) return fail(c, "name");
    if (organization.length > 150) return fail(c, "organization");
    if (!(ContactServices as readonly string[]).includes(service)) return fail(c, "service");
    if (phone && !validContactPhone(phone)) return fail(c, "phone");
    if (email && !validContactEmail(email)) return fail(c, "email");
    if (!phone && !email) return fail(c, "contact");
    if (message.length > 2000) return fail(c, "message");

    const svc = ServiceNames[service as Service];
    const sent = await trySend(d.email, {
      kind: "contact",
      to: d.config.contactEmail,
      subject: `MEDLINK — طلب عرض / Demo request: ${svc}`,
      textBody: [
        "طلب جديد من نموذج الموقع medlink.website / New request from the website form",
        "",
        `الخدمة / Service: ${svc}`,
        `الاسم / Name: ${name}`,
        `الجهة / Organization: ${organization || "-"}`,
        `الهاتف / Phone: ${phone || "-"}`,
        `البريد / Email: ${email || "-"}`,
        `لغة الزائر / Visitor language: ${lang === "en" ? "English" : "العربية"}`,
        "",
        "الرسالة / Message:",
        message || "-",
        "",
        "تحقّق من هوية المرسل قبل مشاركة أي معلومات. / Verify the sender before sharing any information.",
      ].join("\n"),
    });
    return sent ? json(c, { ok: true }, 202) : json(c, { error: "EMAIL_FAILED" }, 502);
  });
}
