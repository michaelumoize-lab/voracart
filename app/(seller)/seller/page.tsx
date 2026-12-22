// app/(seller)/seller/page.tsx
import { getServerSession } from "@/lib/get-session";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import SellerDashboardClient from "./SellerDashboardClient";

export default async function SellerDashboardPage() {
  const session = await getServerSession();
  if (!session?.user) redirect("/auth/sign-in?redirect=/seller");

  const store = await prisma.store.findUnique({
    where: { userId: session.user.id },
  });

  if (!store) {
    redirect("/");
  }

  const storeId = store.id;

  const [
    totalProducts,
    totalOrders,
    revenueAggregate,
    pendingOrders,
    recentOrders,
    lowStockItems,
  ] = await Promise.all([
    prisma.product.count({
      where: { storeId, isActive: true },
    }),
    prisma.order.count({
      where: {
        items: { some: { storeId } },
      },
    }),
    prisma.orderItem.aggregate({
      where: {
        storeId,
        status: { notIn: ["CANCELLED", "REFUNDED"] },
        order: { status: { notIn: ["CANCELLED", "REFUNDED"] } },
      },
      _sum: { total: true },
    }),
    prisma.orderItem.count({
      where: {
        storeId,
        status: "PENDING",
      },
    }),
    prisma.order.findMany({
      where: {
        items: { some: { storeId } },
      },
      take: 5,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true, email: true } },
        items: {
          where: { storeId },
          include: { product: { select: { name: true } } },
        },
      },
    }),
    prisma.product.findMany({
      where: {
        storeId,
        stock: { lt: 10 },
      },
      select: { id: true, name: true, stock: true },
      take: 5,
    }),
  ]);

  const stats = {
    totalProducts,
    totalOrders,
    totalRevenue: Number(revenueAggregate._sum.total) || 0,
    pendingOrders,
    lowStockItems: lowStockItems.map((p) => ({
      id: p.id,
      name: p.name,
      stock: p.stock,
    })),
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      status: order.status,
      totalAmount: order.items.reduce((sum, i) => sum + Number(i.total), 0),
      createdAt: order.createdAt.toISOString(),
      customerName: order.user?.name || "Unknown",
      productName: order.items[0]?.product?.name || "N/A",
    })),
    storeName: store.name,
  };

  return <SellerDashboardClient stats={stats} />;
}
