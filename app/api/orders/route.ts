// app/api/orders/route.ts
import { NextRequest } from "next/server";
import { ItemStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/get-session";
import { apiSuccess, apiError, validateBody } from "@/lib/api-helper";

const orderItemSchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  quantity: z.number().int().positive("Quantity must be at least 1"),
});

const createOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1, "Order must contain at least one item"),
  shippingAddressId: z.string().min(1, "Shipping address is required"),
  paymentMethod: z.string().max(50).optional(),
  notes: z.string().max(500).nullable().optional(),
});

class InsufficientStockError extends Error {
  constructor(productName: string) {
    super(`Insufficient stock for ${productName}`);
    this.name = "InsufficientStockError";
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return apiError("Unauthorized", 401);
  }

  const validation = await validateBody(request, createOrderSchema);
  if (validation.error) return validation.error;

  const { items, shippingAddressId, paymentMethod, notes } = validation.data;

  try {
    // 1. Verify shipping address belongs to user
    const [shippingAddress, settings] = await Promise.all([
      prisma.shippingAddress.findFirst({
        where: {
          id: shippingAddressId,
          userId: session.user.id,
        },
      }),
      prisma.systemSettings.findUnique({ where: { id: 1 } }),
    ]);

    if (!shippingAddress) {
      return apiError("Invalid shipping address", 400);
    }

    // 2. Deduplicate and aggregate quantities by productId
    const productQuantities = new Map<string, number>();
    for (const item of items) {
      const current = productQuantities.get(item.productId) || 0;
      productQuantities.set(item.productId, current + item.quantity);
    }

    const uniqueProductIds = [...productQuantities.keys()];

    // 3. Fetch active products from active stores with trusted pricing and storeId
    const products = await prisma.product.findMany({
      where: {
        id: { in: uniqueProductIds },
        isActive: true,
        store: { isActive: true },
      },
      select: {
        id: true,
        name: true,
        price: true,
        offerPrice: true,
        storeId: true,
        stock: true,
      },
    });

    if (products.length !== uniqueProductIds.length) {
      return apiError("One or more products are invalid or inactive", 400);
    }

    const productMap = new Map(products.map((p) => [p.id, p]));

    // 4. Build merged order items from trusted DB pricing & storeId
    const orderItems = uniqueProductIds.map((productId) => {
      const product = productMap.get(productId)!;
      const quantity = productQuantities.get(productId)!;
      const unitPrice = Number(product.offerPrice ?? product.price);
      const total = unitPrice * quantity;

      return {
        quantity,
        unitPrice,
        total,
        storeId: product.storeId,
        status: ItemStatus.PENDING,
        product: {
          connect: { id: productId },
        },
      };
    });

    // 5. Compute subtotal, shipping, discount, and total strictly server-side
    const subtotal = orderItems.reduce((sum, item) => sum + item.total, 0);

    let shippingFee = 0;
    if (settings) {
      const threshold = settings.freeShippingThreshold
        ? Number(settings.freeShippingThreshold)
        : null;
      if (threshold && subtotal >= threshold) {
        shippingFee = 0;
      } else {
        shippingFee = Number(settings.shippingFee);
      }
    }

    const discountAmount = 0;
    const totalAmount = Math.max(0, subtotal + shippingFee - discountAmount);

    const maxOrderAmount = settings ? Number(settings.maxOrderAmount) : 0;
    if (maxOrderAmount > 0 && totalAmount > maxOrderAmount) {
      return apiError(
        `Order total exceeds maximum allowed amount of ₦${maxOrderAmount.toLocaleString()}`,
        400,
      );
    }

    // 6. Atomically reserve stock and create order in a transaction
    const order = await prisma.$transaction(async (tx) => {
      for (const [productId, totalQty] of productQuantities) {
        const updated = await tx.product.updateMany({
          where: {
            id: productId,
            isActive: true,
            stock: { gte: totalQty },
          },
          data: {
            stock: { decrement: totalQty },
          },
        });

        if (updated.count === 0) {
          const productName = productMap.get(productId)?.name ?? productId;
          throw new InsufficientStockError(productName);
        }
      }

      const newOrder = await tx.order.create({
        data: {
          userId: session.user.id,
          shippingAddressId,
          status: "PENDING",
          subtotal,
          shippingFee,
          discountAmount,
          totalAmount,
          paymentMethod: paymentMethod || null,
          notes: notes || null,
          items: {
            create: orderItems,
          },
        },
        include: {
          items: true,
        },
      });

      // Clear ordered items from user's cart
      await tx.cartItem.deleteMany({
        where: {
          userId: session.user.id,
          productId: { in: uniqueProductIds },
        },
      });

      return newOrder;
    });

    return apiSuccess(
      {
        order: {
          id: order.id,
          status: order.status,
          totalAmount: Number(order.totalAmount),
        },
        message: "Order created successfully",
      },
      201,
    );
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return apiError(error.message, 400);
    }
    console.error("Order creation error:", error);
    return apiError("Failed to create order", 500);
  }
}
