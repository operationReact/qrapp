package com.broandbro.qrapp.dto;
import com.broandbro.qrapp.entity.Partner;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class PartnerReferenceTest {
    @Test void shortReferenceMatchesAcrossDetailAndDirectory() {
        Partner partner=Partner.builder().id(2L).partnerCode("CYBERTOWERS-7BE4EA46057B4751823B").displayName("Cyber Towers").build();
        assertEquals("PRT-0002", PartnerResponse.from(partner).getPartnerReference());
        assertEquals("PRT-0002", PartnerSummaryResponse.from(partner, 0).getPartnerReference());
        assertEquals("CYBERTOWERS-7BE4EA46057B4751823B", PartnerResponse.from(partner).getPartnerCode());
        partner.setDisplayName("Renamed");
        assertEquals("PRT-0002", PartnerResponse.from(partner).getPartnerReference());
    }
    @Test void referencesDoNotTruncateLargeIds() {
        assertNull(PartnerResponse.formatReference(null));
        assertEquals("PRT-10000", PartnerResponse.formatReference(10000L));
        assertNotEquals(PartnerResponse.formatReference(1L),PartnerResponse.formatReference(2L));
    }
}
