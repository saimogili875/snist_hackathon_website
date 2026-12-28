import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerSession } from "@/modules/auth/session";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";
import { IdeathonDashboard } from "@/components/ideathon/IdeathonDashboard";

export const metadata = {
  title: "Ideathon Dashboard | NavaSrushti'27",
};

export default async function IdeathonDashboardPage() {
  const session = await getServerSession();
  if (!session) redirect("/auth/login");

  const data = await getStudentDashboardBySlug("ideathon", session);
  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center bg-black px-6 text-center">
        <h1 className="font-brand text-3xl font-semibold text-[var(--gold)]">No Ideathon Team Yet</h1>
        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          Register a separate team for the Ideathon to unlock this studio.
        </p>
        <Link href="/auth/register?event=ideathon" className="mx-auto mt-6 inline-flex rounded-sm bg-[var(--gold)] px-6 py-2.5 text-sm font-semibold text-black">
          Register for Ideathon
        </Link>
      </main>
    );
  }

  return <IdeathonDashboard initial={data} />;
}
