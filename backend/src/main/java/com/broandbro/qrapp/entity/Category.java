package com.broandbro.qrapp.entity;

import jakarta.persistence.*;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonRawValue;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "category", uniqueConstraints = {
        @UniqueConstraint(name = "uq_category_location_name", columnNames = {"location_id", "name"})
})
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Category {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "name", nullable = false)
    private String name;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "location_id", nullable = false)
    @JsonIgnore
    private Location location;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "is_deleted", nullable = false)
    private Boolean isDeleted = false;

    @Column(name = "category_type", nullable = false, length = 32)
    private String categoryType = "MENU";

    /** Optional premium food-photography image. Falls back to the client-side icon resolver when null. */
    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    /** Storage key for {@link #imageUrl}, used for clean deletion/replacement. */
    @Column(name = "image_key", columnDefinition = "TEXT")
    private String imageKey;

    /** Shared, ref-counted image object; null for legacy categories still using {@link #imageKey}. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "image_asset_id")
    @JsonIgnore
    private ProductImageAsset imageAsset;

    @Column(name = "display_order", nullable = false)
    private Integer displayOrder = 0;

    /** TRUE when {@link #imageUrl} was produced via the admin-triggered AI generation flow. */
    @Column(name = "ai_generated_image", nullable = false)
    private Boolean aiGeneratedImage = false;

    /** File name of a bundled square (1:1), 3-second video chosen for this category; null when unset. */
    @Column(name = "video_key", length = 255)
    private String videoKey;

    /**
     * Published layered motion artwork manifest (JSON), produced by
     * {@code RetailMotionArtworkService} and approved by an admin. Serialized as a raw
     * JSON object so clients can animate it directly; never accepted from request bodies.
     */
    @Column(name = "motion_artwork", columnDefinition = "TEXT")
    @JsonRawValue
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    private String motionArtwork;

    /** Latest unpublished motion artwork preview (JSON). Server-side only. */
    @Column(name = "motion_artwork_draft", columnDefinition = "TEXT")
    @JsonIgnore
    private String motionArtworkDraft;
}
