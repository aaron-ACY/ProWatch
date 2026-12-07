-- ==============================================================================
-- MIGRATION CHUẨN HÓA SCHEMA THEO REVIEW ERD (IDEMPOTENT CHO SUPABASE CLOUD)
-- ==============================================================================
-- Thực hiện:
--   1. public.profiles       : Bỏ email, age; chuyển bmi sang GENERATED ALWAYS STORED; thêm DELETE RLS
--   2. public.devices        : Bỏ is_online; battery_level -> SMALLINT; user_id -> ON DELETE CASCADE; tạo view devices_status
--   3. public.health_records : Chuyển FK sang device_pk BIGINT -> devices(id) ON DELETE CASCADE;
--                              thêm boot_id & created_at; thu hẹp SMALLINT & CHECK;
--                              composite UNIQUE (device_pk, boot_id, offline_seq) & index chuỗi thời gian
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. CẬP NHẬT public.profiles
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS age;

-- Chuyển bmi thành cột tự động sinh từ height (cm) và weight (kg)
ALTER TABLE public.profiles DROP COLUMN IF EXISTS bmi;
ALTER TABLE public.profiles
    ADD COLUMN bmi NUMERIC(4,1) GENERATED ALWAYS AS (
        CASE
            WHEN height IS NOT NULL AND weight IS NOT NULL AND height > 0
            THEN ROUND((weight / POWER(height / 100.0, 2))::numeric, 1)
            ELSE NULL
        END
    ) STORED;

DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
CREATE POLICY "Users can delete own profile"
    ON public.profiles FOR DELETE
    USING ((SELECT auth.uid()) = id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name);
    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. CẬP NHẬT public.devices
-- ------------------------------------------------------------------------------
ALTER TABLE public.devices
    DROP COLUMN IF EXISTS is_online;

ALTER TABLE public.devices
    ALTER COLUMN battery_level TYPE SMALLINT USING battery_level::SMALLINT;

ALTER TABLE public.devices
    DROP CONSTRAINT IF EXISTS devices_user_id_fkey;
ALTER TABLE public.devices
    ADD CONSTRAINT devices_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE OR REPLACE VIEW public.devices_status AS
SELECT
    id,
    device_id,
    user_id,
    device_name,
    model,
    firmware_version,
    battery_level,
    last_heartbeat,
    (last_heartbeat IS NOT NULL AND now() - last_heartbeat < interval '2 minutes') AS is_online,
    updated_at
FROM public.devices;

DROP POLICY IF EXISTS "Users can delete own devices" ON public.devices;
CREATE POLICY "Users can delete own devices"
    ON public.devices FOR DELETE
    USING (user_id = (SELECT auth.uid()));

-- ------------------------------------------------------------------------------
-- 3. CẬP NHẬT public.health_records
-- ------------------------------------------------------------------------------
-- Bổ sung device_pk BIGINT ánh xạ từ devices.device_id nếu chưa có
ALTER TABLE public.health_records
    ADD COLUMN IF NOT EXISTS device_pk BIGINT,
    ADD COLUMN IF NOT EXISTS boot_id BIGINT DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT timezone('utc', now()) NOT NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'health_records' AND column_name = 'device_id'
    ) THEN
        UPDATE public.health_records hr
        SET device_pk = d.id
        FROM public.devices d
        WHERE hr.device_pk IS NULL
          AND hr.device_id = d.device_id;

        -- Nếu còn bản ghi trỏ device_id cũ chưa tồn tại trong devices, trỏ về thiết bị mặc định hoặc xóa bản ghi mồ côi
        DELETE FROM public.health_records WHERE device_pk IS NULL;

        DROP INDEX IF EXISTS idx_health_records_device_time;
        DROP INDEX IF EXISTS idx_health_records_device_seq;
        ALTER TABLE public.health_records DROP CONSTRAINT IF EXISTS health_records_device_id_fkey;
        ALTER TABLE public.health_records DROP COLUMN IF EXISTS device_id;
    END IF;
END $$;

ALTER TABLE public.health_records
    ALTER COLUMN device_pk SET NOT NULL;

ALTER TABLE public.health_records
    DROP CONSTRAINT IF EXISTS health_records_device_pk_fkey;
ALTER TABLE public.health_records
    ADD CONSTRAINT health_records_device_pk_fkey
    FOREIGN KEY (device_pk) REFERENCES public.devices(id) ON DELETE CASCADE;

ALTER TABLE public.health_records
    DROP CONSTRAINT IF EXISTS health_records_heart_rate_check,
    DROP CONSTRAINT IF EXISTS health_records_spo2_check,
    DROP CONSTRAINT IF EXISTS health_records_risk_score_check,
    DROP CONSTRAINT IF EXISTS health_records_risk_level_check;

ALTER TABLE public.health_records
    ALTER COLUMN heart_rate TYPE SMALLINT USING heart_rate::SMALLINT,
    ALTER COLUMN spo2 TYPE SMALLINT USING spo2::SMALLINT;

ALTER TABLE public.health_records
    ADD CONSTRAINT health_records_heart_rate_check CHECK (heart_rate IS NULL OR (heart_rate >= 20 AND heart_rate <= 250)),
    ADD CONSTRAINT health_records_spo2_check CHECK (spo2 IS NULL OR (spo2 >= 0 AND spo2 <= 100)),
    ADD CONSTRAINT health_records_risk_score_check CHECK (risk_score IS NULL OR (risk_score >= 0.00 AND risk_score <= 1.00)),
    ADD CONSTRAINT health_records_risk_level_check CHECK (risk_level IS NULL OR risk_level IN ('Low', 'Medium', 'High'));

ALTER TABLE public.health_records
    DROP CONSTRAINT IF EXISTS uq_device_offline_seq;
ALTER TABLE public.health_records
    ADD CONSTRAINT uq_device_offline_seq UNIQUE (device_pk, boot_id, offline_seq);

CREATE INDEX IF NOT EXISTS idx_health_records_device_time
    ON public.health_records (device_pk, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_health_records_user_time
    ON public.health_records (user_id, recorded_at DESC);

DROP POLICY IF EXISTS "Users can delete own health records" ON public.health_records;
CREATE POLICY "Users can delete own health records"
    ON public.health_records FOR DELETE
    USING (user_id = (SELECT auth.uid()));

COMMIT;
