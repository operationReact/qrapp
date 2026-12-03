package com.broandbro.qrapp.dto;

import com.broandbro.qrapp.entity.PartnerUser;
import lombok.*;

import java.time.Instant;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class PartnerUserResponse {
    private Long id;
    private Long userId;
    private String name;
    private String phone;
    private Boolean active;
    private Boolean userActive;
    private Instant assignedAt;
    private String role;

    // Preserve existing constructor callers in the partner portal.
    public PartnerUserResponse(Long id, Long userId, String name, String phone, Boolean active, Boolean userActive, Instant assignedAt) {
        this(id, userId, name, phone, active, userActive, assignedAt, null);
    }

    public static PartnerUserResponse from(PartnerUser link) {
        return new PartnerUserResponse(link.getId(), link.getUser().getId(), link.getUser().getName(),
                link.getUser().getPhone(), link.getActive(), link.getUser().getActive(), link.getCreatedAt(),
                link.getUser().getRole() == null ? null : link.getUser().getRole().name());
    }
}
