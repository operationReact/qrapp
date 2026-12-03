package com.broandbro.qrapp.controller;
import com.broandbro.qrapp.config.AwsS3Properties;
import com.broandbro.qrapp.dto.CreatePartnerRequest;
import com.broandbro.qrapp.dto.UpdatePartnerRequest;
import com.broandbro.qrapp.dto.PartnerResponse;
import com.broandbro.qrapp.service.PartnerLogoImage;
import com.broandbro.qrapp.service.PartnerService;
import com.broandbro.qrapp.storage.ImageStorageService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api/v1/partners")
@RequiredArgsConstructor
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class PartnerLogoController {
    private final PartnerService partners;
    private final ImageStorageService storage;
    private final AwsS3Properties props;
    @PostMapping(value="/with-logo", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> create(@Valid @RequestPart("partner") CreatePartnerRequest request,
                                    @RequestPart("logo") MultipartFile logo, Authentication actor) {
        return save(request, logo, () -> partners.create(request, actor.getName()), HttpStatus.CREATED);
    }
    @PutMapping(value="/{id}/with-logo", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> update(@PathVariable Long id, @Valid @RequestPart("partner") UpdatePartnerRequest request,
                                    @RequestPart("logo") MultipartFile logo, Authentication actor) {
        return save(request, logo, () -> partners.update(id, request, actor.getName()), HttpStatus.OK);
    }
    private ResponseEntity<?> save(CreatePartnerRequest request, MultipartFile logo,
                                   Supplier<PartnerResponse> persist, HttpStatus status) {
        if (!props.isEnabled()) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body("Logo storage is unavailable.");
        final byte[] png;
        try { png = PartnerLogoImage.encode(logo); }
        catch (IOException | IllegalArgumentException e) {
            return ResponseEntity.badRequest().body("Invalid logo. Choose a PNG or JPG up to 2 MB and 2048 pixels per side.");
        }
        // Reuse the existing authorized media namespace with a dedicated logo folder.
        var stored = storage.uploadImageWithKey(png, "locations/partner-logos", "image/png");
        request.setLogoUrl(stored.url());
        try {
            return ResponseEntity.status(status).body(persist.get());
        } catch (RuntimeException failure) {
            try { storage.deleteImageByKey(stored.key()); } catch (RuntimeException ignored) { /* preserve original error */ }
            if (failure instanceof DataIntegrityViolationException)
                return ResponseEntity.status(HttpStatus.CONFLICT).body("partner_code_taken");
            throw failure;
        }
    }
}
