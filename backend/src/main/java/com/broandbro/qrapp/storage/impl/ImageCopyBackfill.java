package com.broandbro.qrapp.storage.impl;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** After each start, makes any small photo copies that are still missing. One at a time, off the request path. */
@Component
@RequiredArgsConstructor
@Slf4j
public class ImageCopyBackfill {
    private final S3ImageStorageService storage;

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        Thread worker = new Thread(() -> {
            try {
                Thread.sleep(20_000); // Let the server finish starting and pass its health checks first.
                storage.makeMissingCopies();
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException ex) {
                log.warn("[S3] Small photo copies stopped: {}", ex.getMessage());
            }
        }, "photo-copies");
        worker.setDaemon(true);
        worker.setPriority(Thread.MIN_PRIORITY);
        worker.start();
    }
}
