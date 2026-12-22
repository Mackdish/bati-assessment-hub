import { z } from "zod";
import { sectorSchema } from "./scoring-config";

export const organisationInput = z.object({
  requestId: z.uuid(),
  name: z.string().trim().min(2, "Enter your organisation name").max(150),
  sector: sectorSchema,
  country: z.string().trim().min(2, "Enter a country").max(80),
});
export const signupInput = z
  .object({
    displayName: z.string().trim().min(2, "Enter your full name").max(150),
    email: z.email("Enter a valid email address"),
    password: z.string().min(8, "Use at least 8 characters").max(128),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
