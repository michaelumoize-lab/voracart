"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@better-auth-ui/react";

export function SessionRefresher() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const initializedRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (isPending) return;

    const currentUserId = session?.user?.id ?? null;

    if (!initializedRef.current) {
      initializedRef.current = true;
      prevUserIdRef.current = currentUserId;
      return;
    }

    if (prevUserIdRef.current !== currentUserId) {
      prevUserIdRef.current = currentUserId;
      router.refresh();
    }
  }, [session?.user?.id, isPending, router]);

  return null;
}
