import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../src/config/database";
import { defaultRoles, permissionCatalog } from "../src/modules/roles/permission-catalog";
import { newPasswordSchema } from "../src/utils/password";

async function seedAccessControl(): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    for (const permission of permissionCatalog) {
      await transaction.permission.upsert({
        where: { key: permission.key },
        update: { category: permission.category, description: permission.description },
        create: permission
      });
    }

    for (const roleDefinition of defaultRoles) {
      const role = await transaction.role.upsert({
        where: { name: roleDefinition.name },
        update: { description: roleDefinition.description, isSystem: true },
        create: {
          name: roleDefinition.name,
          description: roleDefinition.description,
          isSystem: true
        }
      });

      const permissions = await transaction.permission.findMany({
        where: { key: { in: [...roleDefinition.permissions] } },
        select: { id: true }
      });

      if (permissions.length > 0) {
        await transaction.rolePermission.createMany({
          data: permissions.map(({ id }) => ({ roleId: role.id, permissionId: id })),
          skipDuplicates: true
        });
      }
    }
  });
}

async function seedBootstrapAdmin(): Promise<void> {
  const emailValue = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const passwordValue = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!emailValue && !passwordValue) {
    console.info("No bootstrap admin configured; seeded roles and permissions only.");
    return;
  }
  if (!emailValue || !passwordValue) {
    throw new Error("Set both BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD to create the initial admin.");
  }

  const { email, password } = z.object({
    email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
    password: newPasswordSchema
  }).parse({ email: emailValue, password: passwordValue });

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "Super Admin" } });
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        fullName: "System Administrator",
        passwordHash: await bcrypt.hash(password, 12)
      }
    });
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(password, 12) }
    });
  }

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: adminRole.id } },
    update: {},
    create: { userId: user.id, roleId: adminRole.id }
  });

  console.info(`Bootstrap administrator is ready: ${email}`);
}

async function main(): Promise<void> {
  await seedAccessControl();
  await prisma.leaveType.createMany({
    data: [
      { name: "Casual Leave", code: "CL", annualAllowance: 12, carryForwardLimit: 0, isPaid: true },
      { name: "Sick Leave", code: "SL", annualAllowance: 12, carryForwardLimit: 0, isPaid: true },
      { name: "Earned Leave", code: "EL", annualAllowance: 18, carryForwardLimit: 45, isPaid: true }
    ],
    skipDuplicates: true
  });
  await seedBootstrapAdmin();
}

main()
  .catch((error: unknown) => {
    console.error("Database seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
