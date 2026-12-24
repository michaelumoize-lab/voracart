// app/(seller)/seller/products/[id]/page.tsx
import { redirect } from "next/navigation";

export default async function SellerProductRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/seller/products/${id}/edit`);
}
