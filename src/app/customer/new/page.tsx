import type { Metadata } from "next";
import { BookingForm } from "@/components/customer/booking-form";

export const metadata: Metadata = { title: "Send a parcel" };

export default function Page() {
  return <BookingForm />;
}
