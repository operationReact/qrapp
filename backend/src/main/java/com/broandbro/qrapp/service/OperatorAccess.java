package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * An operator signs in as an ordinary admin of their food court. What sets them apart is the location: when an operator runs it,
 * Bro &amp; Bro keeps its own charges, offers and products to itself. Selling prices are for super admins alone at every food court.
 */
@Service
public class OperatorAccess {
    private static final String RUN_BY_OPERATOR = """
        (SELECT r.operating_model FROM location_operating_model_revision r WHERE r.location_id = %s ORDER BY r.id DESC LIMIT 1) = 'OPERATOR_MANAGED'""";
    private final JdbcTemplate db;

    public OperatorAccess(JdbcTemplate db) { this.db = db; }

    public boolean runByOperator(Long locationId) {
        return locationId != null && Boolean.TRUE.equals(db.queryForObject("SELECT coalesce(" + RUN_BY_OPERATOR.formatted("?") + ", false)", Boolean.class, locationId));
    }

    /** Only a super admin sees and sets selling prices. Everyone else, at any food court, sends a cost and a profit for approval. */
    public boolean asksFirst(User user) { return !superAdmin(user); }

    /** Anyone but a super admin, at a location that an operator runs. */
    public boolean limited(User user, Long locationId) { return !superAdmin(user) && runByOperator(locationId); }

    /** For requests that name no location: does this person work at any location that an operator runs? */
    public boolean limitedAnywhere(User user) {
        return !superAdmin(user) && user.getId() != null && Boolean.TRUE.equals(db.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM user_location_access a WHERE a.user_id = ? AND a.active AND " + RUN_BY_OPERATOR.formatted("a.location_id") + ")", Boolean.class, user.getId()));
    }

    private static boolean superAdmin(User user) {
        return user.getRole() == UserRole.SUPER_ADMIN || Boolean.TRUE.equals(user.getIsSuperUser());
    }
}
