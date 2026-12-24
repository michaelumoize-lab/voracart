// app/api/reviews/route.ts
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError, validateBody } from "@/lib/api-helper";
import { NextRequest } from "next/server";
import { getServerSession } from "@/lib/get-session";
import { z } from "zod";
import { Prisma } from "@prisma/client";

const createReviewSchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  rating: z
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty")
    .max(150, "Title must be 150 characters or fewer"),
  body: z
    .string()
    .trim()
    .min(1, "Review body cannot be empty")
    .max(2000, "Review body must be 2000 characters or fewer"),
});

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  const validation = await validateBody(request, createReviewSchema);
  if (validation.error) return validation.error;

  const { productId, rating, title, body: reviewBody } = validation.data;

  try {
    // Check if product exists and is active
    const product = await prisma.product.findFirst({
      where: {
        id: productId,
        isActive: true,
      },
      select: {
        id: true,
        storeId: true,
        name: true,
      },
    });

    if (!product) {
      return apiError("Product not found", 404);
    }

    // Check if user has already reviewed this product
    const existingReview = await prisma.review.findUnique({
      where: {
        productId_userId: {
          productId,
          userId: session.user.id,
        },
      },
    });

    if (existingReview) {
      return apiError("You have already reviewed this product", 400);
    }

    // Check if user has purchased and received this product
    const deliveredOrder = await prisma.order.findFirst({
      where: {
        userId: session.user.id,
        status: "DELIVERED",
        items: {
          some: {
            productId,
          },
        },
      },
      select: {
        id: true,
      },
    });

    if (!deliveredOrder) {
      return apiError(
        "You can only review products you have purchased and received. Please ensure your order has been delivered.",
        403,
      );
    }

    // Create review, recalculate product rating/count, and notify store owner atomically
    const review = await prisma.$transaction(async (tx) => {
      const created = await tx.review.create({
        data: {
          productId,
          userId: session.user.id,
          rating,
          title,
          body: reviewBody,
          orderId: deliveredOrder.id,
        },
      });

      const productReviews = await tx.review.aggregate({
        where: { productId },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await tx.product.update({
        where: { id: productId },
        data: {
          rating: productReviews._avg.rating || 0,
          reviewCount: productReviews._count.rating || 0,
        },
      });

      const store = await tx.store.findUnique({
        where: { id: product.storeId },
        select: { userId: true, name: true },
      });

      if (store) {
        await tx.notification.create({
          data: {
            userId: store.userId,
            type: "NEW_REVIEW",
            message: `New ${rating}★ review for "${product.name}" in your store "${store.name}"`,
            link: `/seller/products/${productId}/edit`,
          },
        });
      }

      return created;
    });

    return apiSuccess({
      review: {
        id: review.id,
        rating: review.rating,
        title: review.title,
        body: review.body,
        createdAt: review.createdAt,
      },
      message: "Thank you for your review!",
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return apiError("You have already reviewed this product", 400);
    }
    console.error("Error creating review:", error);
    return apiError("Failed to create review", 500);
  }
}
