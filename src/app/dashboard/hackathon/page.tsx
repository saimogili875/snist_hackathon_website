import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerSession } from "@/modules/auth/session";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";
import { HackathonDashboard } from "@/components/hackathon/HackathonDashboard";

export const metadata = {
  title: "Hackathon Dashboard | NavaSrushti'27",
};

export default async function HackathonDashboardPage() {
  const session = await getServerSession();
  if (!session) redirect("/auth/login");

  const data = await getStudentDashboardBySlug("hackathon", session);
  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center bg-black px-6 text-center">
        <h1 className="font-brand text-3xl font-semibold text-[var(--gold)]">No Hackathon Team Yet</h1>
        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          Register a separate team for the 36-Hour National Hackathon to unlock this dashboard.
        </p>
        <Link href="/auth/register?event=hackathon" className="mx-auto mt-6 inline-flex rounded-sm bg-[var(--gold)] px-6 py-2.5 text-sm font-semibold text-black">
          Register for Hackathon
        </Link>
      </main>
    );
  }

  return <HackathonDashboard initial={data} />;
}
