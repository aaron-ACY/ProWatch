package com.huudan.backend.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "devices")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Device {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "device_id", unique = true, nullable = false, length = 64)
  private String deviceId;

  @Column(name = "device_name", length = 100)
  private String deviceName;

  @Column(name = "user_id")
  private UUID userId;

  @Column(name = "model", length = 50)
  private String model;

  @Column(name = "firmware_version", length = 32)
  private String firmwareVersion;

  @Column(name = "battery_level")
  private Integer batteryLevel;

  @Column(name = "last_heartbeat")
  private Instant lastHeartbeat;

  @PrePersist
  protected void onCreate() {
    if (lastHeartbeat == null) {
      lastHeartbeat = Instant.now();
    }
    if (batteryLevel == null) {
      batteryLevel = 100;
    }
    if (model == null) {
      model = "XIAO-ESP32-S3";
    }
  }
}
