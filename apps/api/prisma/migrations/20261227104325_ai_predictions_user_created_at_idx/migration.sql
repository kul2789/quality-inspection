-- CreateIndex
CREATE INDEX "ai_predictions_created_by_created_at_idx" ON "ai_predictions"("created_by", "created_at" DESC);
