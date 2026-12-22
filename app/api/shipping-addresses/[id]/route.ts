// app/api/shipping-addresses/[id]/route.ts
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getServerSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError, validateBody } from "@/lib/api-helper";
import { z } from "zod";

export const dynamic = "force-dynamic";

const updateAddressSchema = z.object({
  fullName: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  isDefault: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  const { id } = await params;

  const validation = await validateBody(req, updateAddressSchema);
  if (validation.error) return validation.error;

  const { fullName, phone, address, city, state, pincode, isDefault } =
    validation.data;

  try {
    const existing = await prisma.shippingAddress.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!existing) return apiError("Address not found", 404);

    const updateData: Prisma.ShippingAddressUpdateInput = {};
    if (fullName !== undefined) updateData.fullName = fullName;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (city !== undefined) updateData.city = city;
    if (state !== undefined) updateData.state = state;
    if (pincode !== undefined) updateData.pincode = pincode;
    if (isDefault !== undefined) updateData.isDefault = isDefault;

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault === true) {
        await tx.shippingAddress.updateMany({
          where: { userId: session.user.id },
          data: { isDefault: false },
        });
      }

      return tx.shippingAddress.update({
        where: { id },
        data: updateData,
      });
    });

    return apiSuccess({ address: updated });
  } catch (error) {
    console.error("Update shipping address error:", error);
    return apiError("Failed to update address", 500);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) return apiError("Unauthorized", 401);

  const { id } = await params;

  try {
    const existing = await prisma.shippingAddress.findFirst({
      where: { id, userId: session.user.id },
    });

    if (!existing) return apiError("Address not found", 404);

    await prisma.$transaction(async (tx) => {
      await tx.shippingAddress.delete({ where: { id } });

      if (existing.isDefault) {
        const next = await tx.shippingAddress.findFirst({
          where: { userId: session.user.id },
          orderBy: { createdAt: "desc" },
        });

        if (next) {
          await tx.shippingAddress.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
        }
      }
    });

    return apiSuccess({ deleted: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return apiError(
        "This address is linked to existing orders and cannot be deleted.",
        400,
      );
    }
    console.error("Delete shipping address error:", error);
    return apiError("Failed to delete address", 500);
  }
}
