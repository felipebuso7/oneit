import { SecurePartnerPage } from "@/components/field-service/secure-partner-page";
import type { Viewport } from "next";

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#062c59" };

export default function PartnerPage() {
  return <SecurePartnerPage />;
}
