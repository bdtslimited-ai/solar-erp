ALTER TABLE `User`
  MODIFY `role` ENUM('OWNER', 'ADMIN', 'SALES', 'SURVEYOR', 'DESIGNER', 'PURCHASE', 'STORE', 'INSTALLER', 'PROJECT_MANAGER', 'ACCOUNTS', 'SERVICE', 'CUSTOMER', 'STAFF') NOT NULL DEFAULT 'STAFF';

CREATE TABLE `RolePermission` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `role` ENUM('OWNER', 'ADMIN', 'SALES', 'SURVEYOR', 'DESIGNER', 'PURCHASE', 'STORE', 'INSTALLER', 'PROJECT_MANAGER', 'ACCOUNTS', 'SERVICE', 'CUSTOMER', 'STAFF') NOT NULL,
  `module` VARCHAR(191) NOT NULL,
  `action` VARCHAR(191) NOT NULL,
  `granted` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `RolePermission_tenantId_role_module_action_key`(`tenantId`, `role`, `module`, `action`),
  INDEX `RolePermission_tenantId_role_idx`(`tenantId`, `role`),
  PRIMARY KEY (`id`),
  CONSTRAINT `RolePermission_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AuditLog` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NULL,
  `action` VARCHAR(191) NOT NULL,
  `module` VARCHAR(191) NOT NULL,
  `recordId` VARCHAR(191) NULL,
  `details` TEXT NULL,
  `ipAddress` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `AuditLog_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
  INDEX `AuditLog_tenantId_module_action_idx`(`tenantId`, `module`, `action`),
  PRIMARY KEY (`id`),
  CONSTRAINT `AuditLog_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
