package com.broandbro.qrapp.combo.dto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
public final class CuratedComboDtos {
    private CuratedComboDtos() {}
    public record LineInput(@NotNull Long menuItemId,@Min(1) @Max(20) int quantity) {}
    public record SaveRequest(@NotBlank @Size(max=150) String name,@Size(max=1000) String description,
       @NotNull Long sellableMenuItemId,@NotNull @Size(min=2,max=12) List<@NotNull @Valid LineInput> items,
       boolean active,@Min(0) @Max(1000) int displayPriority,Long version) {}
    public record Line(Long menuItemId,String name,int quantity,BigDecimal unitPrice) {}
    public record Response(Long id,Long version,String name,String description,Long sellableMenuItemId,
       BigDecimal comboPrice,BigDecimal originalPrice,String imageUrl,boolean active,int displayPriority,List<Line> items) {}
}
