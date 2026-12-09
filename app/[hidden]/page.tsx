import { notFound } from "next/navigation";
import AdminPage from "@/components/admin/dashboard";

/**
 * The insights page lives at a secret address instead of /admin.
 * Set ADMIN_PATH in Vercel to a few words only you would put together; only that exact address opens it,
 * and every other unknown address, /admin included, shows the normal "page not found".
 * Without ADMIN_PATH it stays at /admin, so nothing breaks before you set it.
 * The address is never written into the code or the built files, so it stays private even in a public repository.
 * It is a hiding place, not the lock: the admin passcode (ADMIN_KEY) still protects everything.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Insights", robots: { index: false, follow: false } };

const secret = () => (process.env.ADMIN_PATH ?? "").trim().replace(/^\/+|\/+$/g, "").toLowerCase() || "admin";

export default async function Hidden({ params }: { params: Promise<{ hidden: string }> }) {
  const { hidden } = await params;
  if (decodeURIComponent(hidden).toLowerCase() !== secret()) notFound();
  return <AdminPage />;
}
