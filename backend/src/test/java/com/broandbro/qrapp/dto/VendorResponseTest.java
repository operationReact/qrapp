package com.broandbro.qrapp.dto;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class VendorResponseTest {
 @Test void stableReferenceUsesGlobalId() {
  VendorResponse vendor = new VendorResponse();
  vendor.setId(42L);
  assertEquals("VND-000042",vendor.getVendorCode());
  vendor.setVendorName("Renamed");vendor.setLocationId(9L);
  assertEquals("VND-000042",vendor.getVendorCode());
 }
 @Test void referenceExpandsWithoutTruncation() {
  VendorResponse vendor = new VendorResponse();
  assertNull(vendor.getVendorCode());
  vendor.setId(1234567L);
  assertEquals("VND-1234567",vendor.getVendorCode());
 }
}
