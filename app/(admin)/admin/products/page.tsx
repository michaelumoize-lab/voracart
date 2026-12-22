// app/(admin)/admin/products/page.tsx
import { getServerSession } from "@/lib/get-session";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import AdminProductsClient from "./AdminProductsClient";

const PAGE_SIZE = 25;

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string }>;
}) {
  const session = await getServerSession();

  if (!session?.user || session.user.role !== "admin") {
    redirect("/unauthorized");
  }

  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
  const search = params.search?.trim() || "";
  const skip = (page - 1) * PAGE_SIZE;

  const where: Prisma.ProductWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { store: { name: { contains: search, mode: "insensitive" } } },
          {
            store: {
              user: { name: { contains: search, mode: "insensitive" } },
            },
          },
        ],
      }
    : {};

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
      include: {
        store: {
          include: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        images: {
          orderBy: { position: "asc" },
          take: 1,
          select: { url: true },
        },
      },
    }),
    prisma.product.count({ where }),
  ]);

  const serializedProducts = products.map((product) => ({
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: Number(product.price),
    offerPrice: product.offerPrice ? Number(product.offerPrice) : null,
    stock: product.stock,
    category: product.category,
    rating: Number(product.rating),
    reviewCount: product.reviewCount,
    isActive: product.isActive,
    createdAt: product.createdAt.toISOString(),
    image: product.images[0]?.url || "/placeholder-product.png",
    store: {
      id: product.store.id,
      name: product.store.name,
      slug: product.store.slug,
      seller: {
        name: product.store.user?.name || "Unknown",
        email: product.store.user?.email || "",
      },
    },
  }));

  return (
    <AdminProductsClient
      products={serializedProducts}
      currentPage={page}
      totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
      totalCount={total}
      initialSearch={search}
    />
  );
}
