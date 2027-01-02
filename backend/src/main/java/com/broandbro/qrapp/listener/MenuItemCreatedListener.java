package com.broandbro.qrapp.listener;

import com.broandbro.qrapp.event.MenuItemCreatedEvent;
import com.broandbro.qrapp.service.ai.MenuItemImageGenerationService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Listens for {@link MenuItemCreatedEvent} and, only when {@code menu.auto-image.enabled}
 * is true, triggers async AI image generation. It is off by default: admins generate
 * pictures from the item editor or the bulk image studio, which never pass through here.
 *
 * <p>This is intentionally decoupled from the creation flow so that:
 * <ul>
 *   <li>The API response is never blocked by image generation.</li>
 *   <li>The listener can be replaced with a RabbitMQ/SQS consumer without
 *       changing any other code.</li>
 * </ul>
 */
@Component
@Slf4j
public class MenuItemCreatedListener {

    private final MenuItemImageGenerationService imageGenerationService;
    private final boolean autoImageEnabled;

    public MenuItemCreatedListener(MenuItemImageGenerationService imageGenerationService,
                                   @Value("${menu.auto-image.enabled:false}") boolean autoImageEnabled) {
        this.imageGenerationService = imageGenerationService;
        this.autoImageEnabled = autoImageEnabled;
    }

    /**
     * Handles a new menu item creation event.
     * Triggers async image generation when enabled – the method itself returns immediately.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onMenuItemCreated(MenuItemCreatedEvent event) {
        log.info("[Listener] MenuItemCreatedEvent received for menuItemId={} name='{}'",
                event.getMenuItemId(), event.getMenuItemName());

        if (!autoImageEnabled) {
            return;
        }

        // Delegate to async service – returns immediately, runs on imageGenerationExecutor
        imageGenerationService.generateImageForMenuItem(event.getMenuItemId(), false);
    }
}

