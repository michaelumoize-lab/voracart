// app/api/seller/orders/[id]/route.ts
import { NextRequest } from "next/server";
import { ItemStatus, OrderStatus } from "@prisma/client";
import { z } from "zod";
import { getServerSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError, validateBody } from "@/lib/api-helper";

const patchItemStatusSchema = z.object({
  itemId: z.string().min(1, "Item ID is required"),
  itemStatus: z.nativeEnum(ItemStatus),
});

const putOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
});

function deriveOrderStatus(statuses: ItemStatus[]): OrderStatus {
  if (statuses.length === 0) return OrderStatus.PENDING;
  if (statuses.every((s) => s === ItemStatus.DELIVERED)) {
    return OrderStatus.DELIVERED;
  }
  if (statuses.every((s) => s === ItemStatus.CANCELLED)) {
    return OrderStatus.CANCELLED;
  }
  if (statuses.every((s) => s === ItemStatus.REFUNDED)) {
    return OrderStatus.REFUNDED;
  }
  if (statuses.some((s) => s === ItemStatus.SHIPPED || s === ItemStatus.DELIVERED)) {
    return OrderStatus.SHIPPED;
  }
  if (statuses.some((s) => s === ItemStatus.CONFIRMED)) {
    return OrderStatus.CONFIRMED;
  }
  return OrderStatus.PENDING;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  const isAdmin = session.user.role === "admin";
  if (!isAdmin && session.user.role !== "seller") {
    return apiError("Forbidden", 403);
  }

  const { id: orderId } = await params;

  try {
    let storeId: string | undefined;
    if (!isAdmin) {
      const store = await prisma.store.findUnique({
        where: { userId: session.user.id },
        select: { id: true },
      });
      if (!store) return apiError("Store not found", 404);
      storeId = store.id;
    }

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        ...(storeId ? { items: { some: { storeId } } } : {}),
      },
      include: {
        user: { select: { name: true, email: true } },
        items: {
          where: storeId ? { storeId } : undefined,
          include: {
            product: {
              select: {
                name: true,
                images: { orderBy: { position: "asc" }, take: 1, select: { url: true } },
              },
            },
          },
        },
      },
    });

    if (!order) {
      return apiError("Order not found", 404);
    }

    const items = order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.product.name,
      quantity: item.quantity,
      price: Number(item.unitPrice),
      subtotal: Number(item.total),
      image: item.product.images[0]?.url || "/placeholder-product.png",
      itemStatus: item.status,
    }));

    const storeTotal = items.reduce((sum, item) => sum + item.subtotal, 0);

    return apiSuccess({
      order: {
        id: order.id,
        customerName: order.user?.name || "Unknown",
        ...(isAdmin ? { customerEmail: order.user?.email } : {}),
        status: order.status,
        createdAt: order.createdAt.toISOString(),
        total: isAdmin ? Number(order.totalAmount) : storeTotal,
        items,
      },
    });
  } catch (error) {
    console.error("Fetch seller order detail error:", error);
    return apiError("Failed to load order", 500);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  const isAdmin = session.user.role === "admin";
  if (!isAdmin && session.user.role !== "seller") {
    return apiError("Forbidden", 403);
  }

  const validation = await validateBody(req, patchItemStatusSchema);
  if (validation.error) return validation.error;

  const { id: orderId } = await params;
  const { itemId, itemStatus } = validation.data;

  try {
    let storeId: string | undefined;
    if (!isAdmin) {
      const store = await prisma.store.findUnique({
        where: { userId: session.user.id },
        select: { id: true },
      });
      if (!store) return apiError("Store not found", 404);
      storeId = store.id;
    }

    const existingItem = await prisma.orderItem.findFirst({
      where: {
        id: itemId,
        orderId,
        ...(storeId ? { storeId } : {}),
      },
      include: {
        order: { select: { id: true, userId: true } },
        product: { select: { name: true } },
      },
    });

    if (!existingItem) {
      return apiError("Order item not found or unauthorized", 404);
    }

    const updatedOrderStatus = await prisma.$transaction(async (tx) => {
      await tx.orderItem.update({
        where: { id: itemId },
        data: { status: itemStatus },
      });

      const allItems = await tx.orderItem.findMany({
        where: { orderId },
        select: { status: true },
      });

      const nextOrderStatus = deriveOrderStatus(allItems.map((i) => i.status));

      await tx.order.update({
        where: { id: orderId },
        data: { status: nextOrderStatus },
      });

      await tx.notification.create({
        data: {
          userId: existingItem.order.userId,
          type: "ORDER_STATUS_UPDATED",
          message: `Item "${existingItem.product.name}" in order #${orderId.slice(-8)} is now ${itemStatus}.`,
          link: `/my-orders/${orderId}`,
        },
      });

      return nextOrderStatus;
    });

    return apiSuccess({
      itemId,
      itemStatus,
      orderStatus: updatedOrderStatus,
      message: "Item status updated",
    });
  } catch (error) {
    console.error("Update order item status error:", error);
    return apiError("Failed to update item status", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);
  if (session.user.role !== "admin") {
    return apiError("Only admins can update overall order status", 403);
  }

  const validation = await validateBody(req, putOrderStatusSchema);
  if (validation.error) return validation.error;

  const { id: orderId } = await params;
  const { status } = validation.data;

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true },
    });

    if (!order) return apiError("Order not found", 404);

    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: { status },
      });

      await tx.notification.create({
        data: {
          userId: order.userId,
          type: "ORDER_STATUS_UPDATED",
          message: `Your order #${orderId.slice(-8)} status was updated to ${status}.`,
          link: `/my-orders/${orderId}`,
        },
      });
    });

    return apiSuccess({ status, message: "Order status updated" });
  } catch (error) {
    console.error("Update order status error:", error);
    return apiError("Failed to update order status", 500);
  }
}
