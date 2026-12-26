-- CreateEnum
CREATE TYPE "Role" AS ENUM ('QUALITY_ENGINEER', 'SUPERVISOR');

-- CreateEnum
CREATE TYPE "DefectType" AS ENUM ('SCRATCH', 'DENT', 'PAINT_ISSUE', 'MISSING_COMPONENT', 'NO_DEFECT');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('success', 'invalid_output', 'error');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batches" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "production_line" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_predictions" (
    "id" UUID NOT NULL,
    "image_ref" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" "PredictionStatus" NOT NULL,
    "parsed_defect_type" "DefectType",
    "confidence" DOUBLE PRECISION,
    "raw_response" JSONB,
    "error_message" TEXT,
    "latency_ms" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "ai_prediction_id" UUID NOT NULL,
    "ai_suggested_defect_type" "DefectType",
    "final_defect_type" "DefectType" NOT NULL,
    "was_overridden" BOOLEAN,
    "comments" VARCHAR(1000),
    "inspector_id" UUID NOT NULL,
    "inspected_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "batches_code_key" ON "batches"("code");

-- CreateIndex
CREATE UNIQUE INDEX "inspections_ai_prediction_id_key" ON "inspections"("ai_prediction_id");

-- CreateIndex
CREATE INDEX "inspections_batch_id_idx" ON "inspections"("batch_id");

-- CreateIndex
CREATE INDEX "inspections_final_defect_type_idx" ON "inspections"("final_defect_type");

-- CreateIndex
CREATE INDEX "inspections_inspected_at_idx" ON "inspections"("inspected_at" DESC);

-- AddForeignKey
ALTER TABLE "ai_predictions" ADD CONSTRAINT "ai_predictions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_ai_prediction_id_fkey" FOREIGN KEY ("ai_prediction_id") REFERENCES "ai_predictions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_inspector_id_fkey" FOREIGN KEY ("inspector_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written constraints (Prisma's schema language can't express CHECKs)
-- ---------------------------------------------------------------------------

-- Confidence, when present, is a probability.
ALTER TABLE "ai_predictions"
  ADD CONSTRAINT "ai_predictions_confidence_range"
  CHECK ("confidence" IS NULL OR ("confidence" >= 0 AND "confidence" <= 1));

-- A successful prediction always has a parsed defect type; a failed one never does.
ALTER TABLE "ai_predictions"
  ADD CONSTRAINT "ai_predictions_status_matches_defect"
  CHECK (("status" = 'success') = ("parsed_defect_type" IS NOT NULL));

-- was_overridden can never disagree with the data it summarises:
--   no AI suggestion  -> was_overridden is NULL
--   AI suggestion     -> was_overridden = (final <> suggested)
ALTER TABLE "inspections"
  ADD CONSTRAINT "inspections_override_consistent"
  CHECK (
    ("ai_suggested_defect_type" IS NULL AND "was_overridden" IS NULL)
    OR (
      "ai_suggested_defect_type" IS NOT NULL
      AND "was_overridden" = ("final_defect_type" <> "ai_suggested_defect_type")
    )
  );
