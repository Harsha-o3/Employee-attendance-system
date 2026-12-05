import { prisma } from "../src/config/database";
import { defaultRoles, permissionCatalog } from "../src/modules/roles/permission-catalog";

async function syncPermissions(): Promise<void> {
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
      await transaction.rolePermission.createMany({
        data: permissions.map(({ id }) => ({ roleId: role.id, permissionId: id })),
        skipDuplicates: true
      });
    }
  });
  console.info("Default permissions synchronized. Existing administrator credentials and leave data were not changed.");
}

syncPermissions()
  .catch((error: unknown) => {
    console.error("Permission synchronization failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
