// app/(seller)/seller/add-product/page.tsx
import { getServerSession } from "@/lib/get-session";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import AddProductForm from "./AddProductForm";

export default async function AddProductPage() {
  const session = await getServerSession();
  if (!session?.user) redirect("/auth/sign-in?redirect=/seller/add-product");

  // Check if the user has a store
  const store = await prisma.store.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });

  if (!store) {
    // No store – redirect to home or onboarding
    redirect("/");
  }

  return <AddProductForm storeId={store.id} />;
}
