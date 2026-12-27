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
            List.of(new MrpPurchaseService.Line(1L,"B1",BusinessTime.today().plusDays(10),qty,new BigDecimal("80.00"),new BigDecimal(tax),"1905")));
    }
    @Test void acceptsExactGrossTotal(){assertDoesNotThrow(()->MrpPurchaseService.validate(receipt("80.00","3.81",10L)));}
    @Test void rejectsMismatch(){assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("79.99","3.81",10L)));}
    @Test void rejectsImpossibleTaxAndQuantity(){assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("80","81",10L)));assertThrows(ResponseStatusException.class,()->MrpPurchaseService.validate(receipt("80","3",0L)));}
}
