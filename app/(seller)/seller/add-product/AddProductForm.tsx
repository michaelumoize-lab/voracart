// app/(seller)/seller/add-product/AddProductForm.tsx
"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { assets } from "@/assets/assets";
import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Zod schema
const productSchema = z
  .object({
    name: z.string().min(1, "Product name is required"),
    description: z
      .string()
      .min(10, "Description must be at least 10 characters"),
    category: z.string().min(1, "Category is required"),
    price: z.number().positive("Price must be greater than 0"),
    offerPrice: z
      .number()
      .positive("Offer price must be greater than 0")
      .optional(),
    stock: z.number().int().min(0, "Stock must be 0 or more"),
    tags: z.string().optional(),
  })
  .refine(
    (data) => data.offerPrice === undefined || data.offerPrice < data.price,
    {
      message: "Offer price must be less than the regular price",
      path: ["offerPrice"],
    },
  );

type ProductFormValues = z.infer<typeof productSchema>;

interface AddProductFormProps {
  storeId: string;
}

export default function AddProductForm({ storeId }: AddProductFormProps) {
  const router = useRouter();
  const [files, setFiles] = useState<(File | undefined)[]>([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  const [imageUrls, setImageUrls] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [loading, setLoading] = useState(false);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "Earphone",
      price: 0,
      offerPrice: undefined,
      stock: 0,
      tags: "",
    },
  });

  // Clean up blob URLs on unmount
  useEffect(() => {
    return () => {
      imageUrls.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    };
  }, [imageUrls]);

  const handleFileChange =
    (index: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const newFile = e.target.files?.[0];

      if (imageUrls[index]) {
        URL.revokeObjectURL(imageUrls[index] as string);
      }

      const updatedFiles = [...files];
      updatedFiles[index] = newFile;
      setFiles(updatedFiles);

      const updatedUrls = [...imageUrls];
      updatedUrls[index] = newFile ? URL.createObjectURL(newFile) : null;
      setImageUrls(updatedUrls);
    };

  const onSubmit = async (data: ProductFormValues) => {
    setLoading(true);

    try {
      const imageFiles = files.filter(Boolean) as File[];
      if (imageFiles.length === 0) {
        toast.error("Please add at least one product image");
        setLoading(false);
        return;
      }

      // Upload to ImageKit
      const formData = new FormData();
      imageFiles.forEach((file) => formData.append("images", file));

      const uploadRes = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!uploadRes.ok) {
        const err = (await uploadRes.json()) as { message?: string };
        throw new Error(err.message || "Image upload failed");
      }

      const uploadData = (await uploadRes.json()) as {
        success?: boolean;
        urls?: string[];
        message?: string;
      };
      if (!uploadData.success) {
        throw new Error(uploadData.message || "Image upload failed");
      }

      const imageUrlsArray = uploadData.urls || [];
      if (imageUrlsArray.length === 0) {
        toast.error("No images were uploaded");
        setLoading(false);
        return;
      }

      // Split tags
      const tagsArray = data.tags
        ? data.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      const payload = {
        name: data.name,
        description: data.description,
        category: data.category,
        price: data.price,
        offerPrice: data.offerPrice,
        stock: data.stock,
        tags: tagsArray,
        image: imageUrlsArray, // must be array
      };

      const productRes = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!productRes.ok) {
        const err = (await productRes.json()) as { message?: string };
        throw new Error(err.message || "Failed to create product");
      }

      const productData = (await productRes.json()) as {
        success?: boolean;
        message?: string;
      };
      if (!productData.success) {
        throw new Error(productData.message || "Failed to create product");
      }

      toast.success("Product added successfully!");
      router.refresh();
      form.reset();
      setFiles([undefined, undefined, undefined, undefined]);
      setImageUrls([null, null, null, null]);
    } catch (error: unknown) {
      console.error("Add product error:", error);
      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="text-2xl">Add New Product</CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Image Upload */}
            <div>
              <Label>Product Images</Label>
              <div className="flex flex-wrap items-center gap-3 mt-2">
                {[...Array(4)].map((_, index) => (
                  <label key={index} htmlFor={`image${index}`}>
                    <input
                      type="file"
                      id={`image${index}`}
                      accept="image/*"
                      hidden
                      onChange={handleFileChange(index)}
                    />
                    <Image
                      src={imageUrls[index] || assets.upload_area}
                      alt="upload"
                      width={100}
                      height={100}
                      className="max-w-24 cursor-pointer rounded border"
                    />
                  </label>
                ))}
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                Add up to 4 images (first will be the cover)
              </p>
            </div>

            {/* Name */}
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Product Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Wireless Headphones" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Description */}
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Describe your product..."
                      rows={4}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Category */}
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Price */}
            <FormField
              control={form.control}
              name="price"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Price (₦)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      {...field}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === "" ? 0 : Number(e.target.value),
                        )
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Offer Price */}
            <FormField
              control={form.control}
              name="offerPrice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Offer Price (₦)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Optional"
                      {...field}
                      value={field.value ?? ""}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                        )
                      }
                    />
                  </FormControl>
                  <FormDescription>
                    Must be less than the regular price
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Stock */}
            <FormField
              control={form.control}
              name="stock"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Stock Quantity</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min="0"
                      placeholder="0"
                      {...field}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === "" ? 0 : Number(e.target.value),
                        )
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Tags */}
            <FormField
              control={form.control}
              name="tags"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tags (comma separated)</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. electronics, wireless, premium"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>Separate tags with commas</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Adding..." : "Add Product"}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
