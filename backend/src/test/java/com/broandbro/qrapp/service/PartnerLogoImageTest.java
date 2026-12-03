package com.broandbro.qrapp.service;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import static org.junit.jupiter.api.Assertions.*;

class PartnerLogoImageTest {
    @Test void reencodesAndResizesPng() throws Exception {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(1024,512,BufferedImage.TYPE_INT_ARGB),"png",output);
        var file = new MockMultipartFile("logo","logo.png","image/png",output.toByteArray());
        var image = ImageIO.read(new ByteArrayInputStream(PartnerLogoImage.encode(file)));
        assertEquals(512,image.getWidth()); assertEquals(256,image.getHeight());
    }
    @Test void rejectsNonImageDespiteContentType() {
        var file = new MockMultipartFile("logo","fake.png","image/png",new byte[]{1,2,3});
        assertThrows(IllegalArgumentException.class,() -> PartnerLogoImage.encode(file));
    }
    @Test void rejectsOversize() {
        var file = new MockMultipartFile("logo","large.png","image/png",new byte[PartnerLogoImage.MAX_BYTES+1]);
        assertThrows(IllegalArgumentException.class,() -> PartnerLogoImage.encode(file));
    }
}
