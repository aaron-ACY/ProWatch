package com.huudan.backend.repository;

import com.huudan.backend.entity.HealthRecord;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface HealthRecordRepository extends JpaRepository<HealthRecord, Long> {

  List<HealthRecord> findByDevicePkOrderByRecordedAtDesc(Long devicePk, Pageable pageable);

  List<HealthRecord> findByUserIdOrderByRecordedAtDesc(UUID userId, Pageable pageable);

  Optional<HealthRecord> findTopByDevicePkOrderByRecordedAtDesc(Long devicePk);

  Optional<HealthRecord> findTopByUserIdOrderByRecordedAtDesc(UUID userId);

  boolean existsByDevicePkAndBootIdAndOfflineSeq(Long devicePk, Long bootId, Long offlineSeq);

  List<HealthRecord> findByDevicePkAndRecordedAtBetweenOrderByRecordedAtAsc(
      Long devicePk, Instant start, Instant end);

  List<HealthRecord> findByDevicePkAndRecordedAtBetweenOrderByRecordedAtDesc(
      Long devicePk, Instant start, Instant end);

  List<HealthRecord> findByUserIdAndRecordedAtBetweenOrderByRecordedAtAsc(
      UUID userId, Instant start, Instant end);

  List<HealthRecord> findByUserIdAndRecordedAtBetweenOrderByRecordedAtDesc(
      UUID userId, Instant start, Instant end);

  long countByDevicePkAndRecordedAtBetween(Long devicePk, Instant start, Instant end);

  long countByUserIdAndRecordedAtBetween(UUID userId, Instant start, Instant end);

  long countByDevicePk(Long devicePk);

  long countByUserId(UUID userId);
}
