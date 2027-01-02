import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getServerSession } from "@/modules/auth/session";
import { DeskScanner } from "@/components/desk/DeskScanner";

export const metadata = {
  title: "Registration Desk | NavaSrushti'27",
};

const ALLOWED: readonly UserRole[] = [
  UserRole.VOLUNTEER,
  UserRole.ORGANISER,
  UserRole.SUPER_ADMIN,
];

export default async function DeskPage() {
  const session = await getServerSession();
  if (!session || !ALLOWED.includes(session.role)) {
    redirect("/desk/login");
  }
  return <DeskScanner roleLabel={session.role} />;
}
