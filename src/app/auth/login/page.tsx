import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = {
  title: "Login | NavaSrushti'27",
};

const ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled. Please try again or use your password.",
  google_failed: "Google sign-in could not be completed. Use your registered email and password.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const initialError = params.error ? ERROR_MESSAGES[params.error] : undefined;

  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-14">
        <LoginForm initialError={initialError} />
      </main>
      <SiteFooter />
    </div>
  );
}
