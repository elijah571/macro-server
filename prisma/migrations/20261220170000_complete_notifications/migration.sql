ALTER TABLE "devices" ADD COLUMN "device_name" TEXT;

ALTER TABLE "notification_preferences"
  ADD COLUMN "water_time" TEXT NOT NULL DEFAULT '10:00',
  ADD COLUMN "weight_time" TEXT NOT NULL DEFAULT '08:00';

DELETE FROM "notifications" AS duplicate
USING "notifications" AS keeper
WHERE duplicate."scheduled_for" IS NOT NULL
  AND duplicate."user_id" = keeper."user_id"
  AND duplicate."type" = keeper."type"
  AND duplicate."scheduled_for" = keeper."scheduled_for"
  AND (duplicate."created_at", duplicate."id") > (keeper."created_at", keeper."id");

CREATE UNIQUE INDEX "notifications_user_id_type_scheduled_for_key"
  ON "notifications"("user_id", "type", "scheduled_for");
