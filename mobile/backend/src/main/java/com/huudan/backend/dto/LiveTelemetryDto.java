package com.huudan.backend.dto;

import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LiveTelemetryDto {
  private String deviceId;
  private Integer heartRate;
  private Integer spo2;
  private Integer steps;
  private Integer calories;
  private String activity;
  private Double accelX;
  private Double accelY;
  private Double accelZ;
  private Double riskScore;
  private String riskLevel;
  private Integer battery;
  private Boolean isOnline;
  private Instant timestamp;
}
