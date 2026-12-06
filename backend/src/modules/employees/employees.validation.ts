import { z } from "zod";

const genderSchema = z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_DISCLOSE"]);
const categorySchema = z.enum(["ON_ROLE", "OFF_ROLE"]);
const employmentStatusSchema = z.enum(["ACTIVE", "INACTIVE", "EXITED"]);
const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid date.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));
const optionalEmailSchema = z.union([
  z.string().trim().email().max(255),
  z.literal("")
]).optional().transform((value) => value ? value.toLowerCase() : null);
const optionalPhoneSchema = z.string().trim().max(32).nullable().optional()
  .transform((value) => value || null);
const optionalTextSchema = (max: number) => z.string().trim().max(max).nullable().optional()
  .transform((value) => value || null);
const optionalDepartmentSchema = z.string().min(1).nullable().optional()
  .transform((value) => value || null);

export const createEmployeeSchema = z.object({
  employeeCode: z.string().trim().min(1).max(64),
  fullName: z.string().trim().min(2).max(160),
  email: optionalEmailSchema,
  phoneNumber: optionalPhoneSchema,
  gender: genderSchema,
  age: optionalTextSchema(20),
  qualification: optionalTextSchema(255),
  experience: optionalTextSchema(80),
  passOutYear: optionalTextSchema(20),
  location: optionalTextSchema(160),
  designation: optionalTextSchema(100),
  section: optionalTextSchema(120),
  employmentCategory: categorySchema,
  dateOfJoining: dateSchema,
  contractEndDate: z.union([dateSchema, z.literal("")]).optional().transform((value) =>
    value === undefined ? undefined : value === "" ? null : value
  ),
  departmentId: optionalDepartmentSchema
});

export const updateEmployeeSchema = createEmployeeSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one field to update."
);

export const listQuerySchema = z.object({
  search: z.string().trim().max(100).default(""),
  category: categorySchema.optional(),
  status: employmentStatusSchema.optional(),
  gender: genderSchema.optional(),
  departmentId: z.string().trim().min(1).max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
});

export const exitHistoryQuerySchema = z.object({
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
});

export const updateStatusSchema = z.object({
  employmentStatus: employmentStatusSchema,
  exitDate: dateSchema.optional(),
  exitReason: z.string().trim().min(2).max(255).optional(),
  exitNotes: z.string().trim().max(1000).nullable().optional()
}).superRefine((value, context) => {
  if (value.employmentStatus === "EXITED" && (!value.exitDate || !value.exitReason)) {
    context.addIssue({
      code: "custom",
      message: "An exit date and reason are required when marking an employee as exited.",
      path: ["exitDate"]
    });
  }
  if (value.employmentStatus !== "EXITED" && (
    value.exitDate !== undefined ||
    value.exitReason !== undefined ||
    value.exitNotes !== undefined
  )) {
    context.addIssue({
      code: "custom",
      message: "Exit details can only be supplied when marking an employee as exited.",
      path: ["employmentStatus"]
    });
  }
});
