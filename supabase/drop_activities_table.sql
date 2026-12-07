-- ==============================================================================
-- TỐI ƯU HÓA SCHEMA DATABASE: LƯỢC BỎ BẢNG public.activities (CHƯA SỬ DỤNG)
-- ==============================================================================
-- Bảng này tạm thời chưa sử dụng và sẽ được bổ sung lại khi phát triển
-- tính năng theo dõi vận động (MPU6050) trong tương lai.
-- ==============================================================================

-- 1. Gỡ bảng public.activities khỏi Supabase Realtime publication nếu đang bật
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'activities'
    ) THEN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.activities;
    END IF;
END $$;

-- 2. Xóa bảng public.activities (bao gồm index, policy, ràng buộc phụ thuộc)
DROP TABLE IF EXISTS public.activities CASCADE;
