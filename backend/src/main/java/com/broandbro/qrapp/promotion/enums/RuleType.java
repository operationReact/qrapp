package com.broandbro.qrapp.promotion.enums;

public enum RuleType {
    ACTIVE_STATUS,
    DATE_RANGE,
    MIN_ORDER_AMOUNT,
    FIRST_ORDER_ONLY,
    PER_USER_LIMIT,
    TOTAL_USAGE_LIMIT,
    /** Belongs to one customer: {"userId": 5, "minSpend": 500}. minSpend is what their completed orders must add up to. */
    CUSTOMER,
    /** Has ordered before, but not for this long: {"days": 30} */
    INACTIVE_DAYS,
    /** Has placed at least this many orders: {"orders": 5} */
    PAST_ORDERS,
    /** Days are 1 (Monday) to 7, in business time: {"days": [1, 2], "from": "15:00", "to": "18:00"} */
    TIME_WINDOW
}
