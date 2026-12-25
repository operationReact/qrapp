package com.broandbro.qrapp.service;

import com.broandbro.qrapp.dto.happiness.HallOfHappinessPhotoResponse;
import com.broandbro.qrapp.entity.HallOfHappinessPhoto;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.HallOfHappinessConsentStatus;
import com.broandbro.qrapp.enums.HallOfHappinessPhotoStatus;
import com.broandbro.qrapp.enums.HallOfHappinessSourceType;
import com.broandbro.qrapp.repository.HallOfHappinessPhotoRepository;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.storage.ImageStorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reporting and blocking for photos customers share on the Wall of Happiness. */
@Service
@RequiredArgsConstructor
@Slf4j
public class HallSafetyService {
    static final Map<String, String> REASONS = Map.of(
            "INAPPROPRIATE", "It is offensive or inappropriate",
            "NO_PERMISSION", "It shows me or someone else without permission",
            "SPAM", "It is spam or misleading",
            "OTHER", "Something else");

    private final HallOfHappinessPhotoRepository photos;
    private final UserRepository users;
    private final SupportTicketService support;
    private final ImageStorageService images;
    private final JdbcTemplate jdbc;

    /** Drops photos from people this customer blocked. The shared feed stays cached for everyone. */
    public Page<HallOfHappinessPhotoResponse> withoutBlocked(Page<HallOfHappinessPhotoResponse> feed, String phone) {
        if (phone == null || feed.isEmpty()) return feed;
        Set<Long> hidden = new HashSet<>(jdbc.queryForList("""
                SELECT p.id FROM hall_of_happiness_photos p
                JOIN hall_of_happiness_blocks b ON b.blocked_user_id = p.customer_id
                JOIN users u ON u.id = b.user_id
                WHERE u.phone = ?
                """, Long.class, phone));
        if (hidden.isEmpty()) return feed;
        List<HallOfHappinessPhotoResponse> visible = feed.getContent().stream()
                .filter(photo -> !hidden.contains(photo.id())).toList();
        return new PageImpl<>(visible, feed.getPageable(), feed.getTotalElements());
    }

    @Transactional
    public void report(Long photoId, String phone, String reason) {
        String text = REASONS.get(reason == null ? "" : reason);
        if (text == null) throw new IllegalArgumentException("Choose a reason for your report.");
        User user = user(phone);
        HallOfHappinessPhoto photo = reportable(photoId, user);
        if (!support.createPhotoReport(user, photoId, locationId(photo), "Reason: " + text + "."))
            throw new IllegalArgumentException("We're still checking your earlier reports. Please try again later.");
    }

    /** Hides everything the photo's owner has shared from this customer, and tells the team. */
    @Transactional
    public void block(Long photoId, String phone) {
        User user = user(phone);
        HallOfHappinessPhoto photo = reportable(photoId, user);
        int added = jdbc.update("""
                INSERT INTO hall_of_happiness_blocks (user_id, blocked_user_id) VALUES (?, ?)
                ON CONFLICT DO NOTHING
                """, user.getId(), photo.getCustomerId());
        if (added > 0) support.createPhotoReport(user, photoId, locationId(photo),
                "The customer blocked the person who shared this photo.");
    }

    public int blockedCount(String phone) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM hall_of_happiness_blocks WHERE user_id = ?",
                Integer.class, user(phone).getId());
        return count == null ? 0 : count;
    }

    @Transactional
    public void unblockAll(String phone) {
        jdbc.update("DELETE FROM hall_of_happiness_blocks WHERE user_id = ?", user(phone).getId());
    }

    /** Account deletion: photos the customer shared come down and their files are deleted. */
    @CacheEvict(cacheNames = "hallOfHappiness", allEntries = true)
    @Transactional
    public void removeEverythingFrom(Long customerId) {
        jdbc.update("DELETE FROM wall_likes WHERE user_id = ?", customerId);
        jdbc.update("DELETE FROM wall_views WHERE user_id = ?", customerId);
        jdbc.update("UPDATE hall_of_happiness_submissions SET title = NULL WHERE customer_id = ?", customerId);
        jdbc.update("DELETE FROM hall_of_happiness_blocks WHERE user_id = ? OR blocked_user_id = ?", customerId, customerId);
        for (HallOfHappinessPhoto photo : photos.findAllByCustomerId(customerId)) {
            if (photo.getStatus() == HallOfHappinessPhotoStatus.REMOVED
                    || photo.getStatus() == HallOfHappinessPhotoStatus.WITHDRAWN) continue;
            photo.setStatus(HallOfHappinessPhotoStatus.REMOVED);
            photo.setConsentStatus(HallOfHappinessConsentStatus.REVOKED);
            photo.setConsentGrantedAt(null);
            photo.setRemovedAt(Instant.now());
            photo.setCaption(null);
            photos.save(photo);
            deleteFile(photo.getImageUrl());
            deleteFile(photo.getThumbnailUrl());
        }
    }

    private void deleteFile(String url) {
        try {
            images.deleteImageByUrl(url);
        } catch (RuntimeException ex) {
            log.warn("HALL_PHOTO_FILE_DELETE_FAILED error={}", ex.getClass().getSimpleName());
        }
    }

    private HallOfHappinessPhoto reportable(Long photoId, User user) {
        HallOfHappinessPhoto photo = photos.findById(photoId)
                .filter(p -> p.getStatus() == HallOfHappinessPhotoStatus.PUBLISHED)
                .filter(p -> p.getSourceType() == HallOfHappinessSourceType.CUSTOMER && p.getCustomerId() != null)
                .orElseThrow(() -> new IllegalArgumentException("This photo is no longer available."));
        if (photo.getCustomerId().equals(user.getId()))
            throw new IllegalArgumentException("This is your own photo. Contact support if you want it taken down.");
        return photo;
    }

    private static Long locationId(HallOfHappinessPhoto photo) {
        return photo.getLocation() == null ? null : photo.getLocation().getId();
    }

    private User user(String phone) {
        return users.findByPhone(phone).orElseThrow(() -> new AccessDeniedException("authentication_required"));
    }
}
