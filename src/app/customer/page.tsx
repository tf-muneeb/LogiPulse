import type { Metadata } from "next";
import { CustomerHome } from "@/components/customer/customer-home";

export const metadata: Metadata = { title: "Deliveries" };

export default function Page() {
  return <CustomerHome />;
}
