// app/(public)/seller/[slug]/StoreClient.tsx
"use client";

import Image from "next/image";
import Link from "next/link";
import { Store, Phone, Star, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  offerPrice: number | null;
  stock: number;
  image: string;
}

interface Store {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo: string | null;
  banner: string | null;
  phone: string | null;
  rating: number;
  totalSales: number;
  createdAt: string;
  products: Product[];
  user: {
    name: string | null;
    image: string | null;
  };
}

interface StoreClientProps {
  store: Store;
}

// Simple rating display (since ProductRating might not exist)
function RatingStars({ rating }: { rating: number }) {
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating % 1 >= 0.5;
  const emptyStars = 5 - fullStars - (hasHalfStar ? 1 : 0);

  return (
    <div className="flex items-center gap-0.5">
      {[...Array(fullStars)].map((_, i) => (
        <Star
          key={`full-${i}`}
          className="h-4 w-4 fill-yellow-400 text-yellow-400"
        />
      ))}
      {hasHalfStar && (
        <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
      )}
      {[...Array(emptyStars)].map((_, i) => (
        <Star key={`empty-${i}`} className="h-4 w-4 text-muted-foreground" />
      ))}
    </div>
  );
}

export default function StoreClient({ store }: StoreClientProps) {
  const formatPrice = (value: number) => `₦${value.toLocaleString()}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Store Header */}
      <div className="relative rounded-xl overflow-hidden bg-muted/30 border border-border">
        {store.banner ? (
          <div className="relative h-48 sm:h-64 w-full">
            <Image
              src={store.banner}
              alt={store.name}
              fill
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
          </div>
        ) : (
          <div className="h-32 sm:h-48 w-full bg-gradient-to-r from-primary/20 to-primary/10" />
        )}
        <div className="relative px-6 pb-6 -mt-12 sm:-mt-16 flex flex-col sm:flex-row items-start sm:items-end gap-4">
          <div className="relative">
            <div className="h-24 w-24 sm:h-32 sm:w-32 rounded-full bg-background border-4 border-background shadow-lg overflow-hidden">
              {store.logo ? (
                <Image
                  src={store.logo}
                  alt={store.name}
                  fill
                  className="object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center bg-muted">
                  <Store className="h-12 w-12 text-muted-foreground" />
                </div>
              )}
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
              {store.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
              <div className="flex items-center gap-2">
                <RatingStars rating={store.rating} />
                <span className="text-sm text-muted-foreground">
                  {store.rating.toFixed(1)} · {store.totalSales} sales
                </span>
              </div>
              <Badge variant="secondary" className="gap-1">
                <Users className="h-3 w-3" />
                {store.user.name || "Seller"}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      {/* Main content: Sidebar + Products */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 mt-8">
        {/* Sidebar */}
        <div className="lg:col-span-1 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">About</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {store.description && (
                <p className="text-sm text-muted-foreground">
                  {store.description}
                </p>
              )}
              {store.phone && (
                <>
                  <Separator />
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{store.phone}</span>
                    </div>
                  </div>
                </>
              )}
              <Separator />
              <div className="text-xs text-muted-foreground">
                Joined {new Date(store.createdAt).toLocaleDateString()}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Products Grid */}
        <div className="lg:col-span-3">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">
              Products ({store.products.length})
            </h2>
          </div>
          {store.products.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                No products available in this store.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {store.products.map((product) => (
                <Link
                  key={product.id}
                  href={`/products/${product.id}`}
                  className="group"
                >
                  <Card className="overflow-hidden hover:shadow-md transition-shadow">
                    <div className="relative aspect-square bg-muted">
                      <Image
                        src={product.image}
                        alt={product.name}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        sizes="(max-width: 640px) 50vw, 33vw"
                      />
                      {product.offerPrice && (
                        <Badge className="absolute top-2 left-2 bg-primary">
                          Sale
                        </Badge>
                      )}
                    </div>
                    <CardContent className="p-4">
                      <h3 className="font-medium text-foreground truncate">
                        {product.name}
                      </h3>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="font-semibold">
                          {formatPrice(product.offerPrice ?? product.price)}
                        </span>
                        {product.offerPrice && (
                          <span className="text-sm text-muted-foreground line-through">
                            {formatPrice(product.price)}
                          </span>
                        )}
                      </div>
                      <Badge
                        variant={product.stock > 0 ? "outline" : "destructive"}
                        className="mt-2"
                      >
                        {product.stock > 0 ? "In stock" : "Out of stock"}
                      </Badge>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
