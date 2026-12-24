package com.broandbro.qrapp.storage;

import com.broandbro.qrapp.config.AwsS3Properties;
import com.broandbro.qrapp.storage.impl.S3ImageStorageService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ImageCopiesTest {
    private static byte[] png(int size, int alpha) throws Exception {
        BufferedImage image = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        java.util.Random random = new java.util.Random(1);
        for (int y = 0; y < size; y++) for (int x = 0; x < size; x++)
            image.setRGB(x, y, (alpha << 24) | (x * 255 / size) << 16 | (y * 255 / size) << 8 | random.nextInt(40));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    @Test
    void onlyPhotosGetCopies() {
        assertThat(ImageCopies.needsCopies("locations/menu-images/2/a-1.png")).isTrue();
        assertThat(ImageCopies.needsCopies("categories/3/ai/b.jpg")).isTrue();
        assertThat(ImageCopies.needsCopies("categories/3/motion/x/layer.png")).isFalse();
        assertThat(ImageCopies.needsCopies("locations/menu-images/2/a-1.w480.jpg")).isFalse();
        assertThat(ImageCopies.needsCopies("hall-of-happiness/1/original/c.jpg")).isFalse();
        assertThat(ImageCopies.needsCopies(null)).isFalse();
        assertThat(ImageCopies.keysFor("categories/3/ai/b.png"))
                .containsExactly("categories/3/ai/b.w240.jpg", "categories/3/ai/b.w480.jpg", "categories/3/ai/b.w1024.jpg");
    }

    @Test
    void photosBecomeSmallJpegsAndCutOutsStayTransparent() throws Exception {
        byte[] original = png(1254, 255);
        var copies = ImageCopies.make("categories/3/ai/b.png", original);
        assertThat(copies).extracting(ImageCopies.Copy::contentType).containsOnly("image/jpeg");
        assertThat(ImageIO.read(new ByteArrayInputStream(copies.get(1).bytes())).getWidth()).isEqualTo(480);
        assertThat(copies.get(1).bytes().length).isLessThan(original.length / 10);

        var cutOut = ImageCopies.make("categories/3/ai/c.png", png(600, 0));
        assertThat(cutOut).extracting(ImageCopies.Copy::contentType).containsOnly("image/png");
        assertThat(ImageIO.read(new ByteArrayInputStream(cutOut.get(0).bytes())).getColorModel().hasAlpha()).isTrue();
        assertThat(ImageIO.read(new ByteArrayInputStream(cutOut.get(2).bytes())).getWidth()).isEqualTo(600);
    }

    @Test
    void uploadingAMenuPhotoStoresTheOriginalAndItsCopies() throws Exception {
        S3Client s3 = mock(S3Client.class);
        AwsS3Properties props = mock(AwsS3Properties.class);
        when(props.isEnabled()).thenReturn(true);
        when(props.getBucketName()).thenReturn("media");
        when(props.getRegion()).thenReturn("ap-south-1");
        var storage = new S3ImageStorageService(s3, props);

        String url = storage.uploadMenuItemImage(png(700, 255), 5L, 2L);

        ArgumentCaptor<PutObjectRequest> puts = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(s3, times(4)).putObject(puts.capture(), any(RequestBody.class));
        assertThat(url).endsWith(puts.getAllValues().get(0).key());
        assertThat(puts.getAllValues()).allMatch(put -> put.cacheControl().contains("immutable"));

        // An unreadable file must still upload.
        clearInvocations(s3);
        storage.uploadMenuItemImage(new byte[]{1, 2, 3}, 5L, 2L);
        verify(s3, times(1)).putObject(any(PutObjectRequest.class), any(RequestBody.class));
    }
}
