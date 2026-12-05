import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { newPasswordSchema } from "../../utils/password";
import { parseBody } from "../../utils/validation";

const router = Router();

const createUserSchema = z.object({
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
  fullName: z.string().trim().min(2).max(160),
  password: newPasswordSchema,
  roleIds: z.array(z.string().min(1)).min(1).max(20),
  employeeId: z.string().min(1).nullable().optional()
});

const updateRolesSchema = z.object({
  roleIds: z.array(z.string().min(1)).max(20)
});

type UserRecord = {
  id: string;
  email: string;
  fullName: string;
  status: "ACTIVE" | "INACTIVE";
  createdAt: Date;
  employee?: { id: string; employeeCode: string; fullName: string } | null;
};

function mapUser(user: UserRecord, roles: Array<{ id: string; name: string }>, includeEmployee: boolean) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    createdAt: user.createdAt,
    ...(includeEmployee ? { employee: user.employee } : {}),
    roles
  };
}

const userEmployeeSelect = {
  id: true,
  employeeCode: true,
  fullName: true
} as const;

async function userHasPermission(userId: string, permissionKey: string): Promise<boolean> {
  const assignments = await prisma.userRole.findMany({
    where: { userId },
    select: {
      role: {
        select: {
          permissions: {
            where: { permission: { key: permissionKey } },
            select: { permissionId: true }
          }
        }
      }
    }
  });
  return assignments.some(({ role }) => role.permissions.length > 0);
}

async function getRoleAssignments(userIds: string[]) {
  const assignments = await prisma.userRole.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, role: { select: { id: true, name: true } } }
  });
  const rolesByUser = new Map<string, Array<{ id: string; name: string }>>();

  for (const assignment of assignments) {
    const roles = rolesByUser.get(assignment.userId) ?? [];
    roles.push(assignment.role);
    rolesByUser.set(assignment.userId, roles);
  }

  return rolesByUser;
}

router.use(requireAuth);

router.get("/", requirePermission("users:read"), async (_request, response) => {
  const users = await prisma.user.findMany({
    include: { employee: { select: userEmployeeSelect } },
    orderBy: [{ status: "asc" }, { fullName: "asc" }]
  });
  const rolesByUser = await getRoleAssignments(users.map(({ id }) => id));
  const includeEmployee = await userHasPermission(response.locals.userId, "employees:read");
  response.json({
    data: users.map((user) => mapUser(user, rolesByUser.get(user.id) ?? [], includeEmployee))
  });
});

router.get(
  "/employee-options",
  requirePermission("users:manage"),
  requirePermission("employees:read"),
  async (_request, response) => {
    const employees = await prisma.employee.findMany({
    where: {
      OR: [
        { employmentStatus: "ACTIVE" },
        { userAccount: { isNot: null } }
      ]
    },
      select: {
        ...userEmployeeSelect,
      employmentStatus: true,
        userAccount: { select: { id: true } }
      },
      orderBy: [{ fullName: "asc" }, { employeeCode: "asc" }],
      take: 5000
    });
    response.json({
      data: employees.map(({ userAccount, ...employee }) => ({
        ...employee,
        linkedUserId: userAccount?.id ?? null
      }))
    });
  }
);

router.patch(
  "/:userId/employee",
  requirePermission("users:manage"),
  requirePermission("employees:read"),
  async (request, response) => {
    const userId = parseBody(z.string().min(1), request.params.userId);
    const body = parseBody(z.object({ employeeId: z.string().min(1).nullable() }), request.body);
    if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
      throw new HttpError(404, "USER_NOT_FOUND", "The requested user was not found.");
    }

    if (body.employeeId) {
      const employee = await prisma.employee.findUnique({
        where: { id: body.employeeId },
        select: { userAccount: { select: { id: true } } }
      });
      if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
      if (employee.userAccount && employee.userAccount.id !== userId) {
        throw new HttpError(409, "EMPLOYEE_ACCOUNT_LINKED", "This employee is already linked to another account.");
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { employeeId: body.employeeId },
      include: { employee: { select: userEmployeeSelect } }
    });
    const rolesByUser = await getRoleAssignments([userId]);
    response.json({ data: mapUser(updated, rolesByUser.get(userId) ?? [], true) });
  }
);

router.post("/", requirePermission("users:manage"), requirePermission("roles:manage"), async (request, response) => {
  const body = parseBody(createUserSchema, request.body);
  const roleIds = [...new Set(body.roleIds)];
  const roles = await prisma.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, name: true } });
  if (roles.length !== roleIds.length) {
    throw new HttpError(400, "UNKNOWN_ROLE", "One or more selected roles do not exist.");
  }
  if (body.employeeId) {
    if (!(await userHasPermission(response.locals.userId, "employees:read"))) {
      throw new HttpError(403, "FORBIDDEN", "You need employee read permission to link an account.");
    }
    const employee = await prisma.employee.findUnique({
      where: { id: body.employeeId },
      select: { userAccount: { select: { id: true } } }
    });
    if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
    if (employee.userAccount) {
      throw new HttpError(409, "EMPLOYEE_ACCOUNT_LINKED", "This employee is already linked to an account.");
    }
  }

  const passwordHash = await bcrypt.hash(body.password, 12);
  const user = await prisma.$transaction(async (transaction) => {
    const created = await transaction.user.create({
      data: {
        email: body.email,
        fullName: body.fullName,
        passwordHash,
        employeeId: body.employeeId ?? null
      }
    });
    await transaction.userRole.createMany({
      data: roleIds.map((roleId) => ({ userId: created.id, roleId }))
    });
    return created;
  });
  const rolesByUser = await getRoleAssignments([user.id]);
  const linkedUser = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    include: { employee: { select: userEmployeeSelect } }
  });
  const includeEmployee = body.employeeId
    ? true
    : await userHasPermission(response.locals.userId, "employees:read");

  response.status(201).json({ data: mapUser(linkedUser, rolesByUser.get(user.id) ?? [], includeEmployee) });
});

router.put("/:userId/roles", requirePermission("users:manage"), requirePermission("roles:manage"), async (request, response) => {
  const body = parseBody(updateRolesSchema, request.body);
  const roleIds = [...new Set(body.roleIds)];
  const userId = parseBody(z.string().min(1), request.params.userId);
  const target = await prisma.user.findUnique({
    where: { id: userId }
  });
  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "The requested user was not found.");
  }
  const currentRoles = await prisma.userRole.findMany({
    where: { userId },
    select: { role: { select: { name: true } } }
  });

  const roles = await prisma.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, name: true } });
  if (roles.length !== roleIds.length) {
    throw new HttpError(400, "UNKNOWN_ROLE", "One or more selected roles do not exist.");
  }

  const hadSuperAdmin = currentRoles.some(({ role }) => role.name === "Super Admin");
  const retainsSuperAdmin = roles.some(({ name }) => name === "Super Admin");
  if (hadSuperAdmin && !retainsSuperAdmin) {
    const activeSuperAdmins = await prisma.user.count({
      where: {
        status: "ACTIVE",
        roles: { some: { role: { name: "Super Admin" } } }
      }
    });
    if (activeSuperAdmins <= 1) {
      throw new HttpError(400, "LAST_ADMIN_PROTECTION", "The last active Super Admin cannot be removed.");
    }
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.userRole.deleteMany({ where: { userId } });
    if (roleIds.length > 0) {
      await transaction.userRole.createMany({ data: roleIds.map((roleId) => ({ userId, roleId })) });
    }
  });

  const updated = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { employee: { select: userEmployeeSelect } }
  });
  const updatedRoles = await getRoleAssignments([userId]);
  const includeEmployee = await userHasPermission(response.locals.userId, "employees:read");
  response.json({ data: mapUser(updated, updatedRoles.get(userId) ?? [], includeEmployee) });
});

export default router;
