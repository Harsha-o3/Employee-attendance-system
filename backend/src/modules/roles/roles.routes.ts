import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";

const router = Router();
const roleInclude = {
  permissions: {
    select: {
      permission: { select: { id: true, key: true, category: true, description: true } }
    }
  },
  _count: { select: { users: true } }
} as const;

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(255).optional(),
  permissions: z.array(z.string().min(1).max(120)).max(100).default([])
});

const updateRoleSchema = createRoleSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one field to update."
);

type RoleRecord = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  _count: { users: number };
  permissions: Array<{
    permission: { id: string; key: string; category: string; description: string | null };
  }>;
};

function mapRole(role: RoleRecord) {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    userCount: role._count.users,
    permissions: role.permissions.map(({ permission }) => permission)
  };
}

router.use(requireAuth, requirePermission("roles:manage"));

router.get("/", async (_request, response) => {
  const roles = await prisma.role.findMany({
    include: roleInclude,
    orderBy: { name: "asc" }
  });
  response.json({ data: roles.map(mapRole) });
});

router.get("/permissions", async (_request, response) => {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ category: "asc" }, { key: "asc" }]
  });
  response.json({ data: permissions });
});

router.post("/", async (request, response) => {
  const body = parseBody(createRoleSchema, request.body);
  const keys = [...new Set(body.permissions)];

  const role = await prisma.$transaction(async (transaction) => {
    const permissions = await transaction.permission.findMany({
      where: { key: { in: keys } },
      select: { id: true }
    });
    if (permissions.length !== keys.length) {
      throw new HttpError(400, "UNKNOWN_PERMISSION", "One or more selected permissions do not exist.");
    }

    return transaction.role.create({
      data: {
        name: body.name,
        description: body.description,
        permissions: {
          create: permissions.map(({ id }) => ({ permission: { connect: { id } } }))
        }
      },
      include: roleInclude
    });
  });

  response.status(201).json({ data: mapRole(role) });
});

router.patch("/:roleId", async (request, response) => {
  const body = parseBody(updateRoleSchema, request.body);
  const roleId = parseBody(z.string().min(1), request.params.roleId);
  const existing = await prisma.role.findUnique({ where: { id: roleId } });
  if (!existing) {
    throw new HttpError(404, "ROLE_NOT_FOUND", "The requested role was not found.");
  }
  if (existing.name === "Super Admin") {
    throw new HttpError(403, "SYSTEM_ROLE_PROTECTED", "The Super Admin role cannot be modified.");
  }

  const updatedRole = await prisma.$transaction(async (transaction) => {
    if (body.permissions) {
      const keys = [...new Set(body.permissions)];
      const permissions = await transaction.permission.findMany({
        where: { key: { in: keys } },
        select: { id: true }
      });
      if (permissions.length !== keys.length) {
        throw new HttpError(400, "UNKNOWN_PERMISSION", "One or more selected permissions do not exist.");
      }

      await transaction.rolePermission.deleteMany({ where: { roleId: existing.id } });
      await transaction.rolePermission.createMany({
        data: permissions.map(({ id }) => ({ roleId: existing.id, permissionId: id }))
      });
    }

    return transaction.role.update({
      where: { id: existing.id },
      data: {
        ...(body.name === undefined ? {} : { name: body.name }),
        ...(body.description === undefined ? {} : { description: body.description })
      },
      include: roleInclude
    });
  });

  response.json({ data: mapRole(updatedRole) });
});

export default router;
