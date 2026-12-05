import { prisma } from "../config/database";
import { HttpError } from "../utils/http-error";

const notificationFields = {
  id: true,
  type: true,
  severity: true,
  title: true,
  message: true,
  employeeId: true,
  createdAt: true
} as const;

export async function listNotifications(userId: string, options: { employeeId?: string; unreadOnly?: boolean } = {}) {
  const notifications = await prisma.automationNotification.findMany({
    where: {
      ...(options.employeeId ? { employeeId: options.employeeId } : {}),
      ...(options.unreadOnly ? { reads: { none: { userId } } } : {})
    },
    select: {
      ...notificationFields,
      reads: { where: { userId }, select: { readAt: true } }
    },
    orderBy: [{ createdAt: "desc" }],
    take: 200
  });
  return notifications.map(({ reads, ...notification }) => ({
    ...notification,
    isRead: reads.length > 0
  }));
}

export async function markNotificationRead(
  notificationId: string,
  userId: string,
  employeeId?: string
) {
  const notification = await prisma.automationNotification.findFirst({
    where: {
      id: notificationId,
      ...(employeeId ? { employeeId } : {})
    },
    select: { id: true }
  });
  if (!notification) throw new HttpError(404, "NOTIFICATION_NOT_FOUND", "The notification was not found.");

  const read = await prisma.notificationRead.upsert({
    where: { notificationId_userId: { notificationId, userId } },
    update: { readAt: new Date() },
    create: { notificationId, userId }
  });
  return { id: notification.id, isRead: true, readAt: read.readAt };
}

export async function markAllNotificationsRead(userId: string, employeeId?: string) {
  const unread = await prisma.automationNotification.findMany({
    where: {
      ...(employeeId ? { employeeId } : {}),
      reads: { none: { userId } }
    },
    select: { id: true }
  });
  if (unread.length === 0) return 0;

  const result = await prisma.notificationRead.createMany({
    data: unread.map(({ id }) => ({ notificationId: id, userId })),
    skipDuplicates: true
  });
  return result.count;
}
