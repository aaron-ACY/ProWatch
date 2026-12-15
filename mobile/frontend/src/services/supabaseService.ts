import { supabase } from '../utils/supabase';

export interface HealthRecordPayload {
  userId?: string | null;
  deviceId?: string;
  heartRate?: number | null;
  spo2?: number | null;
  riskScore?: number | null;
  riskLevel?: string | null;
  steps?: number | null;
  calories?: number | null;
  activity?: string;
  bootId?: number | null;
  offlineSeq?: number | null;
  recordedAt?: string;
}

const devicePkCache: Record<string, number> = {};

function cleanUserId(uid?: string | null): string | null {
  if (!uid || uid === 'guest_user') return null;
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  return uuidRegex.test(uid) ? uid : null;
}

export const supabaseService = {
  client: supabase,

  /**
   * Kiểm tra kết nối với Supabase
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      const { error } = await supabase.from('devices').select('device_id').limit(1);
      if (error && error.code !== 'PGRST116') {
        return { success: true, message: `Kết nối thành công đến Supabase (${error.message})` };
      }
      return { success: true, message: 'Kết nối thành công đến Supabase!' };
    } catch (err: any) {
      return { success: false, message: err.message || 'Lỗi kết nối đến Supabase' };
    }
  },

  /**
   * Đồng bộ và cập nhật đầy đủ thông tin thiết bị vào bảng public.devices (đảm bảo không bị NULL các cột)
   */
  async syncDeviceStatus(device: {
    deviceId?: string;
    deviceName?: string;
    userId?: string | null;
    model?: string;
    firmwareVersion?: string;
    batteryLevel?: number;
    isOnline?: boolean;
  }) {
    try {
      let cleanUid = cleanUserId(device.userId);
      if (!cleanUid) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user?.id) {
            cleanUid = session.user.id;
          }
        } catch {}
      }

      const devId = device.deviceId || 'XIAO-ESP32S3-PROWATCH-01';
      const nowIso = new Date().toISOString();

      const payload: Record<string, any> = {
        device_id: devId,
        device_name: device.deviceName || 'ProWatch-S3 (XIAO ESP32-S3)',
        model: device.model || 'Seeed XIAO ESP32-S3',
        firmware_version: device.firmwareVersion || 'v1.5.1',
        battery_level: device.batteryLevel ?? 100,
        last_heartbeat: nowIso,
        updated_at: nowIso,
      };

      if (cleanUid) {
        payload.user_id = cleanUid;
      }

      // Cập nhật hoặc đăng ký thiết bị vào bảng public.devices qua UPSERT
      const { data, error } = await supabase
        .from('devices')
        .upsert(payload, { onConflict: 'device_id' })
        .select('id, device_id, battery_level, last_heartbeat, updated_at');

      if (error) {
        console.warn('[SUPABASE SYNC] Lỗi cập nhật bảng devices:', error.message);
        return { success: false, error };
      }

      if (Array.isArray(data) && data[0]?.id) {
        devicePkCache[devId] = Number(data[0].id);
      }

      console.log('✅ [SUPABASE SYNC] Cập nhật bảng devices thành công:', devId);
      return { success: true, data };
    } catch (err: any) {
      console.warn('[SUPABASE SYNC] Ngoại lệ khi cập nhật bảng devices:', err);
      return { success: false, error: err };
    }
  },

  async resolveDevicePk(deviceId: string, userId?: string | null): Promise<number | null> {
    if (devicePkCache[deviceId]) return devicePkCache[deviceId];
    try {
      const { data } = await supabase
        .from('devices')
        .select('id')
        .eq('device_id', deviceId)
        .maybeSingle();
      if (data?.id) {
        devicePkCache[deviceId] = Number(data.id);
        return devicePkCache[deviceId];
      }
      const res = await this.syncDeviceStatus({ deviceId, userId });
      if (res.success && Array.isArray(res.data) && res.data[0]?.id) {
        return Number(res.data[0].id);
      }
    } catch {}
    return null;
  },

  /**
   * Lưu bản ghi sức khỏe hợp nhất vào bảng health_records (nhịp tim, SpO2)
   */
  async syncHealthRecord(record: HealthRecordPayload) {
    try {
      let cleanUid = cleanUserId(record.userId);
      if (!cleanUid) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user?.id) {
            cleanUid = session.user.id;
          }
        } catch {}
      }
      if (!cleanUid) {
        console.warn('[SUPABASE SYNC] Chưa xác định được user_id hợp lệ, tạm hoãn đồng bộ health_records.');
        return {
          success: false,
          nonRetryable: false,
          error: new Error('Chưa xác định được user_id hợp lệ cho phiên đăng nhập hiện tại'),
        };
      }
      const devId = record.deviceId || 'XIAO-ESP32S3-PROWATCH-01';
      const devicePk = await this.resolveDevicePk(devId, cleanUid);
      if (!devicePk) {
        return { success: false, nonRetryable: false, error: new Error(`Không tìm thấy device_pk cho ${devId}`) };
      }

      const timeStr = record.recordedAt || new Date().toISOString();
      const seqNum =
        record.offlineSeq && record.offlineSeq > 0
          ? record.offlineSeq
          : Date.now();

      const insertPayload: Record<string, any> = {
        user_id: cleanUid,
        device_pk: devicePk,
        recorded_at: timeStr,
        boot_id: record.bootId ?? 0,
        offline_seq: seqNum,
      };

      const validHr =
        record.heartRate !== undefined &&
        record.heartRate !== null &&
        record.heartRate >= 20 &&
        record.heartRate <= 250
          ? Math.round(record.heartRate)
          : undefined;
      const validSpo2 =
        record.spo2 !== undefined &&
        record.spo2 !== null &&
        record.spo2 >= 50 &&
        record.spo2 <= 100
          ? Math.round(record.spo2)
          : undefined;

      if (validHr !== undefined) insertPayload.heart_rate = validHr;
      if (validSpo2 !== undefined) insertPayload.spo2 = validSpo2;

      if (
        record.riskScore !== undefined &&
        record.riskScore !== null &&
        !isNaN(Number(record.riskScore))
      ) {
        const clampedRisk = Math.max(0, Math.min(1, Number(record.riskScore)));
        insertPayload.risk_score = Math.round(clampedRisk * 100) / 100;
      }
      if (record.riskLevel && ['Low', 'Medium', 'High'].includes(record.riskLevel)) {
        insertPayload.risk_level = record.riskLevel;
      }

      if (insertPayload.heart_rate === undefined && insertPayload.spo2 === undefined) {
        console.warn('[SUPABASE SYNC] Bỏ qua bản ghi không có heart_rate/spo2 hợp lệ:', record);
        return {
          success: false,
          nonRetryable: true,
          error: new Error('Giá trị heart_rate và spo2 nằm ngoài phạm vi hợp lệ'),
        };
      }

      const { data, error } = await supabase
        .from('health_records')
        .insert([insertPayload]);

      if (error) {
        if (error.code === '23505') {
          console.log(`⏩ [SUPABASE SYNC] Bỏ qua Seq #${seqNum} vì đã được lưu trước đó.`);
          return { success: true, deduplicated: true };
        }
        const nonRetryableCodes = new Set(['23514', '22P02', '23502', '23503']);
        const isNonRetryable = Boolean(error.code && nonRetryableCodes.has(error.code));
        console.warn('[SUPABASE SYNC] Lỗi lưu health_records:', error.code, error.message);
        return { success: false, nonRetryable: isNonRetryable, error };
      }

      console.log(`☁️ [SUPABASE SYNC] Đã lưu bản ghi sức khỏe (BPM: ${validHr ?? '-'}, SpO2: ${validSpo2 ?? '-'}%) lên bảng health_records!`);
      return { success: true, data };
    } catch (err: any) {
      console.warn('[SUPABASE SYNC] Ngoại lệ khi lưu health_records:', err);
      return { success: false, error: err };
    }
  },

  /**
   * Đồng bộ toàn diện một lần đo (Heart Rate, SpO2) lên Supabase
   */
  async syncMeasurement(data: {
    bpm?: number;
    spo2?: number;
    steps?: number;
    calories?: number;
    recordedAt?: string;
    userId?: string | null;
    deviceId?: string;
    offlineSeq?: number;
    activity?: string;
    riskScore?: number | null;
    riskLevel?: string | null;
  }) {
    return this.syncHealthRecord({
      userId: data.userId,
      deviceId: data.deviceId,
      heartRate: data.bpm,
      spo2: data.spo2,
      steps: data.steps,
      calories: data.calories,
      offlineSeq: data.offlineSeq,
      recordedAt: data.recordedAt,
      activity: data.activity || undefined,
      riskScore: data.riskScore,
      riskLevel: data.riskLevel,
    });
  },

  /**
   * Lưu nhanh bản ghi nhịp tim riêng lẻ vào health_records
   */
  async syncHeartRateRecord(
    bpm: number,
    activity?: string,
    recordedAt?: string,
    userId?: string | null,
    offlineSeq?: number,
    deviceId = 'XIAO-ESP32S3-PROWATCH-01'
  ) {
    return this.syncHealthRecord({
      userId,
      deviceId,
      heartRate: bpm,
      activity,
      offlineSeq,
      recordedAt,
    });
  },

  /**
   * Lưu nhanh bản ghi SpO2 riêng lẻ vào health_records
   */
  async syncSpO2Record(
    percentage: number,
    recordedAt?: string,
    userId?: string | null,
    offlineSeq?: number,
    deviceId = 'XIAO-ESP32S3-PROWATCH-01'
  ) {
    return this.syncHealthRecord({
      userId,
      deviceId,
      spo2: percentage,
      offlineSeq,
      recordedAt,
    });
  },

  /**
   * Lấy lịch sử đo sức khỏe từ bảng health_records theo đúng tài khoản người dùng
   */
  async getHealthHistory(limit = 20, userId?: string | null) {
    try {
      let uid = cleanUserId(userId);
      if (!uid) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user?.id) uid = session.user.id;
        } catch {}
      }

      // BẢO VỆ DỮ LIỆU NGHIÊM NGẶT: Không có userId hợp lệ thì tuyệt đối không trả về dữ liệu của người khác
      if (!uid) {
        return { success: true, data: [], error: null };
      }

      const { data, error } = await supabase
        .from('health_records')
        .select('*')
        .eq('user_id', uid)
        .order('recorded_at', { ascending: false })
        .limit(limit);

      return { success: !error, data: data || [], error };
    } catch (err: any) {
      return { success: false, data: [], error: err };
    }
  },
};
