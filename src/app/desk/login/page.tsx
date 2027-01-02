import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";
import { DeskLoginForm } from "@/components/auth/DeskLoginForm";
import { getServerSession } from "@/modules/auth/session";

export const metadata = {
  title: "Volunteer Desk Login | NavaSrushti'27",
};

export default async function DeskLoginPage() {
  const session = await getServerSession().catch(() => null);
  if (session?.role === UserRole.VOLUNTEER || session?.role === UserRole.ORGANISER) {
    redirect("/desk");
  }
  if (session?.role === UserRole.SUPER_ADMIN) {
    redirect("/admin");
  }

  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-5 py-14 sm:px-8">
        <div className="w-full">
          <DeskLoginForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
