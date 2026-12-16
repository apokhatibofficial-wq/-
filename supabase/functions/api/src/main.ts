// Builds the whole API (used by index.ts in production and by the tests).
import { createApp } from "./app.ts";
import type { AppDeps } from "./http.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { clinicRoutes } from "./routes/clinics.ts";
import { clinicPanelRoutes, clinicRxPublicRoutes } from "./routes/clinic.ts";
import { pharmacyAdminRoutes, pharmacyPanelRoutes } from "./routes/pharmacies.ts";
import { contactRoutes } from "./routes/contact.ts";
import { hospitalBookingRoutes, publicBookingRoutes } from "./routes/bookings.ts";
import { doctorRoutes } from "./routes/doctors.ts";
import { formRoutes } from "./routes/forms.ts";
import { hospitalRoutes, publicSlugRoutes } from "./routes/hospital.ts";
import { internalRoutes } from "./routes/internal.ts";
import { scanRoutes } from "./routes/scan.ts";
import { syncRoutes } from "./routes/sync.ts";

export const modules = [authRoutes, adminRoutes, formRoutes, hospitalRoutes, publicSlugRoutes, publicBookingRoutes, hospitalBookingRoutes, scanRoutes, syncRoutes, internalRoutes, doctorRoutes, clinicRoutes, clinicPanelRoutes, clinicRxPublicRoutes, pharmacyAdminRoutes, pharmacyPanelRoutes, contactRoutes];

export function buildApp(d: AppDeps) {
  return createApp(d, modules);
}
