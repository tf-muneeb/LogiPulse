import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersBoard } from "@/components/admin/orders-board";

export const metadata: Metadata = { title: "Orders" };

export default function Page() {
  return (
    <Suspense>
      <OrdersBoard />
    </Suspense>
  );
}
