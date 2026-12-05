package com.broandbro.qrapp.service;
import org.springframework.web.multipart.MultipartFile;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

public final class PartnerLogoImage {
    private PartnerLogoImage() {}
    public static final int MAX_BYTES = 2 * 1024 * 1024;
    public static byte[] encode(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty() || file.getSize() > MAX_BYTES)
            throw new IllegalArgumentException("Logo must be a PNG or JPG up to 2 MB.");
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(file.getBytes()))) {
            if (input == null) throw new IllegalArgumentException("Invalid logo image.");
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IllegalArgumentException("Invalid logo image.");
            ImageReader reader = readers.next();
            try {
                String format = reader.getFormatName();
                if (!format.equalsIgnoreCase("png") && !format.equalsIgnoreCase("jpeg"))
                    throw new IllegalArgumentException("Only PNG and JPG logos are supported.");
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > 2048 || height > 2048)
                    throw new IllegalArgumentException("Logo dimensions must be at most 2048 x 2048.");
                BufferedImage original = reader.read(0);
                if (original == null) throw new IllegalArgumentException("Invalid logo image.");
                double scale = Math.min(1.0, 512.0 / Math.max(width,height));
                BufferedImage result = new BufferedImage(Math.max(1,(int)Math.round(width*scale)), Math.max(1,(int)Math.round(height*scale)), BufferedImage.TYPE_INT_ARGB);
                var graphics = result.createGraphics();
                try {
                    graphics.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                    graphics.drawImage(original,0,0,result.getWidth(),result.getHeight(),null);
                } finally { graphics.dispose(); }
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                if (!ImageIO.write(result,"png",output)) throw new IllegalArgumentException("Unable to encode logo.");
                return output.toByteArray();
            } finally { reader.dispose(); }
        }
    }
}
