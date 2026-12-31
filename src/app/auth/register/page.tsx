import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getServerSession } from "@/modules/auth/session";

export const metadata = {
  title: "Register | NavaSrushti'27",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const session = await getServerSession().catch(() => null);
  const defaultEvent =
    params.event === "podcast"
      ? "podcast"
      : params.event === "ideathon"
        ? "ideathon"
        : "hackathon";

  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12 sm:px-8">
        <RegisterForm
          defaultEvent={defaultEvent}
          signedInEmail={session?.email ?? null}
          reason={params.reason}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
