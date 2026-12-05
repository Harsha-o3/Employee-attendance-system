ALTER TABLE `users`
  ADD COLUMN `employee_id` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `users_employee_id_key` ON `users`(`employee_id`);

ALTER TABLE `users`
  ADD CONSTRAINT `users_employee_id_fkey`
  FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `notification_reads` (
  `notification_id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `read_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `notification_reads_user_id_read_at_idx`(`user_id`, `read_at`),
  PRIMARY KEY (`notification_id`, `user_id`),
  CONSTRAINT `notification_reads_notification_id_fkey`
    FOREIGN KEY (`notification_id`) REFERENCES `automation_notifications`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `notification_reads_user_id_fkey`
    FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payroll_reconciliations` (
  `id` VARCHAR(191) NOT NULL,
  `month` DATE NOT NULL,
  `snapshot_hash` CHAR(64) NOT NULL,
  `record_count` INTEGER NOT NULL DEFAULT 0,
  `reconciled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reconciled_by_id` VARCHAR(191) NULL,
  UNIQUE INDEX `payroll_reconciliations_month_key`(`month`),
  INDEX `payroll_reconciliations_reconciled_by_id_reconciled_at_idx`(`reconciled_by_id`, `reconciled_at`),
  PRIMARY KEY (`id`),
  CONSTRAINT `payroll_reconciliations_reconciled_by_id_fkey`
    FOREIGN KEY (`reconciled_by_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `audit_logs` (
  `id` VARCHAR(191) NOT NULL,
  `actor_id` VARCHAR(191) NULL,
  `action` VARCHAR(180) NOT NULL,
  `resource` VARCHAR(160) NOT NULL,
  `status_code` SMALLINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `audit_logs_created_at_idx`(`created_at`),
  INDEX `audit_logs_actor_id_created_at_idx`(`actor_id`, `created_at`),
  INDEX `audit_logs_resource_created_at_idx`(`resource`, `created_at`),
  PRIMARY KEY (`id`),
  CONSTRAINT `audit_logs_actor_id_fkey`
    FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
