ALTER TABLE `employees`
  ADD COLUMN `contract_end_date` DATE NULL;

ALTER TABLE `attendance_records`
  ADD COLUMN `is_locked` BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE `automation_notifications` (
  `id` VARCHAR(191) NOT NULL,
  `type` VARCHAR(40) NOT NULL,
  `severity` VARCHAR(20) NOT NULL DEFAULT 'INFO',
  `title` VARCHAR(160) NOT NULL,
  `message` VARCHAR(1000) NOT NULL,
  `employee_id` VARCHAR(191) NULL,
  `dedupe_key` VARCHAR(191) NOT NULL,
  `read_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `automation_notifications_dedupe_key_key`(`dedupe_key`),
  INDEX `automation_notifications_type_created_at_idx`(`type`, `created_at`),
  INDEX `automation_notifications_employee_id_created_at_idx`(`employee_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `attendance_month_closes` (
  `id` VARCHAR(191) NOT NULL,
  `month` DATE NOT NULL,
  `closed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `closed_by_id` VARCHAR(191) NULL,
  `record_count` INTEGER NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `attendance_month_closes_month_key`(`month`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
