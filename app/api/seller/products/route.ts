// app/api/seller/products/route.ts
import { getServerSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError } from "@/lib/api-helper";

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  if (session.user.role !== "seller" && session.user.role !== "admin") {
    return apiError("Forbidden", 403);
  }

  try {
    const store = await prisma.store.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });

    if (!store) {
      return apiError("Store not found", 404);
    }

    const products = await prisma.product.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      include: {
        images: {
          orderBy: { position: "asc" },
          take: 1,
        },
      },
    });

    const serialized = products.map((product) => ({
      ...product,
      price: Number(product.price),
      offerPrice: product.offerPrice ? Number(product.offerPrice) : null,
      rating: Number(product.rating),
      image: product.images[0]?.url ?? "/placeholder-product.png",
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    }));

    return apiSuccess({ products: serialized });
  } catch (error) {
    console.error("Fetch seller products error:", error);
    return apiError("Failed to fetch products", 500);
  }
}
