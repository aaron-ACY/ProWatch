-- ==============================================================================
-- TỐI ƯU HÓA SCHEMA DATABASE: LƯỢC BỎ 5 CỘT KHÔNG CẦN THIẾT
-- ==============================================================================
-- Các cột được lược bỏ:
--   - public.devices    : ip_address, mac_address, is_charging, connection_mode, created_at
--   - public.profiles   : created_at
-- (Lưu ý: bảng public.activities được lược bỏ hoàn toàn tại drop_activities_table.sql)
-- ==============================================================================

-- 1. Bảng public.devices
ALTER TABLE public.devices
    DROP COLUMN IF EXISTS ip_address,
    DROP COLUMN IF EXISTS mac_address,
    DROP COLUMN IF EXISTS is_charging,
    DROP COLUMN IF EXISTS connection_mode,
    DROP COLUMN IF EXISTS created_at;

-- 2. Bảng public.profiles
ALTER TABLE public.profiles
    DROP COLUMN IF EXISTS created_at;
