CREATE TABLE `RequestForQuote` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `vendorId` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NOT NULL,
  `number` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL,
  `requiredBy` DATETIME(3) NULL,
  `quotedPrice` DECIMAL(12,2) NULL,
  `quoteGstPercent` DECIMAL(5,2) NULL,
  `validUntil` DATETIME(3) NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
  `notes` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `RequestForQuote_tenantId_number_key`(`tenantId`, `number`),
  INDEX `RequestForQuote_tenantId_status_idx`(`tenantId`, `status`),
  INDEX `RequestForQuote_vendorId_idx`(`vendorId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `RequestForQuote_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `RequestForQuote_vendorId_fkey` FOREIGN KEY (`vendorId`) REFERENCES `Vendor`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `RequestForQuote_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Lead` ADD COLUMN `whatsappOptIn` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `Lead` ADD COLUMN `calendarEventId` VARCHAR(191) NULL;
ALTER TABLE `Customer` ADD COLUMN `whatsappOptIn` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `Refund` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `invoiceId` VARCHAR(191) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `reason` TEXT NOT NULL,
  `method` VARCHAR(191) NOT NULL DEFAULT 'ORIGINAL_METHOD',
  `reference` VARCHAR(191) NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PROCESSED',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `Refund_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
  INDEX `Refund_invoiceId_idx`(`invoiceId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `Refund_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Refund_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `Invoice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Document` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `uploadedBy` VARCHAR(191) NULL,
  `customerId` VARCHAR(191) NULL,
  `projectId` VARCHAR(191) NULL,
  `originalName` VARCHAR(191) NOT NULL,
  `mimeType` VARCHAR(191) NOT NULL,
  `sizeBytes` INTEGER NOT NULL,
  `storageKey` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `Document_storageKey_key`(`storageKey`),
  INDEX `Document_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
  INDEX `Document_customerId_idx`(`customerId`),
  INDEX `Document_projectId_idx`(`projectId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `Document_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Document_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `Document_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Document` ADD COLUMN `driveFileId` VARCHAR(191) NULL;
ALTER TABLE `SiteSurvey` ADD COLUMN `shadeLossPercent` DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE `Installation` ADD COLUMN `checklist` JSON NULL;
