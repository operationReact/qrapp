package com.broandbro.qrapp.dto;

import lombok.Data;

/** The customer confirms with either their password or a code sent to their WhatsApp number. */
@Data
public class DeleteAccountRequest {
    private String password;
    private String otp;
}
