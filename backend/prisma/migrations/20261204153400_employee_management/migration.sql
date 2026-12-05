-- AlterTable
ALTER TABLE `employees` ADD COLUMN `date_of_joining` DATE NULL,
    ADD COLUMN `email` VARCHAR(255) NULL,
    ADD COLUMN `phone_number` VARCHAR(32) NULL;

-- CreateTable
CREATE TABLE `employee_exit_history` (
    `id` VARCHAR(191) NOT NULL,
    `employee_id` VARCHAR(191) NOT NULL,
    `exit_date` DATE NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `notes` VARCHAR(1000) NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `employee_exit_history_employee_id_exit_date_idx`(`employee_id`, `exit_date`),
    INDEX `employee_exit_history_exit_date_idx`(`exit_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `employees_email_key` ON `employees`(`email`);

-- AddForeignKey
ALTER TABLE `employee_exit_history` ADD CONSTRAINT `employee_exit_history_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
