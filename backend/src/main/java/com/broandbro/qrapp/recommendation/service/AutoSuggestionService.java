package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.recommendation.dto.RecommendationDtos.*;
import com.broandbro.qrapp.recommendation.entity.AutoSuggestion;
import com.broandbro.qrapp.recommendation.enums.SuggestionStatus;
import com.broandbro.qrapp.recommendation.repository.AutoSuggestionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * L2 – Service for admin review of auto-generated co-occurrence suggestions.
 * Acceptance authorizes the learned candidate, subject to current purchase evidence.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AutoSuggestionService {

    private final AutoSuggestionRepository suggRepo;

    // ── Query ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<AutoSuggestionResponse> getPending() {
        return toResponseList(suggRepo.findByStatusOrderByConfidenceDesc(SuggestionStatus.PENDING));
    }

    @Transactional(readOnly = true)
    public List<AutoSuggestionResponse> getAll() {
        return toResponseList(suggRepo.findAllWithItems());
    }

    @Transactional(readOnly = true)
    public List<AutoSuggestionResponse> getAll(Long locationId) {
        return toResponseList(suggRepo.findAllWithItemsByLocation(locationId));
    }

    @Transactional(readOnly = true)
    public List<AutoSuggestionResponse> getPending(Long locationId) {
        return toResponseList(suggRepo.findByStatusAndLocation(SuggestionStatus.PENDING, locationId));
    }

    @Transactional(readOnly = true)
    public long countPending(Long locationId) {
        return suggRepo.countByStatusAndLocation(SuggestionStatus.PENDING, locationId);
    }

    @Transactional(readOnly = true)
    public long countPending() {
        return suggRepo.countByStatus(SuggestionStatus.PENDING);
    }

    // ── Review ────────────────────────────────────────────────────────────────

    @Transactional
    AutoSuggestionResponse review(Long id, String action, String actor) {
        AutoSuggestion s = suggRepo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Suggestion not found: " + id));

        SuggestionStatus newStatus = "ACCEPT".equalsIgnoreCase(action)
                ? SuggestionStatus.ACCEPTED : SuggestionStatus.REJECTED;
        s.setStatus(newStatus);
        s.setReviewedBy(actor);
        s.setReviewedAt(Instant.now());
        AutoSuggestion saved = suggRepo.save(s);


        return toResponse(saved);
    }

    @Transactional
    public AutoSuggestionResponse review(Long id, String action, String actor, Long locationId) {
        AutoSuggestion s = suggRepo.findByIdAndLocation(id, locationId)
                .orElseThrow(() -> new IllegalArgumentException("Suggestion not found: " + id));
        SuggestionStatus newStatus = "ACCEPT".equalsIgnoreCase(action)
                ? SuggestionStatus.ACCEPTED : SuggestionStatus.REJECTED;
        s.setStatus(newStatus);
        s.setReviewedBy(actor);
        s.setReviewedAt(Instant.now());
        AutoSuggestion saved = suggRepo.save(s);
        return toResponse(saved);
    }

    @Transactional
    void bulkReview(BulkReviewRequest req, String actor) {
        SuggestionStatus newStatus = "ACCEPT".equalsIgnoreCase(req.getAction())
                ? SuggestionStatus.ACCEPTED : SuggestionStatus.REJECTED;

        List<AutoSuggestion> suggestions = suggRepo.findAllById(req.getIds());
        suggestions.forEach(s -> {
            s.setStatus(newStatus);
            s.setReviewedBy(actor);
            s.setReviewedAt(Instant.now());

        });
        suggRepo.saveAll(suggestions);
    }

    @Transactional
    public void bulkReview(BulkReviewRequest req, String actor, Long locationId) {
        List<AutoSuggestion> suggestions = suggRepo.findAllByIdAndLocation(req.getIds(), locationId);
        if (suggestions.size() != req.getIds().stream().distinct().count()) {
            throw new IllegalArgumentException("One or more suggestions are outside the requested location");
        }
        SuggestionStatus newStatus = "ACCEPT".equalsIgnoreCase(req.getAction())
                ? SuggestionStatus.ACCEPTED : SuggestionStatus.REJECTED;
        suggestions.forEach(s -> {
            s.setStatus(newStatus);
            s.setReviewedBy(actor);
            s.setReviewedAt(Instant.now());
        });
        suggRepo.saveAll(suggestions);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private List<AutoSuggestionResponse> toResponseList(List<AutoSuggestion> list) {
        return list.stream().map(this::toResponse).toList();
    }

    private AutoSuggestionResponse toResponse(AutoSuggestion s) {
        return AutoSuggestionResponse.builder()
                .id(s.getId())
                .itemAId(s.getItemA().getId())
                .itemAName(s.getItemA().getName())
                .itemBId(s.getItemB().getId())
                .itemBName(s.getItemB().getName())
                .confidence(s.getConfidence())
                .coCount(s.getCoCount())
                .status(s.getStatus().name())
                .reviewedBy(s.getReviewedBy())
                .reviewedAt(s.getReviewedAt())
                .createdAt(s.getCreatedAt())
                .build();
    }
}
