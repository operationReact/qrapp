package com.broandbro.qrapp.controller;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** The blank company letterhead: a PDF to print on, a Word file to type in, and a picture of it for the page. */
@RestController
public class LetterheadController {

    @GetMapping("/api/admin/letterhead/{kind}")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<Resource> file(@PathVariable String kind) {
        return switch (kind) {
            case "pdf" -> send("letterhead.pdf", MediaType.APPLICATION_PDF);
            case "word" -> send("letterhead.docx", MediaType.parseMediaType(
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
            case "preview" -> send("preview.png", MediaType.IMAGE_PNG);
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND, "letterhead_not_found");
        };
    }

    private static ResponseEntity<Resource> send(String name, MediaType type) {
        return ResponseEntity.ok().contentType(type).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"BroAndBro-" + name + "\"")
                .body(new ClassPathResource("letterhead/" + name));
    }
}
