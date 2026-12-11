CREATE TABLE `PurchaseOrderItem` (
  `id` VARCHAR(191) NOT NULL,
  `purchaseOrderId` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL,
  `receivedQuantity` DECIMAL(10,2) NOT NULL DEFAULT 0,
  `unitPrice` DECIMAL(12,2) NOT NULL,
  `gstPercent` DECIMAL(5,2) NOT NULL,
  `lineTotal` DECIMAL(12,2) NOT NULL,
  INDEX `PurchaseOrderItem_purchaseOrderId_idx`(`purchaseOrderId`),
  INDEX `PurchaseOrderItem_productId_idx`(`productId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `PurchaseOrderItem_purchaseOrderId_fkey` FOREIGN KEY (`purchaseOrderId`) REFERENCES `PurchaseOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `PurchaseOrderItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `GoodsReceiptItem` (
  `id` VARCHAR(191) NOT NULL,
  `goodsReceiptId` VARCHAR(191) NOT NULL,
  `purchaseOrderItemId` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL,
  INDEX `GoodsReceiptItem_goodsReceiptId_idx`(`goodsReceiptId`),
  INDEX `GoodsReceiptItem_purchaseOrderItemId_idx`(`purchaseOrderItemId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `GoodsReceiptItem_goodsReceiptId_fkey` FOREIGN KEY (`goodsReceiptId`) REFERENCES `GoodsReceipt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `GoodsReceiptItem_purchaseOrderItemId_fkey` FOREIGN KEY (`purchaseOrderItemId`) REFERENCES `PurchaseOrderItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `InventoryTransaction` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `stockId` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NULL,
  `type` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(12,2) NOT NULL,
  `quantityBefore` DECIMAL(12,2) NOT NULL,
  `quantityAfter` DECIMAL(12,2) NOT NULL,
  `reference` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `InventoryTransaction_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
  INDEX `InventoryTransaction_stockId_idx`(`stockId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `InventoryTransaction_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `InventoryTransaction_stockId_fkey` FOREIGN KEY (`stockId`) REFERENCES `InventoryStock`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AmcContract` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `customerId` VARCHAR(191) NOT NULL,
  `number` VARCHAR(191) NOT NULL,
  `startDate` DATETIME(3) NOT NULL,
  `endDate` DATETIME(3) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'ACTIVE',
  `renewalNoticeDays` INTEGER NOT NULL DEFAULT 30,
  `notes` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `AmcContract_tenantId_number_key`(`tenantId`, `number`),
  INDEX `AmcContract_tenantId_endDate_idx`(`tenantId`, `endDate`),
  INDEX `AmcContract_customerId_idx`(`customerId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `AmcContract_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `AmcContract_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `WarrantyClaim` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `customerId` VARCHAR(191) NOT NULL,
  `serialNumberId` VARCHAR(191) NULL,
  `number` VARCHAR(191) NOT NULL,
  `issue` TEXT NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'OPEN',
  `filedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolvedAt` DATETIME(3) NULL,
  `resolution` TEXT NULL,
  UNIQUE INDEX `WarrantyClaim_tenantId_number_key`(`tenantId`, `number`),
  INDEX `WarrantyClaim_tenantId_status_idx`(`tenantId`, `status`),
  PRIMARY KEY (`id`),
  CONSTRAINT `WarrantyClaim_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `WarrantyClaim_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `WarrantyClaim_serialNumberId_fkey` FOREIGN KEY (`serialNumberId`) REFERENCES `SerialNumber`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `NetMeteringApplication` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `projectId` VARCHAR(191) NOT NULL,
  `discom` VARCHAR(191) NOT NULL,
  `applicationNumber` VARCHAR(191) NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
  `submittedAt` DATETIME(3) NULL,
  `approvedAt` DATETIME(3) NULL,
  `subsidyStatus` VARCHAR(191) NOT NULL DEFAULT 'NOT_APPLIED',
  `subsidyAmount` DECIMAL(12,2) NULL,
  `notes` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `NetMeteringApplication_tenantId_status_idx`(`tenantId`, `status`),
  INDEX `NetMeteringApplication_projectId_idx`(`projectId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `NetMeteringApplication_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `NetMeteringApplication_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `BomItem` (
  `id` VARCHAR(191) NOT NULL,
  `designId` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NULL,
  `description` VARCHAR(191) NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL,
  `unitPrice` DECIMAL(12,2) NOT NULL,
  `gstPercent` DECIMAL(5,2) NOT NULL,
  INDEX `BomItem_designId_idx`(`designId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `BomItem_designId_fkey` FOREIGN KEY (`designId`) REFERENCES `SolarDesign`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `BomItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Notification` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NULL,
  `title` VARCHAR(191) NOT NULL,
  `body` VARCHAR(191) NOT NULL,
  `type` VARCHAR(191) NOT NULL,
  `scheduledAt` DATETIME(3) NULL,
  `readAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `Notification_tenantId_scheduledAt_idx`(`tenantId`, `scheduledAt`),
  INDEX `Notification_userId_readAt_idx`(`userId`, `readAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `Notification_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
