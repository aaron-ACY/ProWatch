package com.huudan.backend.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "health_records")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HealthRecord {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "device_pk", nullable = false)
  private Long devicePk;

  @Column(name = "user_id")
  private UUID userId;

  @Column(name = "heart_rate")
  private Integer heartRate;

  @Column(name = "spo2")
  private Integer spo2;

  @Column(name = "risk_score")
  private Double riskScore;

  @Column(name = "risk_level", length = 32)
  private String riskLevel;

  @Column(name = "boot_id", nullable = false)
  private Long bootId;

  @Column(name = "offline_seq")
  private Long offlineSeq;

  @Column(name = "recorded_at", nullable = false)
  private Instant recordedAt;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @PrePersist
  protected void onCreate() {
    Instant now = Instant.now();
    if (recordedAt == null) {
      recordedAt = now;
    }
    if (createdAt == null) {
      createdAt = now;
    }
    if (bootId == null) {
      bootId = 0L;
    }
  }
}
