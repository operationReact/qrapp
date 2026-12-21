package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.prompt.CategoryImagePromptBuilder;
import com.broandbro.qrapp.prompt.FoodImagePromptBuilder;
import com.broandbro.qrapp.repository.*;
import com.broandbro.qrapp.service.ai.ImageGenerationService;
import com.broandbro.qrapp.storage.ImageStorageService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.util.Optional;
import static org.mockito.Mockito.*;
import static org.assertj.core.api.Assertions.*;

class CategoryGenerationRoutingTest {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void categoryUsesExactPreviewPromptAndCorrectMime(boolean retail) throws Exception {
        CategoryRepository categories = mock(CategoryRepository.class);
        LocationRepository locations = mock(LocationRepository.class);
        LocationAccessService access = mock(LocationAccessService.class);
        ImageStorageService storage = mock(ImageStorageService.class);
        ImageGenerationService ai = mock(ImageGenerationService.class);
        User user = mock(User.class);
        Location location = Location.builder().id(1L).name("Cafe").code("CAFE").active(true).build();
        Category category = new Category();
        category.setId(2L);
        category.setName(retail ? "Drinks" : "Fresh Juices");
        category.setCategoryType(retail ? CategoryService.MRP_PRODUCT_CATEGORY : CategoryService.MENU_CATEGORY);
        category.setDescription("Fruit juices");
        category.setLocation(location);
        when(locations.findById(1L)).thenReturn(Optional.of(location));
        when(categories.findByIdAndLocationIdAndIsDeletedFalse(2L,1L)).thenReturn(Optional.of(category));
        CategoryImagePromptBuilder builder = new CategoryImagePromptBuilder();
        String prompt = retail ? builder.buildRetailCategoryImagePrompt("Drinks","Fruit juices","clear glass")
                : builder.buildCategoryFoodImagePrompt("Fresh Juices","Fruit juices","clear glass");
        BufferedImage image = new BufferedImage(256,256,BufferedImage.TYPE_INT_RGB);
        for (int y=0;y<256;y++) for(int x=0;x<256;x++) image.setRGB(x,y,(x>48 && x<208 && y>48 && y<208 ? Color.ORANGE : Color.WHITE).getRGB());
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image,"png",out);
        byte[] bytes = out.toByteArray();
        when(ai.generateImageFromPrompt(prompt,"1024x1024")).thenReturn(bytes);
        when(storage.uploadImageWithKey(bytes,"categories/2/ai","image/png"))
                .thenReturn(new ImageStorageService.StoredImage("https://example.com/image.png","categories/2/ai/test.png"));
        CategoryService service = new CategoryService(categories,mock(MenuRepository.class),locations,access,storage,ai,
                new FoodImagePromptBuilder(),builder,mock(ProductImageAssetRepository.class),
                mock(LocationProductRepository.class),mock(ProductRepository.class));
        assertThat(service.generateImageOption(1L,2L,"clear glass",user).prompt()).isEqualTo(prompt);
        verify(ai).generateImageFromPrompt(prompt,"1024x1024");
        verifyNoMoreInteractions(ai);
        if (retail) verify(categories).findByIdAndLocationIdAndIsDeletedFalse(2L,1L);
        verify(storage).uploadImageWithKey(bytes,"categories/2/ai","image/png");
    }
}
