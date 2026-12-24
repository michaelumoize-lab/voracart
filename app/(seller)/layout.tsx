// app/(seller)/layout.tsx
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/get-session";
import SellerSidebar from "@/components/Seller/SellerSidebar";

export default async function SellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/auth/sign-in?redirect=/seller");
  }

  if (session.user.role !== "seller" && session.user.role !== "admin") {
    redirect("/unauthorized");
  }

  return (
    <div className="flex min-h-screen">
      <SellerSidebar />
      <main className="flex-1 p-6 md:p-8 ml-0 md:ml-64">{children}</main>
    </div>
  );
}
