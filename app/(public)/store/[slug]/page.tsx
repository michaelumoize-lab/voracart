// app/(public)/seller/[slug]/page.tsx
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import StoreClient from "./StoreClient";

export default async function StorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const store = await prisma.store.findUnique({
    where: { slug },
    include: {
      user: {
        select: {
          name: true,
          image: true,
        },
      },
      products: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        include: {
          images: {
            take: 1,
            orderBy: { position: "asc" },
          },
        },
      },
    },
  });

  if (!store || !store.isActive) {
    notFound();
  }

  // Full serialization – convert all Dates and Decimals
  const serializedStore = {
    id: store.id,
    name: store.name,
    slug: store.slug,
    description: store.description,
    logo: store.logo,
    banner: store.banner,
    phone: store.phone,
    rating: Number(store.rating),
    totalSales: store.totalSales,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
    user: {
      name: store.user.name,
      image: store.user.image,
    },
    products: store.products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: Number(p.price),
      offerPrice: p.offerPrice ? Number(p.offerPrice) : null,
      stock: p.stock,
      image: p.images[0]?.url || "/placeholder-product.png",
    })),
  };

  return <StoreClient store={serializedStore} />;
}
