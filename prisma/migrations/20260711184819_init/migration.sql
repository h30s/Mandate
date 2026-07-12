-- CreateEnum
CREATE TYPE "MandateState" AS ENUM ('DRAFT', 'VALIDATING', 'ARMED', 'TRIGGERED', 'PROCUREMENT_IN_PROGRESS', 'VALIDATING_DELIVERY', 'REPLACING_PROVIDER', 'ACCEPTANCE_EVALUATION', 'DOWNSTREAM_PROCUREMENT', 'COMPLETE', 'SAFE_STOP', 'PAUSED', 'REVOKED');

-- CreateTable
CREATE TABLE "policy_config" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalBudgetUsdc" DECIMAL(18,6) NOT NULL,
    "perOrderCapUsdc" DECIMAL(18,6) NOT NULL,
    "contingencyUsdc" DECIMAL(18,6) NOT NULL,
    "maxReplacementsPerCapability" INTEGER NOT NULL DEFAULT 1,
    "allowedCapabilities" TEXT[],
    "denyIfCriticalFinding" BOOLEAN NOT NULL DEFAULT true,
    "minPassingVerdicts" INTEGER NOT NULL DEFAULT 2,
    "deadlineSeconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mandate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "repoOwner" TEXT NOT NULL,
    "repoName" TEXT NOT NULL,
    "state" "MandateState" NOT NULL DEFAULT 'DRAFT',
    "totalBudgetUsdc" DECIMAL(18,6) NOT NULL,
    "perOrderCapUsdc" DECIMAL(18,6) NOT NULL,
    "contingencyUsdc" DECIMAL(18,6) NOT NULL,
    "spentUsdc" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "armedAt" TIMESTAMP(3),
    "acceptancePolicyJson" JSONB NOT NULL,
    "confirmationSentence" TEXT NOT NULL,
    "policyConfigId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mandate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_allowlist_entry" (
    "id" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "agentName" TEXT NOT NULL,
    "priceUsdc" DECIMAL(18,6) NOT NULL,
    "slaSeconds" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "verifiedLiveAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_allowlist_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trigger_event" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'github',
    "deliveryId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "action" TEXT,
    "signatureValid" BOOLEAN NOT NULL,
    "rawPayload" JSONB NOT NULL,
    "headers" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trigger_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'outbound',
    "negotiationId" TEXT,
    "orderId" TEXT,
    "serviceId" TEXT NOT NULL,
    "providerAgentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'creating',
    "priceUsdc" DECIMAL(18,6) NOT NULL,
    "isReplacementFor" TEXT,
    "createTxHash" TEXT,
    "payTxHash" TEXT,
    "deliverTxHash" TEXT,
    "rejectTxHash" TEXT,
    "clearTxHash" TEXT,
    "slaDeadline" TIMESTAMP(3),
    "payDeadline" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "deliveryId" TEXT,
    "deliverableType" TEXT,
    "deliverableSchema" JSONB,
    "deliverableText" TEXT,
    "contentHash" TEXT,
    "capStatus" TEXT,
    "schemaValidationResult" JSONB,
    "validationOutcome" TEXT NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_entry" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "entryType" TEXT NOT NULL,
    "reasonCode" TEXT,
    "refOrderId" TEXT,
    "payloadJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipt_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mandate_repoOwner_repoName_idx" ON "mandate"("repoOwner", "repoName");

-- CreateIndex
CREATE INDEX "provider_allowlist_entry_capability_active_idx" ON "provider_allowlist_entry"("capability", "active");

-- CreateIndex
CREATE UNIQUE INDEX "trigger_event_provider_deliveryId_key" ON "trigger_event"("provider", "deliveryId");

-- CreateIndex
CREATE UNIQUE INDEX "order_negotiationId_key" ON "order"("negotiationId");

-- CreateIndex
CREATE UNIQUE INDEX "order_orderId_key" ON "order"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "order_idempotencyKey_key" ON "order"("idempotencyKey");

-- CreateIndex
CREATE INDEX "order_mandateId_capability_idx" ON "order"("mandateId", "capability");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_orderId_key" ON "delivery"("orderId");

-- CreateIndex
CREATE INDEX "receipt_entry_mandateId_createdAt_idx" ON "receipt_entry"("mandateId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_entry_mandateId_sequence_key" ON "receipt_entry"("mandateId", "sequence");

-- AddForeignKey
ALTER TABLE "mandate" ADD CONSTRAINT "mandate_policyConfigId_fkey" FOREIGN KEY ("policyConfigId") REFERENCES "policy_config"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trigger_event" ADD CONSTRAINT "trigger_event_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "mandate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "mandate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_isReplacementFor_fkey" FOREIGN KEY ("isReplacementFor") REFERENCES "order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_entry" ADD CONSTRAINT "receipt_entry_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "mandate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
