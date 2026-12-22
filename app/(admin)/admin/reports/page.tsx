// app/(admin)/admin/reports/page.tsx
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/get-session";

export default async function AdminReportsPage() {
  const session = await getServerSession();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/unauthorized");
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-foreground">Reports</h1>
      <p className="text-sm text-muted-foreground">
        Marketplace analytics and exportable reports are coming soon.
      </p>
    </div>
  );
}
