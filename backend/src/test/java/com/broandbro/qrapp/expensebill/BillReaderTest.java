package com.broandbro.qrapp.expensebill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayOutputStream;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BillReaderTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 22);
    private static final String GOOD = """
            {"is_bill":true,"vendor_name":" Sri Balaji  Traders ","vendor_gstin":"36abcde1234f1z5","bill_number":"INV-104","bill_date":"2026-12-20",
             "currency":"INR","line_items":[{"name":"Rice 25kg","quantity":2,"unit":"Bags","rate":1400,"amount":2800},{"name":"Oil","quantity":5,"unit":"Ltr.","rate":null,"amount":750.5}],
             "tax_amount":177.53,"total_amount":3728.03,"category":"INGREDIENTS","summary":"Rice and oil","unclear":[]}""";

    private static BillReader.Draft read(String json) throws Exception { return BillReader.parse(JSON.readTree(json), TODAY); }

    @Test
    void readsACleanBillWithoutWarnings() throws Exception {
        var d = read(GOOD);
        assertThat(d.bill()).isTrue();
        assertThat(d.vendor()).isEqualTo("Sri Balaji Traders");
        assertThat(d.gstin()).isEqualTo("36ABCDE1234F1Z5");
        assertThat(d.total()).isEqualByComparingTo("3728.03");
        assertThat(d.date()).isEqualTo(LocalDate.of(2026, 12, 20));
        assertThat(d.items()).containsExactly(
                new BillReader.Item("Rice 25kg", new java.math.BigDecimal("2.000"), "bags", new java.math.BigDecimal("1400.00"), new java.math.BigDecimal("2800.00")),
                new BillReader.Item("Oil", new java.math.BigDecimal("5.000"), "litre", new java.math.BigDecimal("150.10"), new java.math.BigDecimal("750.50")));
        assertThat(d.warnings()).isEmpty();
    }

    @Test
    void gramsArePricedPerKilo() {
        var b = new Object() { java.math.BigDecimal of(String v) { return new java.math.BigDecimal(v); } };
        assertThat(BillReader.item("Cheese", b.of("500"), "gms", null, b.of("32.50"))).isEqualTo(new BillReader.Item("Cheese", b.of("0.500"), "kg", b.of("65.00"), b.of("32.50")));
        // The rate printed beside "500 g" is often the pack price.
        assertThat(BillReader.item("Cheese", b.of("500"), "g", b.of("32.50"), b.of("32.50")).rate()).isEqualByComparingTo("65");
        assertThat(BillReader.item("Milk", b.of("250"), "ml", null, null)).isEqualTo(new BillReader.Item("Milk", b.of("0.250"), "litre", null, null));
    }

    @Test
    void neverInventsMissingOrImpossibleValues() throws Exception {
        var d = read("""
                {"is_bill":true,"vendor_name":null,"vendor_gstin":"12","bill_number":null,"bill_date":"2027-01-05","currency":"INR",
                 "line_items":[],"tax_amount":null,"total_amount":-5,"category":"GOLD","summary":null,"unclear":[]}""");
        assertThat(d.total()).isNull();
        assertThat(d.date()).isNull();
        assertThat(d.gstin()).isNull();
        assertThat(d.category()).isEqualTo("OTHER");
        assertThat(d.warnings()).hasSize(3);
    }

    @Test
    void doubtfulTotalsAreFlagged() throws Exception {
        assertThat(read(GOOD.replace("3728.03", "8728.03")).warnings()).singleElement().asString().contains("add up to");
        assertThat(read(GOOD.replace("\"unclear\":[]", "\"unclear\":[\"total_amount\"]")).warnings()).singleElement().asString().contains("hard to read");
        var foreign = read(GOOD.replace("\"INR\"", "\"USD\""));
        assertThat(foreign.total()).isNull();
        assertThat(foreign.warnings()).singleElement().asString().contains("USD");
    }

    @Test
    void sendsPhotosAndPdfsInTheProvidersFormatAndDoesNotStoreThem() {
        JsonNode photo = JSON.valueToTree(BillReader.request("m", new byte[]{1}, "image/jpeg"));
        JsonNode first = photo.at("/input/0/content/0");
        assertThat(first.path("type").asText()).isEqualTo("input_image");
        assertThat(first.path("image_url").asText()).isEqualTo("data:image/jpeg;base64,AQ==");
        assertThat(photo.path("store").asBoolean(true)).isFalse();
        JsonNode schema = photo.at("/text/format/schema");
        assertThat(schema.at("/properties/line_items/items/required").size()).isEqualTo(7);
        assertThat(schema.path("required").size()).isEqualTo(schema.path("properties").size());
        assertThat(JSON.<JsonNode>valueToTree(BillReader.request("m", new byte[]{1}, "application/pdf")).at("/input/0/content/0/type").asText()).isEqualTo("input_file");
    }

    @Test
    void readsEachItemsOwnGstRateAndTheBuyersNumber() throws Exception {
        var d = read(GOOD.replace("\"amount\":2800}", "\"amount\":2800,\"gst_rate\":40,\"hsn\":\"2202 10\"}")
                .replace("\"amount\":750.5}", "\"amount\":750.5,\"gst_rate\":90,\"hsn\":\"12\"}").replace("\"bill_number\"", "\"buyer_gstin\":\"36 pqrsx1234f1z9\",\"bill_number\""));
        assertThat(d.buyerGstin()).isEqualTo("36PQRSX1234F1Z9");
        assertThat(d.items().get(0).gstRate()).isEqualByComparingTo("40");
        assertThat(d.items().get(0).hsn()).isEqualTo("220210");
        assertThat(d.items().get(1).gstRate()).isNull();
        assertThat(d.items().get(1).hsn()).isNull();
    }

    @Test
    void onlyCompletedAnswersAreUsed() throws Exception {
        String done = "{\"status\":\"completed\",\"output\":[{\"type\":\"reasoning\"},{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":\"{\\\"is_bill\\\":true}\"}]}]}";
        assertThat(BillReader.output(JSON.readTree(done)).path("is_bill").asBoolean()).isTrue();
        assertThatThrownBy(() -> BillReader.output(JSON.readTree(done.replace("completed", "incomplete")))).isInstanceOf(BillReader.ReadFailure.class);
        assertThatThrownBy(() -> BillReader.output(null)).isInstanceOf(BillReader.ReadFailure.class);
    }

    @Test
    void filesAreIdentifiedByContent() throws Exception {
        assertThatThrownBy(() -> BillFile.of("bill.jpg", "<html>".getBytes())).isInstanceOf(ResponseStatusException.class).hasMessageContaining("bill_file_type");
        assertThatThrownBy(() -> BillFile.of("bill.jpg", new byte[0])).hasMessageContaining("bill_file_empty");
        byte[] pdf;
        try (var doc = new PDDocument(); var out = new ByteArrayOutputStream()) { doc.addPage(new PDPage()); doc.addPage(new PDPage()); doc.save(out); pdf = out.toByteArray(); }
        var file = BillFile.of("scan.jpg", pdf);
        assertThat(file.contentType()).isEqualTo("application/pdf");
        assertThat(file.pages()).isEqualTo(2);
        assertThat(BillFile.preview(pdf, 1)).startsWith(0x89, 'P', 'N', 'G');
        assertThatThrownBy(() -> BillFile.preview(pdf, 2)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void descriptionSkipsWhatIsMissing() {
        assertThat(ExpenseBillService.description("Balaji", "Rice", "12")).isEqualTo("Balaji · Rice · Bill 12");
        assertThat(ExpenseBillService.description(null, "Rice", null)).isEqualTo("Rice");
    }
}
