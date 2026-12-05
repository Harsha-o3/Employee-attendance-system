import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "../../services/notifications";
import { parseBody } from "../../utils/validation";

const router = Router();
router.use(requireAuth);

router.get("/", requirePermission("notifications:read"), async (request, response) => {
  const unreadOnly = request.query.unread === "true";
  response.json({
    data: await listNotifications(response.locals.userId, { unreadOnly })
  });
});

router.patch("/:notificationId/read", requirePermission("notifications:manage"), async (request, response) => {
  const notificationId = parseBody(z.string().min(1), request.params.notificationId);
  response.json({ data: await markNotificationRead(notificationId, response.locals.userId) });
});

router.patch("/read-all", requirePermission("notifications:manage"), async (_request, response) => {
  response.json({ data: { readCount: await markAllNotificationsRead(response.locals.userId) } });
});

export default router;
