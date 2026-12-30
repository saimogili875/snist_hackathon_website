import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getServerSession } from "@/modules/auth/session";
import { getAdminReportsSummary } from "@/modules/admin/service";
import { AdminConsole } from "@/components/admin/AdminConsole";

export const metadata = {
  title: "Admin Console | NavaSrushti'27",
};

export default async function AdminPage() {
  const session = await getServerSession();
  if (!session) redirect("/admin/login");
  if (session.role === UserRole.VOLUNTEER || session.role === UserRole.ORGANISER) {
    redirect("/desk");
  }
  if (session.role !== UserRole.SUPER_ADMIN) {
    redirect("/admin/login");
  }

  const summary = await getAdminReportsSummary();
  return <AdminConsole initialSummary={summary} />;
}
