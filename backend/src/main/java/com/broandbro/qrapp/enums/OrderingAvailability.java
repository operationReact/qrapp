package com.broandbro.qrapp.enums;

public enum OrderingAvailability {
    REGULAR_ONLY, BOTH, PREORDER_ONLY;
    public boolean allowsPreOrder() { return this != REGULAR_ONLY; }
    public boolean allowsRegularOrder() { return this != PREORDER_ONLY; }
}
