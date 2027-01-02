package com.broandbro.qrapp.listener;

import com.broandbro.qrapp.event.MenuItemCreatedEvent;
import com.broandbro.qrapp.service.ai.MenuItemImageGenerationService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class MenuItemCreatedListenerTest {

    private final MenuItemImageGenerationService images = mock(MenuItemImageGenerationService.class);
    private final ApplicationContextRunner app = new ApplicationContextRunner()
            .withBean(MenuItemImageGenerationService.class, () -> images)
            .withBean(MenuItemCreatedListener.class);
    private final MenuItemCreatedEvent created = new MenuItemCreatedEvent(this, 7L, "Plain Dosa", "Breakfast", true);

    @Test
    void newItemGetsNoPictureByItselfByDefault() {
        app.run(context -> {
            context.getBean(MenuItemCreatedListener.class).onMenuItemCreated(created);
            verifyNoInteractions(images);
        });
    }

    @Test
    void settingBringsAutomaticPicturesBack() {
        app.withPropertyValues("menu.auto-image.enabled=true").run(context -> {
            context.getBean(MenuItemCreatedListener.class).onMenuItemCreated(created);
            verify(images).generateImageForMenuItem(7L, false);
        });
    }
}
