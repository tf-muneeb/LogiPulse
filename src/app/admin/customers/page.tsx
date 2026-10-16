import type { Metadata } from "next";
import { CustomersBoard } from "@/components/admin/people";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return <CustomersBoard />;
}
