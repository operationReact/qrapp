package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.entity.AppSetting;
import com.broandbro.qrapp.repository.AppSettingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** The one or two numbers a customer can call about a party order. The super admin sets them. */
@RestController
@RequiredArgsConstructor
public class PartyPhoneController {
    static final String KEY = "party_order_phones";
    /** The company's published number, used until the super admin saves their own. */
    static final String COMPANY_PHONE = "9247583407";

    private final AppSettingRepository settings;

    public record Phones(List<String> phones) {}

    @GetMapping("/party-order/phones")
    public Phones phones() {
        return new Phones(settings.findById(KEY).map(AppSetting::getValue).filter(value -> !value.isBlank())
                .map(value -> List.of(value.split(","))).orElse(List.of(COMPANY_PHONE)));
    }

    @PutMapping("/api/admin/party-phones")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public Phones save(@RequestBody Phones request) {
        List<String> phones = (request.phones() == null ? List.<String>of() : request.phones()).stream()
                .filter(phone -> phone != null && !phone.isBlank()).map(PartyPhoneController::clean).distinct().toList();
        if (phones.isEmpty()) throw bad("Enter at least one phone number.");
        if (phones.size() > 2) throw bad("Only two phone numbers can be saved.");
        AppSetting setting = settings.findById(KEY).orElseGet(() -> {
            AppSetting created = new AppSetting();
            created.setKey(KEY);
            created.setDescription("Phone numbers customers can call about a party order.");
            return created;
        });
        setting.setValue(String.join(",", phones));
        settings.save(setting);
        return new Phones(phones);
    }

    /** Ten digits, however it was typed: +91 92475 83407, 09247583407 and 92475-83407 are the same number. */
    private static String clean(String phone) {
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() == 12 && digits.startsWith("91")) digits = digits.substring(2);
        if (digits.length() == 11 && digits.startsWith("0")) digits = digits.substring(1);
        if (!digits.matches("[1-9]\\d{9}")) throw bad("Enter a 10-digit phone number.");
        return digits;
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
