BEGIN;

CREATE TYPE "glucose_time_slot" AS ENUM (
    'MORNING_FASTING',
    'AFTER_BREAKFAST',
    'AFTER_LUNCH',
    'AFTER_DINNER'
);

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "glucose_readings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "reading_date" DATE NOT NULL,
    "time_slot" "glucose_time_slot" NOT NULL,
    "glucose_value" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "glucose_readings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "glucose_readings_glucose_value_check" CHECK ("glucose_value" BETWEEN 40 AND 600),
    CONSTRAINT "glucose_readings_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
CREATE UNIQUE INDEX "glucose_readings_user_id_reading_date_time_slot_key"
    ON "glucose_readings" ("user_id", "reading_date", "time_slot");

COMMIT;
