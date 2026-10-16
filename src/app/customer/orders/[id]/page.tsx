import type { Metadata } from "next";
import { CustomerOrder } from "@/components/customer/customer-order";

export const metadata: Metadata = { title: "Track delivery" };

export default function Page() {
  return <CustomerOrder />;
}
