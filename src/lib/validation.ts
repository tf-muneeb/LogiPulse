import { z } from "zod";
import { CNIC_PATTERN, VEHICLE_YEAR_MIN, vehicleYearMax } from "./domain";

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);
const place = z.object({ address: z.string().trim().min(3).max(300), lat, lng });
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{10,16}$/, "Enter a valid phone number");

export const priorityZ = z.enum(["NORMAL", "HIGH", "URGENT"]);
export const statusZ = z.enum(["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "CANCELLED"]);

export const loginZ = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export const signupZ = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(100),
  phone,
  role: z.enum(["customer", "rider"]),
  vehicle: z.enum(["bike", "car", "van"]).optional(),
  plate: z.string().trim().max(20).optional(),
});

export const createOrderZ = z.object({
  pickup: place,
  drop: place,
  packageSize: z.enum(["S", "M", "L"]),
  weightKg: z.coerce.number().min(0.1).max(50),
  notes: z.string().trim().max(400).optional(),
  recipientName: z.string().trim().min(2, "Recipient name is too short").max(80),
  recipientPhone: phone,
  priority: priorityZ.default("NORMAL"),
});

export const quoteZ = z.object({
  pickup: z.object({ lat, lng }),
  drop: z.object({ lat, lng }),
  packageSize: z.enum(["S", "M", "L"]),
  priority: priorityZ,
});

export const nearbyZ = z.object({
  lat,
  lng,
  radius: z.coerce.number().min(0.5).max(50).default(8),
  priority: z.enum(["ALL", "NORMAL", "HIGH", "URGENT"]).default("ALL"),
  sort: z.enum(["nearest", "priority", "smart"]).default("smart"),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export const advanceZ = z.object({
  to: z.enum(["PICKED_UP", "IN_TRANSIT", "DELIVERED"]),
  otp: z.string().trim().max(6).optional(),
});

export const messageZ = z.object({ body: z.string().trim().min(1, "Message is empty").max(1000) });
export const cancelZ = z.object({ reason: z.string().trim().max(200).optional() });
export const priorityChangeZ = z.object({ priority: priorityZ });
export const uuidZ = z.string().uuid();
export const assignZ = z.object({ riderId: uuidZ });
export const locationZ = z.object({ lat, lng });
export const onlineZ = z.object({ isOnline: z.boolean() });
export const userStatusZ = z.object({ status: z.enum(["active", "suspended"]) });

export const ratingZ = z.object({
  stars: z.coerce.number().int().min(1, "Pick between 1 and 5 stars").max(5),
  comment: z.string().trim().max(400).optional(),
});

export const documentKindZ = z.enum([
  "profile_photo",
  "nic_front",
  "nic_back",
  "license_front",
  "license_back",
  "vehicle_photo",
  "vehicle_registration",
  "selfie",
]);
export const documentUploadZ = z.object({
  kind: documentKindZ,
  // A data URL the browser produces after downscaling. Format and size are re-checked server-side.
  dataUrl: z.string().min(32).max(4_000_000),
});

const cnic = z
  .string()
  .trim()
  .regex(CNIC_PATTERN, "Enter the CNIC exactly as printed: 00000-0000000-0");
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker");

/**
 * The driver profile. `driverProfileDraftZ` lets a half-finished form be saved and resumed;
 * `driverProfileZ` is what the submit-for-review step demands.
 */
export const driverProfileZ = z.object({
  legalName: z.string().trim().min(3, "Enter your full name as printed on your CNIC").max(120),
  phone,
  cnicNumber: cnic,
  licenseNumber: z.string().trim().min(4, "Enter your licence number").max(32),
  licenseExpiry: isoDate.refine((d) => new Date(`${d}T23:59:59`).getTime() > Date.now(), "Your licence has already expired"),
  vehicle: z.enum(["bike", "car", "van"]),
  vehicleMake: z.string().trim().min(2, "e.g. Honda").max(40),
  vehicleModel: z.string().trim().min(1, "e.g. CD 70").max(40),
  vehicleColor: z.string().trim().min(2, "e.g. Red").max(24),
  vehicleYear: z.coerce
    .number()
    .int()
    .min(VEHICLE_YEAR_MIN, `Vehicles older than ${VEHICLE_YEAR_MIN} aren't accepted`)
    .max(vehicleYearMax(), "That year is in the future"),
  plate: z.string().trim().min(3, "Enter the number plate").max(20),
});

/** Every field optional, and empty strings are allowed, so progress can be saved at any point. */
export const driverProfileDraftZ = driverProfileZ
  .partial()
  .extend({
    legalName: z.string().trim().max(120).optional(),
    phone: z.union([phone, z.literal("")]).optional(),
    cnicNumber: z.union([cnic, z.literal("")]).optional(),
    licenseNumber: z.string().trim().max(32).optional(),
    licenseExpiry: z.union([isoDate, z.literal("")]).optional(),
    vehicleMake: z.string().trim().max(40).optional(),
    vehicleModel: z.string().trim().max(40).optional(),
    vehicleColor: z.string().trim().max(24).optional(),
    vehicleYear: z.union([z.coerce.number().int().min(VEHICLE_YEAR_MIN).max(vehicleYearMax()), z.literal("")]).optional(),
    plate: z.string().trim().max(20).optional(),
  });

export const deviceTokenZ = z.object({
  token: z.string().trim().min(20).max(500),
  userAgent: z.string().trim().max(300).optional(),
});
export const verificationReviewZ = z.object({
  status: z.enum(["verified", "rejected"]),
  note: z.string().trim().max(300).optional(),
});

export const adminOrdersZ = z.object({
  status: z.enum(["ALL", "OPEN", "PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "CANCELLED"]).default("ALL"),
  priority: z.enum(["ALL", "NORMAL", "HIGH", "URGENT"]).default("ALL"),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const simulateZ = z.object({
  count: z.coerce.number().int().min(1).max(60),
  mix: z.object({ NORMAL: z.number().min(0), HIGH: z.number().min(0), URGENT: z.number().min(0) }),
  area: z.string().max(80).optional(),
});
