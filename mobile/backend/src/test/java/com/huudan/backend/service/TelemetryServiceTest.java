package com.huudan.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.huudan.backend.dto.HealthStatisticsDto;
import com.huudan.backend.dto.HealthSummaryDto;
import com.huudan.backend.entity.Device;
import com.huudan.backend.entity.HealthRecord;
import com.huudan.backend.repository.DeviceRepository;
import com.huudan.backend.repository.HealthRecordRepository;
import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;

@ExtendWith(MockitoExtension.class)
class TelemetryServiceTest {

  @Mock private HealthRecordRepository healthRecordRepo;

  @Mock private DeviceRepository deviceRepo;

  @Mock private DeviceService deviceService;

  @Mock private SimpMessagingTemplate messagingTemplate;

  @InjectMocks private TelemetryService telemetryService;

  private final String deviceId = "XIAO-ESP32S3-PROWATCH-01";

  @BeforeEach
  void setUp() {}

  @Test
  @DisplayName("Health Summary preserves latest biometric readings even when device is offline")
  void testGetHealthSummaryOfflinePreservesLatestValues() {
    java.util.UUID userId = java.util.UUID.randomUUID();
    Device device =
        Device.builder()
            .id(1L)
            .deviceId(deviceId)
            .lastHeartbeat(Instant.now().minusSeconds(100))
            .batteryLevel(85)
            .build();
    when(deviceRepo.findByDeviceId(deviceId)).thenReturn(Optional.of(device));

    HealthRecord hrRec =
        HealthRecord.builder()
            .id(1L)
            .devicePk(1L)
            .userId(userId)
            .heartRate(72)
            .spo2(98)
            .riskScore(0.12)
            .riskLevel("Low")
            .recordedAt(Instant.now().minusSeconds(300))
            .build();
    when(healthRecordRepo.findByUserIdOrderByRecordedAtDesc(eq(userId), any(PageRequest.class)))
        .thenReturn(List.of(hrRec));

    when(healthRecordRepo.countByUserIdAndRecordedAtBetween(eq(userId), any(), any()))
        .thenReturn(5L);
    when(healthRecordRepo.countByUserId(userId)).thenReturn(24L);

    HealthSummaryDto summary = telemetryService.getHealthSummary(deviceId, userId.toString());

    assertNotNull(summary);
    assertFalse(summary.getIsConnected());
    assertEquals(72, summary.getCurrentBpm());
    assertEquals(98, summary.getCurrentSpO2());
    assertEquals(0, summary.getSteps());
    assertEquals(0, summary.getCalories());
    assertEquals("Low", summary.getRiskLevel());
    assertEquals(0.12, summary.getRiskScore());
    assertEquals(5, summary.getTotalMeasurementsToday());
    assertEquals(24L, summary.getTotalMeasurementsTotal());
  }

  @Test
  @DisplayName("Health Statistics returns hasData=false and empty lists for fresh accounts")
  void testGetHealthStatisticsEmptyState() {
    Device device = Device.builder().id(1L).deviceId(deviceId).build();
    when(deviceRepo.findByDeviceId(deviceId)).thenReturn(Optional.of(device));
    when(healthRecordRepo.findByDevicePkAndRecordedAtBetweenOrderByRecordedAtAsc(
            eq(1L), any(), any()))
        .thenReturn(Collections.emptyList());
    when(healthRecordRepo.findByDevicePkOrderByRecordedAtDesc(eq(1L), any(PageRequest.class)))
        .thenReturn(Collections.emptyList());

    HealthStatisticsDto stats = telemetryService.getHealthStatistics(deviceId, "today");

    assertNotNull(stats);
    assertEquals("today", stats.getTimeframe());
    assertEquals("hôm nay", stats.getPeriodText());
    assertFalse(stats.getHasData());
    assertEquals(0, stats.getAvgHr());
    assertEquals(0, stats.getHrCount());
    assertEquals(0, stats.getSpo2Count());
    assertTrue(stats.getHrPoints().isEmpty());
    assertTrue(stats.getSpo2Points().isEmpty());
  }

  @Test
  @DisplayName("Health Statistics correctly computes stats and points scaled to max 150 BPM")
  void testGetHealthStatisticsWithData() {
    Instant now = Instant.now();
    Device device = Device.builder().id(1L).deviceId(deviceId).build();
    when(deviceRepo.findByDeviceId(deviceId)).thenReturn(Optional.of(device));
    HealthRecord r1 =
        HealthRecord.builder()
            .id(1L)
            .devicePk(1L)
            .heartRate(60)
            .spo2(97)
            .recordedAt(now.minusSeconds(3600))
            .build();
    HealthRecord r2 =
        HealthRecord.builder().id(2L).devicePk(1L).heartRate(90).spo2(99).recordedAt(now).build();

    when(healthRecordRepo.findByDevicePkAndRecordedAtBetweenOrderByRecordedAtAsc(
            eq(1L), any(), any()))
        .thenReturn(List.of(r1, r2));
    when(healthRecordRepo.findByDevicePkOrderByRecordedAtDesc(eq(1L), any(PageRequest.class)))
        .thenReturn(List.of(r2, r1));

    HealthStatisticsDto stats = telemetryService.getHealthStatistics(deviceId, "today");

    assertNotNull(stats);
    assertTrue(stats.getHasData());
    assertEquals(75, stats.getAvgHr());
    assertEquals(60, stats.getMinHr());
    assertEquals(90, stats.getMaxHr());
    assertEquals(90, stats.getLatestHr());
    assertEquals(2, stats.getHrCount());
    assertEquals(2, stats.getHrPoints().size());

    // Verify no "Đo chủ động" tag in history items
    stats.getHrHistory().forEach(item -> assertNull(item.getActivity()));
  }
}
