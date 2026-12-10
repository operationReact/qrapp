package com.broandbro.qrapp.controller;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

class OperatingModelControllerTest {
    private OperatingModelController.ModelRequest model(String type, Long operator, String app, String space, String cycle) {
        return new OperatingModelController.ModelRequest(type, operator, new BigDecimal(app), new BigDecimal(space), cycle, null);
    }

    @Test void selfOperatedMustNotChargeInternalFees() {
        assertDoesNotThrow(() -> OperatingModelController.validate(model("SELF_OPERATED", null, "0", "0", null)));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("SELF_OPERATED", null, "8", "0", null)));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("SELF_OPERATED", 1L, "0", "0", null)));
    }

    @Test void operatorRequiresAssignmentAndIndependentRates() {
        assertDoesNotThrow(() -> OperatingModelController.validate(model("OPERATOR_MANAGED", 1L, "8", "5", "WEEKLY")));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("OPERATOR_MANAGED", null, "8", "5", "WEEKLY")));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("OPERATOR_MANAGED", 1L, "80", "25", "WEEKLY")));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("OPERATOR_MANAGED", 1L, "8.001", "5", "WEEKLY")));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("OPERATOR_MANAGED", 1L, "-1", "5", "WEEKLY")));
        assertThrows(ResponseStatusException.class, () -> OperatingModelController.validate(model("OPERATOR_MANAGED", 1L, "8", "5", null)));
    }
}
