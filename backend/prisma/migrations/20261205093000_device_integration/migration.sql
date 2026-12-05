-- CreateTable
CREATE TABLE `attendance_devices` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `manufacturer` VARCHAR(80) NOT NULL,
    `model` VARCHAR(80) NULL,
    `serial_number` VARCHAR(120) NULL,
    `host` VARCHAR(45) NULL,
    `port` SMALLINT UNSIGNED NULL,
    `adapter_type` VARCHAR(40) NOT NULL,
    `integration_key_hash` CHAR(64) NOT NULL,
    `status` ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
    `last_seen_at` DATETIME(3) NULL,
    `last_sync_at` DATETIME(3) NULL,
    `last_error` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `attendance_devices_code_key`(`code`),
    UNIQUE INDEX `attendance_devices_serial_number_key`(`serial_number`),
    INDEX `attendance_devices_status_last_seen_at_idx`(`status`, `last_seen_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `device_employee_mappings` (
    `id` VARCHAR(191) NOT NULL,
    `device_id` VARCHAR(191) NOT NULL,
    `device_user_id` VARCHAR(120) NOT NULL,
    `employee_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `device_employee_mappings_employee_id_idx`(`employee_id`),
    UNIQUE INDEX `device_employee_mappings_device_id_device_user_id_key`(`device_id`, `device_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `device_punch_logs` (
    `id` VARCHAR(191) NOT NULL,
    `device_id` VARCHAR(191) NOT NULL,
    `device_user_id` VARCHAR(120) NOT NULL,
    `employee_id` VARCHAR(191) NULL,
    `punch_key` VARCHAR(160) NOT NULL,
    `punched_at` DATETIME(3) NOT NULL,
    `direction` ENUM('IN', 'OUT', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
    `status` ENUM('PENDING', 'PROCESSED', 'DUPLICATE', 'UNMAPPED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `duplicate_of_id` VARCHAR(191) NULL,
    `raw_payload` JSON NULL,
    `error_message` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `device_punch_logs_status_punched_at_idx`(`status`, `punched_at`),
    INDEX `device_punch_logs_employee_id_punched_at_idx`(`employee_id`, `punched_at`),
    INDEX `device_punch_logs_device_id_punched_at_idx`(`device_id`, `punched_at`),
    UNIQUE INDEX `device_punch_logs_device_id_punch_key_key`(`device_id`, `punch_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `device_sync_runs` (
    `id` VARCHAR(191) NOT NULL,
    `device_id` VARCHAR(191) NOT NULL,
    `status` ENUM('RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'RUNNING',
    `received_count` INTEGER NOT NULL DEFAULT 0,
    `processed_count` INTEGER NOT NULL DEFAULT 0,
    `duplicate_count` INTEGER NOT NULL DEFAULT 0,
    `unmapped_count` INTEGER NOT NULL DEFAULT 0,
    `failed_count` INTEGER NOT NULL DEFAULT 0,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,
    `error_message` VARCHAR(255) NULL,

    INDEX `device_sync_runs_device_id_started_at_idx`(`device_id`, `started_at`),
    INDEX `device_sync_runs_status_started_at_idx`(`status`, `started_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `device_employee_mappings` ADD CONSTRAINT `device_employee_mappings_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `attendance_devices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_employee_mappings` ADD CONSTRAINT `device_employee_mappings_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_punch_logs` ADD CONSTRAINT `device_punch_logs_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `attendance_devices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_punch_logs` ADD CONSTRAINT `device_punch_logs_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_sync_runs` ADD CONSTRAINT `device_sync_runs_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `attendance_devices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
