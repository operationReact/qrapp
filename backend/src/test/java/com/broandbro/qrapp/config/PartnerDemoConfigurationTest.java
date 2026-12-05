package com.broandbro.qrapp.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class PartnerDemoConfigurationTest {
    @Test
    void permitsExistingReadEndpointsForDemo() {
        for (String endpoint : new String[]{
                "/api/v1/partner/me", "/api/v1/partner/dashboard",
                "/api/v1/partner/analytics/overview", "/api/v1/partner/insights/engagement",
                "/api/v1/partner/locations/900001/menu", "/api/v1/partner/orders/9100001",
                "/api/v1/partner/reports/sales/export.csv", "/api/v1/partner/reports/executive.pdf",
                "/api/v1/partner/finance/settlements/1/statement.pdf"
        }) assertTrue(PartnerDemoConfiguration.isAllowedPath(endpoint), endpoint);
    }

    @Test
    void deniesMutationAndUnrelatedPaths() {
        for (String endpoint : new String[]{
                "/api/v1/partner/finance/settlements/1/approve",
                "/api/v1/partner/finance/settlements/1/mark-paid",
                "/api/v1/partner/finance/settlements/1/recalculate",
                "/api/v1/partner/notifications/read-all",
                "/api/v1/partner/unknown", "/api/locations/public", "/auth/me",
                "/api/v1/partner/locations/../../orders"
        }) assertFalse(PartnerDemoConfiguration.isAllowedPath(endpoint), endpoint);
    }
}
