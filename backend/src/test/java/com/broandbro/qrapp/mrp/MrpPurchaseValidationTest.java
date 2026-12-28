package com.broandbro.qrapp.mrp;

import static org.junit.jupiter.api.Assertions.*;
import com.broandbro.qrapp.time.BusinessTime;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class MrpPurchaseValidationTest {
    private MrpPurchaseService.Receipt receipt(String total,String tax,Long qty){
        return new MrpPurchaseService.Receipt("DMart",null,null,"INV-1",BusinessTime.today(),new BigDecimal(total),
            List.of(new MrpPurchaseService.Line(1L,"B1",BusinessTime.today().plusDays(10),qty,new BigDecimal("80.00"),new BigDecimal(tax),"1905",null)),null,null,null);
    }
    @Test void acceptsExactGrossTotal(){assertDoesNotThrow(()->MrpPurchaseService.validate(receipt("80.00","3.81",10L)));}
    @Test void rejectsMismatch(){assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("78.00","3.81",10L)));}
    @Test void acceptsRoundingAndThingsNotForSale(){
        assertDoesNotThrow(()->MrpPurchaseService.validate(receipt("80.40","3.81",10L)));
        var line=receipt("80","3.81",10L).lines();
        assertDoesNotThrow(()->MrpPurchaseService.validate(new MrpPurchaseService.Receipt("Zepto",null,null,"Z1",BusinessTime.today(),new BigDecimal("122.99"),line,new BigDecimal("42.99"),new BigDecimal("2.04"),null)));
        assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(new MrpPurchaseService.Receipt("Zepto",null,null,"Z1",BusinessTime.today(),new BigDecimal("80"),line,BigDecimal.ZERO,BigDecimal.ONE,null)));
    }
    @Test void rejectsImpossibleTaxAndQuantity(){assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("80","81",10L)));assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("80","3",0L)));}
}
