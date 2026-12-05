import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { parseBody } from "../../utils/validation";

const router = Router();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  actorId: z.string().min(1).optional()
});

router.use(requireAuth, requirePermission("audit:read"));

router.get("/", async (request, response) => {
  const query = parseBody(querySchema, request.query);
  const where = query.actorId ? { actorId: query.actorId } : {};
  const [total, items] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      select: {
        id: true,
        action: true,
        resource: true,
        statusCode: true,
        createdAt: true,
        actor: { select: { id: true, email: true, fullName: true } }
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  response.json({
    data: {
      items,
      meta: { page: query.page, pageSize: query.pageSize, total }
    }
  });
});

export default router;
