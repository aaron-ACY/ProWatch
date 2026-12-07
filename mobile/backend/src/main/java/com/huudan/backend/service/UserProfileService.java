package com.huudan.backend.service;

import com.huudan.backend.dto.UserProfileDto;
import com.huudan.backend.entity.UserProfile;
import com.huudan.backend.repository.UserProfileRepository;
import java.time.LocalDate;
import java.time.Period;
import java.time.format.DateTimeParseException;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserProfileService {

  private final UserProfileRepository userProfileRepo;

  public Optional<UserProfileDto> getProfile(String userId) {
    if (userId == null || userId.isBlank()) {
      return Optional.empty();
    }
    try {
      UUID uid = UUID.fromString(userId.trim());
      return userProfileRepo.findById(uid).map(this::toDto);
    } catch (IllegalArgumentException e) {
      log.warn("Invalid userId format: {}", userId);
      return Optional.empty();
    }
  }

  @Transactional
  public UserProfileDto updateProfile(UserProfileDto dto) {
    if (dto.getUserId() == null || dto.getUserId().isBlank()) {
      throw new IllegalArgumentException("userId is required for profile update");
    }

    UUID uid;
    try {
      uid = UUID.fromString(dto.getUserId().trim());
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("Invalid userId UUID format: " + dto.getUserId());
    }

    UserProfile profile =
        userProfileRepo
            .findById(uid)
            .orElseGet(() -> {
              UserProfile newProfile = new UserProfile();
              newProfile.setId(uid);
              return newProfile;
            });

    if (dto.getFullName() != null && !dto.getFullName().isBlank()) {
      profile.setFullName(dto.getFullName().trim());
    }
    if (dto.getAvatarUrl() != null) {
      profile.setAvatarUrl(dto.getAvatarUrl());
    }
    if (dto.getGender() != null) {
      profile.setGender(dto.getGender().toLowerCase().trim());
    }
    if (dto.getDateOfBirth() != null && !dto.getDateOfBirth().isBlank()) {
      try {
        profile.setDateOfBirth(LocalDate.parse(dto.getDateOfBirth().trim()));
      } catch (DateTimeParseException e) {
        log.warn("Could not parse dateOfBirth '{}', ignoring", dto.getDateOfBirth());
      }
    }
    if (dto.getHeight() != null && dto.getHeight() > 0) {
      profile.setHeight(Math.round(dto.getHeight() * 10.0) / 10.0);
    }
    if (dto.getWeight() != null && dto.getWeight() > 0) {
      profile.setWeight(Math.round(dto.getWeight() * 10.0) / 10.0);
    }
    if (dto.getNotes() != null) {
      profile.setNotes(dto.getNotes());
    }

    UserProfile saved = userProfileRepo.save(profile);
    UserProfileDto result = toDto(saved);
    log.info(
        "Updated UserProfile: ID={}, Name={}, Height={}, Weight={}, Age={}, BMI={}",
        saved.getId(),
        saved.getFullName(),
        saved.getHeight(),
        saved.getWeight(),
        result.getAge(),
        result.getBmi());
    return result;
  }

  private UserProfileDto toDto(UserProfile p) {
    Integer computedAge =
        (p.getDateOfBirth() != null)
            ? Period.between(p.getDateOfBirth(), LocalDate.now()).getYears()
            : null;
    Double computedBmi = p.getBmi();
    if (computedBmi == null
        && p.getHeight() != null
        && p.getWeight() != null
        && p.getHeight() > 0) {
      double hMeters = p.getHeight() / 100.0;
      computedBmi = Math.round((p.getWeight() / (hMeters * hMeters)) * 10.0) / 10.0;
    }
    return UserProfileDto.builder()
        .userId(p.getId() != null ? p.getId().toString() : null)
        .fullName(p.getFullName())
        .avatarUrl(p.getAvatarUrl())
        .gender(p.getGender())
        .dateOfBirth(p.getDateOfBirth() != null ? p.getDateOfBirth().toString() : null)
        .height(p.getHeight())
        .weight(p.getWeight())
        .age(computedAge)
        .notes(p.getNotes())
        .bmi(computedBmi)
        .build();
  }
}
