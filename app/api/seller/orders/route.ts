// app/api/seller/orders/route.ts
import { NextRequest } from "next/server";
import { OrderStatus, Prisma } from "@prisma/client";
import { getServerSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError } from "@/lib/api-helper";

const VALID_ORDER_STATUSES = new Set<string>(Object.values(OrderStatus));

export async function GET(req: NextRequest) {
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

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 10),
    );
    const statusParam = searchParams.get("status");

    const where: Prisma.OrderWhereInput = {
      items: { some: { storeId: store.id } },
    };

    if (statusParam && VALID_ORDER_STATUSES.has(statusParam)) {
      where.status = statusParam as OrderStatus;
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { name: true } },
          items: {
            where: { storeId: store.id },
            select: { quantity: true, total: true },
          },
        },
      }),
      prisma.order.count({ where }),
    ]);

    const formattedOrders = orders.map((order) => ({
      id: order.id,
      customerName: order.user?.name || "Unknown",
      status: order.status,
      createdAt: order.createdAt.toISOString(),
      total: order.items.reduce((sum, item) => sum + Number(item.total), 0),
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    }));

    return apiSuccess({
      orders: formattedOrders,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("Fetch seller orders error:", error);
    return apiError("Failed to fetch orders", 500);
  }
}
